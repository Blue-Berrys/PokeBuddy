import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import { parseFormula } from "./formula.ts";
import type { EntryValues, EntryView, PageEvent, TrackerColor, TrackerCommand, TrackerField, TrackerShape, WidgetView } from "./page.ts";
import type { Store, StoredTracker } from "./store.ts";

/** Every tracker is described in every prompt. */
const MAX_TRACKERS = 50;
const MAX_FIELDS = 8;
const MAX_READ = 200;
const MAX_SHOWN = 1_000;
const MAX_RECENT = 7;
const MAX_QUICK = 3;
/** How far back a streak is counted. */
const DAYS_BACK = 400;
const MAX_DAY_ENTRIES = 5_000;
const NOT_READABLE = "The owner does not let you read this tracker";
const TYPES: Record<TrackerField["type"], string> = { number: "数字", text: "文字", check: "勾选", date: "日期" };
const COLORS: Record<TrackerColor, string> = { indigo: "靛蓝", blue: "蓝", teal: "青", green: "绿", orange: "橙", pink: "粉" };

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

/** The field a goal, a total or a streak counts. */
function countedField({ fields, view }: TrackerShape): TrackerField | undefined {
  const type = { goal: "number", total: "number", streak: "check", line: undefined, list: undefined }[view];
  return fields.find((field) => field.type === type && field.formula === undefined);
}

function cleanShape(input: TrackerShape): TrackerShape {
  const name = input.name.trim();
  const fields = input.fields.map(({ name, type, unit, formula }) => ({
    name: name.trim(),
    type,
    ...(type === "number" && unit?.trim() ? { unit: unit.trim() } : {}),
    ...(formula === undefined ? {} : { formula: formula.trim() }),
  }));
  if (name === "" || fields.some((field) => field.name === "")) throw new Error("A name is empty");
  if (fields.length > MAX_FIELDS) throw new Error(`A tracker has at most ${MAX_FIELDS} fields`);
  if (new Set(fields.map((field) => field.name)).size !== fields.length) throw new Error("Two fields have the same name");
  if (input.view === "line" && !fields.some((field) => field.type === "number")) throw new Error("A chart needs a number");
  if (fields.every((field) => field.formula !== undefined)) throw new Error("The owner needs a field to fill in");
  for (const field of fields) {
    if (field.formula === undefined) continue;
    if (field.type !== "number") throw new Error("Only a number can have a formula");
    for (const needed of parseFormula(field.formula).fields) {
      const fits = fields.some((other) => other.name === needed && other.type === "number" && other.formula === undefined);
      if (!fits) throw new Error(`The formula needs "${needed}", which is not a number the owner fills in`);
    }
  }
  const shape = { name, fields, view: input.view, ...(input.color === undefined ? {} : { color: input.color }) };
  if (input.view === "streak" && countedField(shape) === undefined) throw new Error("A streak needs a check field");
  if (input.view === "total" && countedField(shape) === undefined) throw new Error("A total needs a number the owner fills in");
  if (input.view !== "goal") return shape;
  const { goal, quick = [] } = input;
  if (countedField(shape) === undefined) throw new Error("A goal needs a number the owner fills in");
  if (goal === undefined || !Number.isFinite(goal) || goal <= 0) throw new Error("The view goal needs a goal above 0");
  if (quick.length > MAX_QUICK || !quick.every((amount) => Number.isFinite(amount) && amount > 0)) {
    throw new Error(`quick has at most ${MAX_QUICK} amounts above 0`);
  }
  return { ...shape, goal, ...(quick.length === 0 ? {} : { quick }) };
}

/** Checks values against the fields. A field may be left out, but not all of them. */
export function checkValues(fields: TrackerField[], values: EntryValues): EntryValues {
  const checked = Object.entries(values).map(([name, value]) => {
    const field = fields.find((candidate) => candidate.name === name);
    if (field === undefined) throw new Error(`There is no field "${name}"`);
    if (field.formula !== undefined) throw new Error(`"${name}" is calculated by the app, so leave it out`);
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

/** The entries with the fields the app calculates. They are not saved, so a changed formula is right at once. */
function calculated(fields: TrackerField[], entries: EntryView[]): EntryView[] {
  const formulas = fields.flatMap(({ name, formula }) => (formula === undefined ? [] : [{ name, formula: parseFormula(formula) }]));
  if (formulas.length === 0) return entries;
  return entries.map((entry) => {
    const values = { ...entry.values };
    for (const { name, formula } of formulas) {
      const value = formula.calculate(entry.values);
      if (value !== undefined) values[name] = value;
    }
    return { ...entry, values };
  });
}

/** A field in the words of a card. */
function fieldText({ name, type, unit, formula }: TrackerField): string {
  return `${name}（${[formula === undefined ? TYPES[type] : `自动计算：${formula}`, unit].filter(Boolean).join("，")}）`;
}

/** How it is drawn, in the words of a card. */
function viewText(shape: TrackerShape): string {
  if (shape.view === "goal") return `每天目标 ${shape.goal}${countedField(shape)?.unit === undefined ? "" : ` ${countedField(shape)?.unit}`}`;
  return { line: "折线图", total: "按天和按月合计", streak: "每天打卡", list: "列表" }[shape.view];
}

/** What a day adds up to: the amounts of a goal or a total, or how often a streak was done. Days as YYYY-MM-DD. */
function dayTotals(shape: TrackerShape, entries: EntryView[]): Record<string, number> {
  const field = countedField(shape);
  const days: Record<string, number> = {};
  if (field === undefined) return days;
  for (const { at, values } of entries) {
    const day = localTime(at).slice(0, 10);
    // Without the rounding, 0.1 + 0.2 is 0.30000000000000004.
    days[day] = Number(((days[day] ?? 0) + Number(values[field.name] ?? 0)).toFixed(4));
  }
  return days;
}

export const valuesText = (fields: TrackerField[], values: EntryValues): string =>
  fields
    .filter(({ name }) => Object.hasOwn(values, name))
    .map(({ name, unit }) => `${name}: ${values[name]}${unit === undefined ? "" : ` ${unit}`}`)
    .join(", ");

/** What trackers exist, for the system prompt. Their entries are only read with tracker.read. */
export function promptTrackers(store: Store): string {
  return store
    .trackers()
    .map(({ id, readable, ...shape }) => {
      const list = shape.fields
        .map(({ name, type, unit, formula }) => `${name} (${[type, unit, formula && `calculated: ${formula}`].filter(Boolean).join(", ")})`)
        .join(", ");
      const view = shape.view === "goal" ? `goal of ${shape.goal} a day` : shape.view;
      return `- [${id}] ${shape.name}: ${list}. View: ${view}${readable ? "" : ". You may not read its entries"}`.replace(/\s+/g, " ");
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
  showWidgets(items: WidgetView[]): void;
  pin(id: string): void;
}

interface ShapeChange extends Partial<Omit<TrackerShape, "fields">> {
  add?: TrackerField[];
  /** Names of calculated fields. */
  remove?: string[];
}

/** The tracker with the change. Fields that hold what the owner recorded stay. */
function updateShape(shape: TrackerShape, change: ShapeChange): TrackerShape {
  const { fields } = shape;
  const { add = [], remove = [], name, view, color, goal, quick } = change;
  const same = [name, view, color, goal, quick].every((part) => part === undefined);
  if (same && add.length + remove.length === 0) throw new Error("There is nothing to change");
  const isCalculated = (name: string) => fields.some((field) => field.name === name && field.formula !== undefined);
  const kept = remove.find((name) => !isCalculated(name));
  if (kept !== undefined) throw new Error(`"${kept}" is not a calculated field, so it cannot be removed`);
  const replaced = add.filter(({ formula }) => formula !== undefined).map((field) => field.name.trim()).filter(isCalculated);
  const gone = new Set([...remove, ...replaced]);
  return cleanShape({
    ...shape,
    ...(name === undefined ? {} : { name }),
    ...(view === undefined ? {} : { view }),
    ...(color === undefined ? {} : { color }),
    ...(goal === undefined ? {} : { goal }),
    ...(quick === undefined ? {} : { quick }),
    fields: [...fields.filter((field) => !gone.has(field.name)), ...add],
  });
}

type ToolInput = TrackerShape & ShapeChange & { tracker: string; values: EntryValues; at?: string; from?: string; to?: string };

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
      const shape = cleanShape(input);
      const { name, fields, view } = shape;
      const drawn = view === "goal" || view === "total" || view === "streak" ? [viewText(shape)] : [];
      return [name, ...fields.map((field) => `· ${fieldText(field)}`), ...drawn].join("\n");
    }
    const tracker = this.tracker(input.tracker);
    if (call.tool === "tracker.add") {
      const time = input.at === undefined ? "" : `\n${localTime(parseTime(input.at)).replace("T", " ")}`;
      return `${tracker.name}\n${valuesText(tracker.fields, checkValues(tracker.fields, input.values))}${time}`;
    }
    if (call.tool === "tracker.update") {
      const shape = updateShape(tracker, input);
      const { name, fields } = shape;
      const title = name === tracker.name ? name : `${tracker.name} → ${name}`;
      const added = new Set((input.add ?? []).map((field) => field.name.trim()));
      return [
        title,
        ...(input.remove ?? []).map((field) => `− ${field}`),
        ...fields.filter((field) => added.has(field.name)).map((field) => `+ ${fieldText(field)}`),
        ...(input.view === undefined && input.goal === undefined ? [] : [`改成${viewText(shape)}`]),
        ...(input.quick === undefined ? [] : [`快捷数量：${input.quick.join("、")}`]),
        ...(input.color === undefined ? [] : [`颜色：${COLORS[input.color]}`]),
      ].join("\n");
    }
    if (!tracker.readable) throw new Error(NOT_READABLE);
    return tracker.name;
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const input = call.input as ToolInput;
    if (call.tool === "tracker.create") {
      const id = this.store.addTracker(cleanShape(input));
      this.changed();
      return { ok: true, text: `Made the tracker with id ${id}. The owner sees it in the chat now, and always under 组件`, shows: { kind: "tracker", id } };
    }
    const tracker = this.tracker(input.tracker);
    if (call.tool === "tracker.add") {
      const at = input.at === undefined ? Date.now() : parseTime(input.at);
      this.store.addEntry(tracker.id, at, checkValues(tracker.fields, input.values));
      this.changed();
      return { ok: true, text: `Added to ${tracker.name}`, shows: { kind: "tracker", id: tracker.id } };
    }
    if (call.tool === "tracker.update") {
      this.store.updateTracker(tracker.id, updateShape(tracker, input));
      this.changed();
      return { ok: true, text: "Changed the tracker, and its entries stay. The owner sees it in the chat now", shows: { kind: "tracker", id: tracker.id } };
    }
    // The owner may have turned it off while the card was open.
    if (!tracker.readable) return { ok: false, text: NOT_READABLE };
    const entries = this.store.entries(tracker.id, {
      limit: MAX_READ + 1,
      ...(input.from === undefined ? {} : { from: parseTime(input.from) }),
      // Times have no seconds, so the end means its whole minute.
      ...(input.to === undefined ? {} : { to: parseTime(input.to) + 59_999 }),
    });
    const lines = calculated(tracker.fields, entries.slice(0, MAX_READ)).map(({ at, values }) => `${localTime(at)} ${valuesText(tracker.fields, values)}`);
    if (entries.length > MAX_READ) lines.push("There are older ones. Ask for an earlier time.");
    return { ok: true, text: lines.join("\n") || "No entries", shows: { kind: "tracker", id: tracker.id } };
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
    const items = trackers.map((tracker) => {
      const recent = calculated(tracker.fields, this.store.entries(tracker.id, { limit: MAX_RECENT }));
      const days = dayTotals(tracker, this.store.entries(tracker.id, { from: Date.now() - DAYS_BACK * 86_400_000, limit: MAX_DAY_ENTRIES }));
      return { ...tracker, latest: recent[0] ?? null, recent, days };
    });
    this.options.post({ type: "trackers", items });
    this.options.showWidgets(items.map(({ recent: _, days: __, ...item }) => item));
    const id = this.opened;
    if (id === undefined || !trackers.some((tracker) => tracker.id === id)) return;
    const entries = calculated(this.tracker(id).fields, this.store.entries(id, { limit: MAX_SHOWN + 1 }));
    this.options.post({ type: "entries", trackerId: id, entries: entries.slice(0, MAX_SHOWN), more: entries.length > MAX_SHOWN });
  }
}
