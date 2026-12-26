import { type About, Devices, DevicesError } from "@agentherd/devices";
import { deviceStorage } from "./device-store.ts";
import type { DeviceCommand, PageEvent, TasksView } from "./page.ts";
import type { Store } from "./store.ts";
import { ComputerTasks, TASKS_ABILITY } from "./tasks.ts";

export interface PhoneDevicesOptions {
  store: Store;
  about: About;
  /** The keys from the vault; undefined when there are none or they cannot be read. */
  keys: string | undefined;
  /** Saves the keys in the vault before it returns; undefined deletes them. */
  saveKeys(keys: string | undefined): void;
  post(event: PageEvent): void;
}

/** The owner's other devices. AgentHerd's own code does the work (ADR 0013). */
export class PhoneDevices {
  private readonly options: PhoneDevicesOptions;
  private readonly devices: Devices;
  private readonly tasks: ComputerTasks;
  private showing = false;
  private keys: string | undefined;

  constructor(options: PhoneDevicesOptions) {
    this.options = options;
    this.keys = options.keys;
    this.tasks = new ComputerTasks(options.store);
    this.devices = new Devices({
      storage: deviceStorage(options.store),
      secrets: {
        get: () => this.keys,
        set: (_account, keys) => this.keep(keys),
        delete: () => this.keep(undefined),
      },
      about: () => ({ ...options.about, type: "phone", can: [TASKS_ABILITY] }),
      changed: () => {
        this.show();
        this.showTasksSoon();
      },
      audit: () => {},
      message: ({ from, kind, body }) => {
        this.tasks.receive(from, kind, body);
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

  start(): Promise<void> {
    return this.devices.start();
  }

  stop(): Promise<void> {
    return this.devices.stop();
  }

  async command(command: DeviceCommand): Promise<void> {
    switch (command.name) {
      case "devices":
        return this.show();
      case "tasks":
        return this.askForTasks();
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

  /** A computer that allows it sends every change by itself. The others are asked whether they do now. */
  private askForTasks(): void {
    for (const { id, allowed } of this.showTasks().computers) if (allowed !== true) this.devices.send(id, "task.wanted", {}, () => true);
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
    this.tasks.keepOnly(devices.map(({ id }) => id));
    const tasks = this.tasks.view(devices);
    this.options.post({ type: "tasks", tasks });
    return tasks;
  }

  private show(): void {
    const view = this.devices.view();
    const lost = view.state !== "off" && this.keys === undefined;
    this.options.post({ type: "devices", devices: lost ? { ...view, problem: "no-keys" } : view });
  }
}
