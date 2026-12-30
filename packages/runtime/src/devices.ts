import { randomUUID } from "node:crypto";
import { type About, Devices, DevicesError } from "@agentherd/devices";
import { APPROVALS_ABILITY, PhoneApprovals } from "./approvals.ts";
import { deviceStorage } from "./device-store.ts";
import type { DeviceCommand, PageEvent, TasksView } from "./page.ts";
import type { Store } from "./store.ts";
import { ComputerTasks, type FolderPlace, TASKS_ABILITY, WAIT_MS, type Work } from "./tasks.ts";

/** The computer waits 2 seconds after it connects, and then looks through its folders. */
const FIND_MS = 20_000;

export interface PhoneDevicesOptions {
  store: Store;
  about: About;
  /** The keys from the vault; undefined when there are none or they cannot be read. */
  keys: string | undefined;
  /** Saves the keys in the vault before it returns; undefined deletes them. */
  saveKeys(keys: string | undefined): void;
  post(event: PageEvent): void;
  /** Asks Kotlin. Rejects with its reason. */
  native(message: { type: string } & Record<string, unknown>): Promise<string>;
}

/** The owner's other devices. AgentHerd's own code does the work (ADR 0013). */
export class PhoneDevices {
  private readonly options: PhoneDevicesOptions;
  private readonly devices: Devices;
  private readonly tasks: ComputerTasks;
  private readonly approvals: PhoneApprovals;
  private showing = false;
  /** Searches that wait for a computer. They get the ids of the folders it found. */
  private readonly finding = new Map<string, (folders: string[]) => void>();
  /** Computers that were asked for their tasks since the app started. */
  private readonly asked = new Set<string>();
  private keys: string | undefined;

  constructor(options: PhoneDevicesOptions) {
    this.options = options;
    this.keys = options.keys;
    this.tasks = new ComputerTasks(options.store);
    const storage = deviceStorage(options.store);
    this.approvals = new PhoneApprovals({
      store: options.store,
      native: options.native,
      self: () => {
        const herd = storage.link()?.herd;
        const { id } = this.devices.view().self;
        return herd === undefined || id === undefined ? undefined : { herd, id };
      },
      computer: (id) => this.devices.view().devices.find((device) => device.id === id),
      send: (to, kind, body) => void this.devices.send(to, kind, body),
      changed: () => this.showTasksSoon(),
      abilityChanged: () => this.devices.aboutChanged(),
    });
    this.devices = new Devices({
      storage,
      secrets: {
        get: () => this.keys,
        set: (_account, keys) => this.keep(keys),
        delete: () => this.keep(undefined),
      },
      about: () => ({ ...options.about, type: "phone", can: [TASKS_ABILITY, ...(this.approvals.can() ? [APPROVALS_ABILITY] : [])] }),
      changed: () => {
        this.show();
        this.showTasksSoon();
      },
      audit: () => {},
      message: ({ from, kind, at, body }) => {
        this.tasks.receive(from, kind, body);
        this.approvals.receive(from, kind, at, body);
        if (kind === "task.answer" && typeof body.id === "string") {
          const folders: unknown[] = Array.isArray(body.folders) ? body.folders : [];
          // Whoever waits goes on after the transaction, because a promise never goes on at once.
          this.finding.get(body.id)?.(folders.flatMap((folder) => (folder !== null && typeof folder === "object" && "id" in folder && typeof folder.id === "string" ? [folder.id] : [])));
        }
        this.showTasksSoon();
      },
      abilities: (device, { type }) => {
        this.tasks.noteType(device, type);
        this.showTasksSoon();
      },
    });
  }

  private keep(keys: string | undefined): void {
    this.keys = keys;
    this.options.saveKeys(keys);
  }

  async start(): Promise<void> {
    await this.approvals.look();
    return this.devices.start();
  }

  stop(): Promise<void> {
    this.approvals.stop();
    return this.devices.stop();
  }

  async command(command: DeviceCommand): Promise<void> {
    switch (command.name) {
      case "devices":
        this.show();
        return this.approvals.look();
      case "tasks":
        this.askForTasks();
        return this.approvals.look();
      case "approval.open":
        return this.approvals.open(command.computer, command.item);
      case "task.prompt": {
        const words = command.words.trim();
        if (words !== "") this.give(command.computer, { type: "prompt", task: command.task, words });
        return;
      }
      case "task.stop":
      case "task.end":
        this.give(command.computer, { type: command.name === "task.stop" ? "stop" : "end", task: command.task, turn: command.turn });
        return;
      case "task.approve": {
        const { computer, task, item, shown, action } = command;
        this.give(computer, { type: "approve", task, item, shown, action });
        return;
      }
      case "command.cancel": {
        const old = this.tasks.command(command.id);
        if (old === undefined) return;
        // The computer answers for the cancelled one too, so this one is not kept.
        this.send(old.computer, randomUUID(), { type: "cancel", command: old.id });
        this.tasks.setCancelled(old.id);
        this.showTasks();
        return;
      }
      case "command.again": {
        const old = this.tasks.command(command.id);
        if (old === undefined || (old.work.type !== "start" && old.work.type !== "prompt")) return;
        // If the old one ran after all, the computer refuses this one and names the task.
        this.give(old.computer, { ...old.work, replaces: old.id }, old.origin);
        return;
      }
      case "device.join":
        try {
          return await this.devices.joinPairing(command.link.trim());
        } catch (error) {
          if (!(error instanceof DevicesError) || error.problem !== "bad-link") throw error;
          return this.options.post({ type: "problem", problem: "bad-link", detail: "" });
        }
      case "device.cancel":
        return this.devices.cancelPairing();
      case "device.leave":
        return this.devices.leave();
    }
  }

  /** Whether a computer takes work from this phone. */
  canGive(): boolean {
    return this.computers().some(({ allowed }) => allowed === true);
  }

  place(computer: string, folder: string): FolderPlace | undefined {
    return this.tasks.folders(this.computers()).find((place) => place.computer === computer && place.folder === folder);
  }

  /** Looks in the known folders first, and then asks the computers that are on. `silent`: the names of those that did not answer. */
  async find(name: string): Promise<{ places: FolderPlace[]; silent: string[] }> {
    const known = this.tasks.folders(this.computers(), name);
    if (known.length > 0) return { places: known, silent: [] };
    const silent: string[] = [];
    const found = await Promise.all(
      this.computers()
        .filter(({ allowed }) => allowed === true)
        .map(async (computer) => {
          const folders = computer.online ? await this.ask(computer.id, name) : undefined;
          if (folders === undefined) silent.push(computer.name);
          return folders ?? [];
        }),
    );
    const ids = new Set(found.flat());
    return { places: this.tasks.folders(this.computers()).filter(({ folder }) => ids.has(folder)), silent };
  }

  /** Undefined when the computer does not answer in time. */
  private async ask(computer: string, name: string): Promise<string[] | undefined> {
    const id = randomUUID();
    const { promise, resolve } = Promise.withResolvers<string[] | undefined>();
    const timer = setTimeout(resolve, FIND_MS, undefined);
    this.finding.set(id, resolve);
    try {
      this.send(computer, id, { type: "find", name });
      return await promise;
    } finally {
      clearTimeout(timer);
      this.finding.delete(id);
    }
  }

  /** Keeps the work and sends it. Returns the id of the command. Throws when the computer is not paired. `origin`: the first one it is sent again for. */
  give(computer: string, work: Work, origin?: string): string {
    const id = randomUUID();
    const at = Date.now();
    // Kept first: an answer without its command would be lost.
    this.tasks.addCommand({ id, computer, work, origin: origin ?? id }, at);
    try {
      this.send(computer, id, { ...work, ...(work.type === "start" || work.type === "prompt" ? { until: at + WAIT_MS } : {}) }, at);
    } catch (error) {
      this.tasks.dropCommand(id);
      throw error;
    }
    this.showTasks();
    return id;
  }

  private send(computer: string, id: string, body: Record<string, unknown>, at = Date.now()): void {
    if (!this.devices.send(computer, "task.command", { id, at, ...body })) throw new Error("这台电脑已经没有和手机连在一起了");
  }

  private computers(): TasksView["computers"] {
    return this.tasks.view(this.devices.view().devices).computers;
  }

  /**
   * A computer that allows it sends every change by itself, so it is asked once after a start: an update there can turn
   * the switch off without a word. The others are asked each time whether they do now.
   */
  private askForTasks(): void {
    for (const { id, allowed } of this.showTasks().computers) {
      if (allowed === true && this.asked.has(id)) continue;
      this.asked.add(id);
      this.devices.send(id, "task.wanted", {}, () => true);
    }
  }

  /** Messages come in a row and inside a transaction, so the page is told after them. */
  private showTasksSoon(): void {
    if (this.showing) return;
    this.showing = true;
    setImmediate(() => {
      this.showing = false;
      if (this.options.store.db.isOpen) this.showTasks();
    });
  }

  private showTasks(): TasksView {
    const { devices } = this.devices.view();
    const ids = devices.map(({ id }) => id);
    this.tasks.keepOnly(ids);
    this.approvals.keepOnly(ids);
    const view = this.tasks.view(devices);
    const signing = this.approvals.view();
    const tasks: TasksView = {
      ...view,
      computers: view.computers.map((computer) => ({ ...computer, signs: this.approvals.signs(computer.id) })),
      ...(signing === undefined ? {} : { signing }),
    };
    this.options.post({ type: "tasks", tasks });
    return tasks;
  }

  private show(): void {
    const view = this.devices.view();
    const lost = view.state !== "off" && this.keys === undefined;
    this.options.post({ type: "devices", devices: lost ? { ...view, problem: "no-keys" } : view });
  }
}
