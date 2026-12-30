import type { CommandState, CommandView, DevicesView, TaskStage, TasksView, TaskView, TaskWait } from "./page.ts";
import type { Store } from "./store.ts";

/** What the phone says it understands: AgentHerd's messages about tasks. */
export const TASKS_ABILITY = "tasks/1";

/** As on the computer: a task that ended earlier is not shown any more. */
const ENDED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** The computer refuses work that is older than this. */
export const WAIT_MS = 24 * 60 * 60 * 1000;
/** As long as the computer keeps them. */
const COMMAND_KEEP_MS = 40 * 24 * 60 * 60 * 1000;
const STAGES: Record<TaskStage, true> = { queued: true, working: true, "needs-owner": true, stuck: true, done: true, failed: true };

type Body = Record<string, unknown>;

/** What the owner can ask of a computer, without its id and time. The shapes are AgentHerd's `DeviceCommand`. */
export type Work =
  | { type: "start"; folder: string; title: string; words: string; context?: string; replaces?: string }
  | { type: "prompt"; task: string; words: string; replaces?: string }
  | { type: "stop" | "end"; task: string; turn: number }
  | { type: "approve"; task: string; item: string; shown: string; action: "allow" | "deny" };

/** A folder on a computer that allows this phone. */
export interface FolderPlace {
  computer: string;
  /** The computer's name. */
  name: string;
  online: boolean;
  folder: string;
  /** The end of its path. */
  label: string;
  project: string;
}

export interface StoredCommand {
  id: string;
  computer: string;
  work: Work;
  /** The first one, when this one was sent again for it; else its own id. */
  origin: string;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function waitOf(value: unknown): TaskWait[] {
  const wait = (value ?? {}) as Body;
  if (typeof wait.itemId !== "string" || typeof wait.until !== "number") return [];
  const reason = text(wait.reason);
  return [
    {
      id: wait.itemId,
      title: text(wait.title),
      text: text(wait.text),
      until: wait.until,
      shown: text(wait.shown),
      ...(reason === "" ? {} : { reason }),
      // A place this version does not know is not the phone either.
      ...(wait.where === undefined ? {} : { where: wait.where === "channel" ? "channel" : "computer" }),
      ...(wait.sign === true ? { sign: true as const } : {}),
    },
  ];
}

/** Undefined when it is not a state of a task. */
function taskOf(computer: string, body: Body): TaskView | undefined {
  const { task, stage, ended } = body;
  if (typeof task !== "string" || typeof stage !== "string" || !Object.hasOwn(STAGES, stage)) return undefined;
  const at = Date.parse(text(body.at));
  if (Number.isNaN(at)) return undefined;
  return {
    id: task,
    computer,
    title: text(body.title),
    project: text(body.project),
    agent: text(body.agent),
    stage: stage as TaskStage,
    ...(body.refused === true ? { refused: true as const } : {}),
    report: text(body.report),
    turn: typeof body.turn === "number" ? body.turn : 0,
    ...(text(body.words) === "" ? {} : { words: text(body.words) }),
    at,
    ...(ended === undefined ? {} : { ended: text((ended as Body | null)?.why) }),
    waits: Array.isArray(body.waits) ? body.waits.flatMap(waitOf) : [],
  };
}

/** The phone's copy of the tasks on the owner's computers. Only a computer changes its tasks (ADR 0012). */
export class ComputerTasks {
  private readonly db: Store["db"];

  constructor(store: Store) {
    this.db = store.db;
    this.db.exec(`
      -- allowed: NULL until the computer has said whether this phone may see its tasks.
      CREATE TABLE IF NOT EXISTS task_computers (id TEXT PRIMARY KEY, type TEXT, allowed INTEGER);
      -- json: the state as the computer sent it.
      CREATE TABLE IF NOT EXISTS computer_tasks (
        computer TEXT NOT NULL, task TEXT NOT NULL, rev INTEGER NOT NULL, json TEXT NOT NULL,
        PRIMARY KEY (computer, task)
      );
      CREATE TABLE IF NOT EXISTS computer_folders (
        computer TEXT NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL, project TEXT NOT NULL,
        PRIMARY KEY (computer, id)
      );
      -- What the owner asked of a computer. state: 'waiting' until it answers. Those with one origin are tries of the same.
      CREATE TABLE IF NOT EXISTS computer_commands (
        id TEXT PRIMARY KEY, computer TEXT NOT NULL, work TEXT NOT NULL, origin TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting',
        why TEXT NOT NULL DEFAULT '', task TEXT, cancelled INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL
      );
    `);
    this.db.prepare("DELETE FROM computer_commands WHERE at < ?").run(Date.now() - COMMAND_KEEP_MS);
  }

  addCommand({ id, computer, work, origin }: StoredCommand, at: number): void {
    const task = work.type === "start" ? null : work.task;
    this.db.prepare("INSERT INTO computer_commands (id, computer, work, origin, task, at) VALUES (?, ?, ?, ?, ?, ?)").run(id, computer, JSON.stringify(work), origin, task, at);
  }

  command(id: string): StoredCommand | undefined {
    const row = this.db.prepare("SELECT computer, work, origin FROM computer_commands WHERE id = ?").get(id);
    return row === undefined ? undefined : { id, computer: row.computer as string, work: JSON.parse(row.work as string) as Work, origin: row.origin as string };
  }

  dropCommand(id: string): void {
    this.db.prepare("DELETE FROM computer_commands WHERE id = ?").run(id);
  }

  setCancelled(id: string): void {
    this.db.prepare("UPDATE computer_commands SET cancelled = 1 WHERE id = ?").run(id);
  }

  /** The folders of these computers whose project or path has the name; all without one. */
  folders(computers: TasksView["computers"], name = ""): FolderPlace[] {
    const wanted = name.trim().toLowerCase();
    return computers
      .filter(({ allowed }) => allowed === true)
      .flatMap(({ id: computer, name, online }) =>
        this.db
          .prepare("SELECT id, label, project FROM computer_folders WHERE computer = ? ORDER BY rowid")
          .all(computer)
          .map((row) => ({ computer, name, online, folder: row.id as string, label: row.label as string, project: row.project as string })),
      )
      .filter(({ label, project }) => `${project}\n${label}`.toLowerCase().includes(wanted));
  }

  private putFolder(computer: string, folder: unknown, project?: string): void {
    const { id, label } = (folder ?? {}) as Body;
    if (typeof id !== "string" || typeof label !== "string") return;
    this.db
      .prepare("INSERT INTO computer_folders VALUES (?, ?, ?, ?) ON CONFLICT (computer, id) DO UPDATE SET label = excluded.label")
      .run(computer, id, label, project ?? label.split("/").at(-1) ?? label);
  }

  private commands(): CommandView[] {
    return this.db
      .prepare("SELECT * FROM computer_commands WHERE rowid IN (SELECT max(rowid) FROM computer_commands GROUP BY origin) ORDER BY rowid DESC")
      .all()
      .map((row) => {
        const work = JSON.parse(row.work as string) as Work;
        const at = row.at as number;
        const expires = work.type === "start" || work.type === "prompt";
        const state = row.state as CommandState;
        return {
          id: row.id as string,
          origin: row.origin as string,
          computer: row.computer as string,
          type: work.type,
          ...(work.type === "approve" ? { item: work.item } : {}),
          title: work.type === "start" ? work.title : "",
          words: "words" in work ? work.words : "",
          state: state === "waiting" && expires && Date.now() > at + WAIT_MS ? "expired" : state,
          why: row.why as string,
          ...(row.task === null ? {} : { task: row.task as string }),
          cancelled: row.cancelled === 1,
          at,
        };
      });
  }

  noteType(device: string, type: "computer" | "phone" | undefined): void {
    this.db.prepare("INSERT INTO task_computers (id, type) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET type = excluded.type").run(device, type ?? null);
  }

  /** Runs in the transaction that notes the message. */
  receive(from: string, kind: string, body: Body): void {
    if (kind === "task.state") {
      const { rev } = body;
      if (typeof rev !== "number" || !Number.isSafeInteger(rev) || taskOf(from, body) === undefined) return;
      this.db
        .prepare(`
          INSERT INTO computer_tasks VALUES (?, ?, ?, ?)
          ON CONFLICT (computer, task) DO UPDATE SET rev = excluded.rev, json = excluded.json WHERE excluded.rev > rev
        `)
        .run(from, body.task as string, rev, JSON.stringify(body));
    } else if (kind === "task.list") {
      const { allowed, tasks } = body;
      if (typeof allowed !== "boolean" || !Array.isArray(tasks)) return;
      this.setAllowed(from, allowed, tasks);
    } else if (kind === "task.projects") {
      if (!Array.isArray(body.projects)) return;
      this.db.prepare("DELETE FROM computer_folders WHERE computer = ?").run(from);
      for (const project of body.projects as (Body | null)[]) {
        if (!Array.isArray(project?.folders)) continue;
        for (const folder of project.folders) this.putFolder(from, folder, text(project.name));
      }
    } else if (kind === "task.answer") {
      const { id, state, why, task, folders } = body;
      if (typeof id !== "string" || (state !== "done" && state !== "refused" && state !== "unsure")) return;
      if (Array.isArray(folders)) for (const folder of folders) this.putFolder(from, folder);
      this.db
        .prepare("UPDATE computer_commands SET state = ?, why = ?, task = coalesce(?, task) WHERE id = ? AND computer = ?")
        .run(state, text(why), typeof task === "string" ? task : null, id, from);
      if (why === "not-allowed") this.setAllowed(from, false, []);
    }
  }

  /** `tasks`: the ones that are still there. */
  private setAllowed(computer: string, allowed: boolean, tasks: unknown[]): void {
    this.db
      .prepare("INSERT INTO task_computers (id, allowed) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET allowed = excluded.allowed")
      .run(computer, Number(allowed));
    this.db
      .prepare("DELETE FROM computer_tasks WHERE computer = ? AND task NOT IN (SELECT value FROM json_each(?))")
      .run(computer, JSON.stringify(allowed ? tasks : []));
    if (!allowed) this.db.prepare("DELETE FROM computer_folders WHERE computer = ?").run(computer);
  }

  /** Forgets devices that are not paired any more. */
  keepOnly(devices: readonly string[]): void {
    const ids = JSON.stringify(devices);
    for (const table of ["computer_tasks", "computer_folders", "computer_commands"]) {
      this.db.prepare(`DELETE FROM ${table} WHERE computer NOT IN (SELECT value FROM json_each(?))`).run(ids);
    }
    this.db.prepare("DELETE FROM task_computers WHERE id NOT IN (SELECT value FROM json_each(?))").run(ids);
  }

  /** `devices`: the paired ones. Newest task first. */
  view(devices: DevicesView["devices"]): TasksView {
    const known = new Map(this.db.prepare("SELECT id, type, allowed FROM task_computers").all().map((row) => [row.id as string, row]));
    const since = Date.now() - ENDED_KEEP_MS;
    return {
      computers: devices
        .filter(({ id }) => known.get(id)?.type !== "phone")
        .map(({ id, name, online }) => {
          const allowed = known.get(id)?.allowed ?? null;
          return { id, name, online, allowed: allowed === null ? null : allowed === 1 };
        }),
      tasks: this.db
        .prepare("SELECT computer, json FROM computer_tasks")
        .all()
        .flatMap((row) => taskOf(row.computer as string, JSON.parse(row.json as string) as Body) ?? [])
        .filter((task) => task.ended === undefined || task.at >= since)
        .sort((a, b) => b.at - a.at),
      commands: this.commands(),
    };
  }
}
