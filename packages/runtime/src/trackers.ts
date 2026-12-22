import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { EntryValues, PageEvent, TrackerCommand, TrackerField, TrackerShape, TrackerView } from "./page.ts";
import type { Store, StoredTracker } from "./store.ts";

/** Every tracker is described in every prompt. */
const MAX_TRACKERS = 50;
const MAX_READ = 200;
const MAX_SHOWN = 1_000;
const NOT_READABLE = "The owner does not let you read this tracker";
const TYPES: Record<TrackerField["type"], string> = { number: "数字", text: "文字", check: "勾选", date: "日期" };

const pad = (part: number): string => String(part).padStart(2, "0");

/** YYYY-MM-DDTHH:mm in the phone's time zone. */
function localTime(millis: number): string {
  const d = new Date(millis);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Throws for a day that does not exist, which Date would move to the next month. */
function parseTime(text: string): number {
  const millis = new Date(text).getTime();
  if (Number.isNaN(millis) || localTime(millis).slice(0, 10) !== text.slice(0, 10)) throw new Error(`Not a time: ${text}`);
  return millis;
}

function cleanShape(input: TrackerShape): TrackerShape {
  const name = input.name.trim();
  const fields = input.fields.map(({ name, type, unit }) => ({
    name: name.trim(),
    type,
    ...(type === "number" && unit?.trim() ? { unit: unit.trim() } : {}),
  }));
  if (name === "" || fields.some((field) => field.name === "")) throw new Error("A name is empty");
  if (new Set(fields.map((field) => field.name)).size !== fields.length) throw new Error("Two fields have the same name");
  if (input.view === "line" && !fields.some((field) => field.type === "number")) throw new Error("A chart needs a number");
  return { name, fields, view: input.view };
}

/** Checks values against the fields. A field may be left out, but not all of them. */
export function checkValues(fields: TrackerField[], values: EntryValues): EntryValues {
  const checked = Object.entries(values).map(([name, value]) => {
    const field = fields.find((candidate) => candidate.name === name);
    if (field === undefined) throw new Error(`There is no field "${name}"`);
    const fits = {
      number: () => typeof value === "number" && Number.isFinite(value),
      text: () => typeof value === "string" && value.trim() !== "" && value.length <= 500,
      check: () => typeof value === "boolean",
      date: () => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseTime(`${value}T00:00`)),
    };
    if (!fits[field.type]()) throw new Error(`The value of "${name}" is not a ${field.type}`);
    return [name, value] as const;
  });
  if (checked.length === 0) throw new Error("The entry is empty");
  return Object.fromEntries(checked);
}

const valuesText = (fields: TrackerField[], values: EntryValues): string =>
  fields
    .filter(({ name }) => Object.hasOwn(values, name))
    .map(({ name, unit }) => `${name}: ${values[name]}${unit === undefined ? "" : ` ${unit}`}`)
    .join(", ");

/** What trackers exist, for the system prompt. Their entries are only read with tracker.read. */
export function promptTrackers(store: Store): string {
  return store
    .trackers()
    .map(({ id, name, fields, readable }) => {
      const list = fields.map((field) => `${field.name} (${field.type}${field.unit === undefined ? "" : `, ${field.unit}`})`).join(", ");
      return `- [${id}] ${name}: ${list}${readable ? "" : ". You may not read its entries"}`.replace(/\s+/g, " ");
    })
    .join("\n");
}

/** An entry from a widget. */
export interface WidgetEntry {
  /** Chosen by the widget's window, and the same when it tries again. */
  id: string;
  trackerId: string;
  at: number;
  values: EntryValues;
}

export interface TrackersOptions {
  store: Store;
  declarations: ToolDeclaration[];
  /** The safety gate decides whether to ask the owner. */
  ask(call: ToolCall, question: string): Promise<Prepared>;
  post(event: PageEvent): void;
  /** Gives the widgets their copy. */
  showWidgets(items: TrackerView[]): void;
  pin(id: string): void;
}

type ToolInput = TrackerShape & { tracker: string; values: EntryValues; at?: string; from?: string; to?: string };

/** Small forms the owner records with. A tracker is data that the app draws, never code. */
export class Trackers implements ToolSource {
  private readonly options: TrackersOptions;
  private readonly store: Store;
  /** The tracker on the page, kept up to date while the Herder writes to it. */
  private opened: string | undefined;

  constructor(options: TrackersOptions) {
    this.options = options;
    this.store = options.store;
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
  private question(call: ToolCall): string {
    const input = call.input as ToolInput;
    if (call.tool === "tracker.create") {
      if (this.store.trackers().length >= MAX_TRACKERS) throw new Error(`There are already ${MAX_TRACKERS} trackers`);
      const { name, fields } = cleanShape(input);
      return [name, ...fields.map((field) => `· ${field.name}（${TYPES[field.type]}${field.unit === undefined ? "" : `，${field.unit}`}）`)].join("\n");
    }
    const tracker = this.tracker(input.tracker);
    if (call.tool === "tracker.add") {
      const time = input.at === undefined ? "" : `\n${localTime(parseTime(input.at)).replace("T", " ")}`;
      return `${tracker.name}\n${valuesText(tracker.fields, checkValues(tracker.fields, input.values))}${time}`;
    }
    if (!tracker.readable) throw new Error(NOT_READABLE);
    return tracker.name;
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const input = call.input as ToolInput;
    if (call.tool === "tracker.create") {
      const id = this.store.addTracker(cleanShape(input));
      this.changed();
      return { ok: true, text: `Made the tracker with id ${id}. The owner finds it under 组件` };
    }
    const tracker = this.tracker(input.tracker);
    if (call.tool === "tracker.add") {
      const at = input.at === undefined ? Date.now() : parseTime(input.at);
      this.store.addEntry(tracker.id, at, checkValues(tracker.fields, input.values));
      this.changed();
      return { ok: true, text: `Added to ${tracker.name}` };
    }
    // The owner may have turned it off while the card was open.
    if (!tracker.readable) return { ok: false, text: NOT_READABLE };
    const entries = this.store.entries(tracker.id, {
      limit: MAX_READ + 1,
      ...(input.from === undefined ? {} : { from: parseTime(input.from) }),
      // Times have no seconds, so the end means its whole minute.
      ...(input.to === undefined ? {} : { to: parseTime(input.to) + 59_999 }),
    });
    const lines = entries.slice(0, MAX_READ).map(({ at, values }) => `${localTime(at)} ${valuesText(tracker.fields, values)}`);
    if (entries.length > MAX_READ) lines.push("There are older ones. Ask for an earlier time.");
    return { ok: true, text: lines.join("\n") || "No entries" };
  }

  /** Throws when the entry is not saved. */
  record({ id, trackerId, at, values }: WidgetEntry): void {
    this.store.addEntry(trackerId, at, checkValues(this.tracker(trackerId).fields, values), id);
    this.changed();
  }

  /** What the owner does on the pages. */
  command(command: TrackerCommand): void {
    switch (command.name) {
      case "trackers":
        this.opened = undefined;
        break;
      case "tracker.open":
        this.opened = command.id;
        break;
      case "tracker.readable":
        this.store.setReadable(command.id, command.on);
        break;
      case "tracker.delete":
        this.store.deleteTracker(command.id);
        break;
      case "tracker.pin":
        this.options.pin(command.id);
        return;
      case "entry.save": {
        const values = checkValues(this.tracker(command.trackerId).fields, command.values);
        if (!Number.isFinite(command.at)) throw new Error("The time is missing");
        if (command.id === null) this.store.addEntry(command.trackerId, command.at, values);
        else this.store.updateEntry(command.id, command.at, values);
        break;
      }
      case "entry.delete":
        this.store.deleteEntry(command.id);
        break;
    }
    this.changed();
  }

  private tracker(id: string): StoredTracker {
    const tracker = this.store.trackers().find((candidate) => candidate.id === id);
    if (tracker === undefined) throw new Error("There is no tracker with this id");
    return tracker;
  }

  /** Shows the present state on the page and the widgets. */
  changed(): void {
    const trackers = this.store.trackers();
    const items = trackers.map((tracker) => ({ ...tracker, latest: this.store.entries(tracker.id, { limit: 1 })[0] ?? null }));
    this.options.post({ type: "trackers", items });
    this.options.showWidgets(items);
    const id = this.opened;
    if (id === undefined || !trackers.some((tracker) => tracker.id === id)) return;
    const entries = this.store.entries(id, { limit: MAX_SHOWN + 1 });
    this.options.post({ type: "entries", trackerId: id, entries: entries.slice(0, MAX_SHOWN), more: entries.length > MAX_SHOWN });
  }
}
