import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { PageEvent, ScheduleCommand, ScheduleShape } from "./page.ts";
import { nextTime, type Repeat } from "./schedule-time.ts";
import type { Store, StoredSchedule } from "./store.ts";

/** Every schedule is described in every prompt. */
const MAX_SCHEDULES = 50;
const SNOOZE_MS = 10 * 60_000;
/** News of the morning is no use in the evening, so a report that comes back is skipped when it is later than this. */
const REPORT_LATE_MS = 3 * 60 * 60_000;
const REPEATS: Record<Repeat, string> = { once: "一次", daily: "每天", weekdays: "周一到周五", weekly: "每周", monthly: "每月" };

export interface Notice {
  /** The schedule, so that a later notice takes the place of an earlier one. */
  id: string;
  title: string;
  text: string;
  /** With the buttons for done and later. */
  reminder: boolean;
}

export interface SchedulesOptions {
  store: Store;
  declarations: ToolDeclaration[];
  /** The safety gate decides whether to ask the owner. */
  ask(call: ToolCall, question: string): Promise<Prepared>;
  post(event: PageEvent): void;
  /** Lets the system wake the app at this time; null when nothing is due. Only the last call counts. */
  wake(at: number | null): void;
  notify(notice: Notice): void;
  /** Runs the task and returns the answer. Throws when there is none. */
  report(title: string, task: string): Promise<string>;
  /** Keeps the app alive while reports run. */
  setWorking(on: boolean): void;
}

/** The pipeline has checked it against the declaration. */
interface RemoveInput {
  id: string;
}

const timeText = (at: number): string =>
  new Date(at).toLocaleString("zh-CN", { month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });

/** For the system prompt. */
export function promptSchedules(store: Store): string {
  return store
    .schedules()
    .filter(({ next }) => next !== null)
    .map(({ id, kind, title, first, repeat, on }) => `- [${id}] ${kind} "${title}", ${repeat} from ${first}${on ? "" : " (paused)"}`.replace(/\s+/g, " "))
    .join("\n");
}

/** Reminders and reports at a later time. Kotlin only wakes the app; what is due is decided here. */
export class Schedules implements ToolSource {
  private readonly options: SchedulesOptions;
  private readonly store: Store;
  private readonly now: () => number;

  constructor(options: SchedulesOptions, now: () => number = Date.now) {
    this.options = options;
    this.store = options.store;
    this.now = now;
  }

  list(): ToolDeclaration[] {
    return this.options.declarations;
  }

  async prepare(call: ToolCall): Promise<Prepared> {
    try {
      return await this.options.ask(call, this.question(call));
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /** The words for the card. Throws when the call cannot work, so that the owner is not asked for nothing. */
  private question({ tool, input }: ToolCall): string {
    if (tool === "schedule.remove") {
      const { id } = input as RemoveInput;
      return this.schedule(id).title;
    }
    if (this.store.schedules().filter(({ next }) => next !== null).length >= MAX_SCHEDULES) throw new Error(`There are already ${MAX_SCHEDULES} schedules`);
    const { shape, next } = this.check(input as ScheduleShape);
    const lines = [shape.title, `${REPEATS[shape.repeat]}，${shape.repeat === "once" ? "" : "第一次 "}${timeText(next)}`];
    if (shape.task !== undefined) lines.push("", shape.task, "", "到时会自动使用你的模型服务，结果用通知告诉你。");
    return lines.join("\n");
  }

  private check(input: ScheduleShape): { shape: ScheduleShape; next: number } {
    const title = input.title.trim();
    const task = input.task?.trim() ?? "";
    if (title === "") throw new Error("The title is empty");
    if (input.kind === "report" && task === "") throw new Error("A report needs a task");
    const next = nextTime(input.first, input.repeat, this.now());
    if (next === undefined) throw new Error("This time has passed");
    const { kind, first, repeat } = input;
    return { shape: { kind, title, ...(kind === "report" ? { task } : {}), first, repeat }, next };
  }

  private schedule(id: string): StoredSchedule {
    const schedule = this.store.schedules().find((candidate) => candidate.id === id);
    if (schedule === undefined) throw new Error("There is no schedule with this id");
    return schedule;
  }

  async run({ tool, input }: ToolCall): Promise<ToolOutcome> {
    if (tool === "schedule.remove") {
      const { id } = input as RemoveInput;
      this.store.deleteSchedule(this.schedule(id).id);
      this.changed();
      return { ok: true, text: "Removed" };
    }
    const { shape, next } = this.check(input as ScheduleShape);
    const id = this.store.addSchedule(shape, next);
    this.changed();
    return { ok: true, text: `Saved with id ${id}. The first time is ${new Date(next).toString()}`, shows: { kind: "schedule", id } };
  }

  command(command: ScheduleCommand): void {
    if (command.name === "schedule.delete") this.store.deleteSchedule(command.id);
    if (command.name === "schedule.on") {
      const { first, repeat } = this.schedule(command.id);
      // What was missed during the pause stays missed.
      this.store.setSchedule(command.id, { on: command.on, next: nextTime(first, repeat, this.now()) ?? null, snoozed: null });
    }
    this.changed();
  }

  /** The owner pressed "later" on a reminder. */
  snooze(id: string): void {
    const schedule = this.store.schedules().find((candidate) => candidate.id === id);
    // It may have been deleted while its notification was still there.
    if (schedule === undefined) return;
    this.store.setSchedule(id, { ...schedule, snoozed: this.now() + SNOOZE_MS });
    this.changed();
  }

  /** Does what is due. Also after a start, because the phone may have been off. */
  async due(): Promise<void> {
    const now = this.now();
    const reports: StoredSchedule[] = [];
    for (const schedule of this.store.schedules()) {
      const { id, on, next, snoozed, kind, title, first, repeat } = schedule;
      if (!on) continue;
      const isDue = next !== null && next <= now;
      const isSnoozed = snoozed !== null && snoozed <= now;
      if (!isDue && !isSnoozed) continue;
      // Saved first: when the app is killed now, one is lost, but none comes twice.
      this.store.setSchedule(id, { on, next: isDue ? (nextTime(first, repeat, now) ?? null) : next, snoozed: isSnoozed ? null : snoozed });
      if (kind === "reminder") this.options.notify({ id, title, text: isDue && now - next > 60_000 ? `原定 ${timeText(next)}` : "", reminder: true });
      else if (isDue && (repeat === "once" || now - next <= REPORT_LATE_MS)) reports.push(schedule);
    }
    this.changed();
    if (reports.length === 0) return;
    // For all of them at once: later the system would not let the app start its service from the background.
    this.options.setWorking(true);
    try {
      for (const { id, title, task = "" } of reports) {
        const text = await this.options.report(title, task).catch((error: Error) => `没有完成：${error.message}`);
        this.options.notify({ id, title, text, reminder: false });
      }
    } finally {
      this.options.setWorking(false);
    }
  }

  /** Shows the present state on the page, and tells the system when to wake the app. */
  changed(): void {
    const schedules = this.store.schedules();
    const times = schedules.filter(({ on }) => on).flatMap(({ next, snoozed }) => [next, snoozed].filter((at) => at !== null));
    this.options.wake(times.length === 0 ? null : Math.min(...times));
    this.options.post({
      type: "schedules",
      items: schedules.filter(({ next }) => next !== null).map(({ snoozed: _, next, on, ...schedule }) => ({ ...schedule, on, next: on ? next : null })),
    });
  }
}
