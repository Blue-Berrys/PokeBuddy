import type { DevicesView, TaskStage, TasksView, TaskView, TaskWait } from "./page.ts";
import type { Store } from "./store.ts";

/** What the phone says it understands: AgentHerd's messages about tasks. */
export const TASKS_ABILITY = "tasks/1";

/** As on the computer: a task that ended earlier is not shown any more. */
const ENDED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const STAGES: Record<TaskStage, true> = { queued: true, working: true, "needs-owner": true, stuck: true, done: true, failed: true };

type Body = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function waitOf(value: unknown): TaskWait[] {
  const wait = (value ?? {}) as Body;
  if (typeof wait.itemId !== "string" || typeof wait.until !== "number") return [];
  const reason = text(wait.reason);
  return [{ id: wait.itemId, title: text(wait.title), text: text(wait.text), until: wait.until, ...(reason === "" ? {} : { reason }) }];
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
    report: text(body.report),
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
    `);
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
      this.db
        .prepare("INSERT INTO task_computers (id, allowed) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET allowed = excluded.allowed")
        .run(from, Number(allowed));
      this.db
        .prepare("DELETE FROM computer_tasks WHERE computer = ? AND task NOT IN (SELECT value FROM json_each(?))")
        .run(from, JSON.stringify(allowed ? tasks : []));
    }
  }

  /** Forgets devices that are not paired any more. */
  keepOnly(devices: readonly string[]): void {
    const ids = JSON.stringify(devices);
    this.db.prepare("DELETE FROM computer_tasks WHERE computer NOT IN (SELECT value FROM json_each(?))").run(ids);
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
    };
  }
}
