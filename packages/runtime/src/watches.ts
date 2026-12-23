import { createHash, randomUUID } from "node:crypto";
import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { EntryValues, MessageSource, PageEvent, SourceState, WatchCommand, WatchShape } from "./page.ts";
import { parsePattern, plainText } from "./pattern.ts";
import type { Store, StoredTracker, StoredWatch } from "./store.ts";
import { checkValues, valuesText } from "./trackers.ts";

/** Every watch is described in every prompt. */
const MAX_WATCHES = 50;
const MAX_PATTERNS = 5;
const MAX_EXAMPLES = 5;
const DAY = 86_400_000;
/** How far back the card tells the owner what fits. */
const PREVIEW_DAYS = 90;
/** The same words from the same sender within this time are one message that arrived twice. */
const SAME_MESSAGE: Record<MessageSource, number> = { sms: 10 * 60_000, notification: 10_000 };
/** A bank and a payment app may both tell about one payment. */
const SAME_EVENT = 3 * 60_000;
const SOURCES: Record<MessageSource, string> = { sms: "短信", notification: "通知" };

export interface Message {
  source: MessageSource;
  /** The number of a text message, or the package of the app. */
  from: string;
  text: string;
  at: number;
}

export interface WatchesOptions {
  store: Store;
  declarations: ToolDeclaration[];
  ask(call: ToolCall, question: string): Promise<Prepared>;
  post(event: PageEvent): void;
  /** Entries were added, so the page and the widgets must show them. */
  trackersChanged(): void;
  sources(): Promise<Record<MessageSource, SourceState>>;
  /** Kotlin asks the owner before it turns one on. */
  setSource(source: MessageSource, on: boolean): Promise<void>;
  /** What the phone still has, newest first. Kotlin leaves out messages with a code. Notifications are of one app only. */
  messages(source: MessageSource, since: number, app?: string): Promise<Message[]>;
  /** Kotlin passes on notifications of these apps only. */
  setApps(apps: string[]): void;
}

interface CreateInput extends WatchShape {
  tracker: string;
  replaces?: string;
  past_days?: number;
}

interface ExamplesInput {
  source: MessageSource;
  from?: string;
  words?: string;
  days?: number;
}

/** What the model may see of a message: its form, but no number and no link. */
export const hideNumbers = (text: string): string =>
  plainText(text)
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "[link]")
    .replace(/\d/g, "0");

const isFrom = (shape: { source: MessageSource; from?: string }, message: Message): boolean =>
  message.source === shape.source && (shape.source === "sms" ? message.from.includes(shape.from ?? "") : message.from === shape.from);

function cleanWatch(tracker: StoredTracker, { source, from = "", patterns, set }: WatchShape): WatchShape {
  const sender = from.trim();
  if (source === "notification" && !/^\w+(\.\w+)+$/.test(sender)) throw new Error("from must be the package name of the app, such as com.tencent.mm");
  if (patterns.length === 0 || patterns.length > MAX_PATTERNS) throw new Error(`A watch has 1 to ${MAX_PATTERNS} patterns`);
  const fixed = set === undefined || Object.keys(set).length === 0 ? undefined : checkValues(tracker.fields, set);
  for (const pattern of patterns) {
    const { fields } = parsePattern(pattern, tracker.fields);
    const twice = fields.find((name) => fixed !== undefined && Object.hasOwn(fixed, name));
    if (twice !== undefined) throw new Error(`"${twice}" is both in a pattern and in set`);
    if (fields.length === 0 && fixed === undefined) throw new Error("The pattern fills in nothing. Name a field as {field}");
  }
  return { source, ...(sender === "" ? {} : { from: sender }), patterns, ...(fixed === undefined ? {} : { set: fixed }) };
}

/** What the watch reads from the message; undefined when it does not fit. */
function read(tracker: StoredTracker, shape: WatchShape, message: Message): { values: EntryValues; numbers: string } | undefined {
  if (!isFrom(shape, message)) return undefined;
  for (const pattern of shape.patterns) {
    const found = parsePattern(pattern, tracker.fields).match(message.text);
    if (found === undefined) continue;
    const numbers = tracker.fields.flatMap(({ name }) => (typeof found[name] === "number" ? [found[name]] : []));
    return { values: checkValues(tracker.fields, { ...shape.set, ...found }), numbers: numbers.length === 0 ? "" : JSON.stringify(numbers) };
  }
  return undefined;
}

const sourceText = ({ source, from }: WatchShape): string =>
  from === undefined ? `所有${SOURCES[source]}` : source === "sms" ? `短信，号码含 ${from}` : `通知，来自 ${from}`;

/** For the system prompt. */
export function promptWatches(store: Store): string {
  const trackers = store.trackers();
  return store
    .watches()
    .map(({ id, trackerId, on, source, from, patterns }) => {
      const name = trackers.find((tracker) => tracker.id === trackerId)?.name;
      return `- [${id}] fills ${name} from ${source}${from === undefined ? "" : ` of ${from}`}: ${patterns.join(" | ")}${on ? "" : " (off)"}`.replace(/\s+/g, " ");
    })
    .join("\n");
}

/** Rules that fill trackers from text messages and notifications, on the phone and without the model (ADR 0017). */
export class Watches implements ToolSource {
  private readonly options: WatchesOptions;
  private readonly store: Store;
  /** What the owner saw on the card, by the id of the call. Only this goes to the model. */
  private readonly examples = new Map<string, string>();

  constructor(options: WatchesOptions) {
    this.options = options;
    this.store = options.store;
  }

  list(): ToolDeclaration[] {
    return this.options.declarations;
  }

  async prepare(call: ToolCall): Promise<Prepared> {
    try {
      const question = call.tool === "watch.examples" ? await this.findExamples(call) : await this.preview(call.input as CreateInput);
      const prepared = await this.options.ask(call, question);
      if (!prepared.ok) this.examples.delete(call.id);
      return prepared;
    } catch (error) {
      this.examples.delete(call.id);
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  private async turnOn(source: MessageSource): Promise<void> {
    const ready = async () => {
      const { on, allowed } = (await this.options.sources())[source];
      return on && allowed;
    };
    if (await ready()) return;
    await this.setSource(source, true);
    if (!(await ready())) throw new Error(`The system does not let the app read ${source === "sms" ? "text messages" : "notifications"} yet. The owner finds what is missing under 设置 → 自动记录`);
  }

  private async setSource(source: MessageSource, on: boolean): Promise<void> {
    const before = (await this.options.sources())[source].on;
    await this.options.setSource(source, on);
    // What arrived while it was off stays unread.
    if (on && !before) this.store.restartWatches(source, Date.now());
  }

  private async findExamples({ id, input }: ToolCall): Promise<string> {
    const { source, words = "", days = 30, ...rest } = input as ExamplesInput;
    const from = rest.from?.trim() ?? "";
    const wanted = plainText(words).split(" ").filter(Boolean);
    if (source === "notification" && from === "") throw new Error("Give the package name of the app in from");
    if (wanted.length === 0 && from === "") throw new Error("Give words that are in the message, or its sender");
    await this.turnOn(source);
    const found = (await this.options.messages(source, Date.now() - days * DAY, from)).filter(
      (message) => isFrom({ source, from }, message) && wanted.every((word) => plainText(message.text).includes(word)),
    );
    // Messages that differ only in their numbers have one form.
    const forms = [...new Set(found.map((message) => `${message.from}: ${hideNumbers(message.text)}`))].slice(0, MAX_EXAMPLES);
    if (forms.length === 0) {
      throw new Error(
        source === "sms"
          ? "No text message fits. Try other words, or ask the owner for an example"
          : "No notification that is on the phone now fits. Ask the owner for the words of one",
      );
    }
    const text = forms.join("\n\n");
    this.examples.set(id, text);
    return `这些内容会发给你设置的模型服务，用来写规则。数字已经换成 0：\n\n${text}`;
  }

  /** The words for the card. Throws when the watch cannot work, so that the owner is not asked for nothing. */
  private async preview(input: CreateInput): Promise<string> {
    const { tracker, shape } = this.check(input);
    await this.turnOn(shape.source);
    const lines = [tracker.name, sourceText(shape), ...shape.patterns.map((pattern) => `· ${pattern}`)];
    if (shape.set !== undefined) lines.push(`固定填写 ${valuesText(tracker.fields, shape.set)}`);
    if (shape.source === "sms") {
      const fitting = await this.fitting(tracker, shape, PREVIEW_DAYS);
      lines.push("", fitting.length === 0 ? `最近 ${PREVIEW_DAYS} 天没有符合的短信` : `最近 ${PREVIEW_DAYS} 天有 ${fitting.length} 条符合，例如：`);
      for (const { at, values } of fitting.slice(0, 3)) lines.push(`· ${new Date(at).toLocaleDateString("zh-CN")} ${valuesText(tracker.fields, values)}`);
      const { past_days: days = 0 } = input;
      const past = fitting.filter(({ at }) => at >= Date.now() - days * DAY).length;
      if (past > 0) lines.push("", `同时记下最近 ${days} 天的 ${past} 条`);
    }
    lines.push("", "以后收到符合的就自动记下，不经过模型。");
    return lines.join("\n");
  }

  private check(input: CreateInput): { tracker: StoredTracker; shape: WatchShape } {
    const tracker = this.store.trackers().find(({ id }) => id === input.tracker);
    if (tracker === undefined) throw new Error("There is no tracker with this id. Make the tracker first");
    const watches = this.store.watches();
    if (input.replaces !== undefined && !watches.some(({ id }) => id === input.replaces)) throw new Error("There is no watch with the id in replaces");
    if (input.replaces === undefined && watches.length >= MAX_WATCHES) throw new Error(`There are already ${MAX_WATCHES} watches`);
    return { tracker, shape: cleanWatch(tracker, input) };
  }

  private async fitting(tracker: StoredTracker, shape: WatchShape, days: number): Promise<{ at: number; values: EntryValues }[]> {
    const messages = await this.options.messages(shape.source, Date.now() - days * DAY);
    return messages.flatMap((message) => {
      const found = read(tracker, shape, message);
      return found === undefined ? [] : [{ at: message.at, values: found.values }];
    });
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    if (call.tool === "watch.examples") {
      const text = this.examples.get(call.id);
      this.examples.delete(call.id);
      if (text === undefined) return { ok: false, text: "The owner did not see these examples" };
      return { ok: true, text: `Every digit is hidden as 0, so write * or a field where one stands.\n${text}` };
    }
    const input = call.input as CreateInput;
    const { tracker, shape } = this.check(input);
    const since = Date.now() - (shape.source === "sms" ? (input.past_days ?? 0) : 0) * DAY;
    const id = this.store.saveWatch(tracker.id, shape, since, input.replaces);
    const fitting = shape.source === "sms" ? (await this.fitting(tracker, shape, PREVIEW_DAYS)).length : 0;
    const recorded = shape.source === "sms" ? await this.readInbox(since) : 0;
    await this.changed();
    const known = shape.source === "sms" ? ` ${fitting} text messages of the last ${PREVIEW_DAYS} days fit, and ${recorded} were recorded.` : "";
    return { ok: true, text: `Made the watch with id ${id}.${known} New messages that fit are recorded by the app itself`, shows: { kind: "tracker", id: tracker.id } };
  }

  /** A message that has just arrived. */
  receive(message: Message): void {
    if (this.record([message]) > 0) this.options.trackersChanged();
  }

  /** Text messages that arrived while the system did not let the app run. */
  async catchUp(): Promise<void> {
    if (!this.store.watches().some(({ on, source }) => on && source === "sms")) return;
    const { on, allowed } = (await this.options.sources()).sms;
    if (!on || !allowed) return;
    const seen = Number(this.store.meta("sms.read") ?? Date.now() - 30 * DAY);
    // A little earlier: the time of the network and of the phone differ.
    await this.readInbox(seen - SAME_MESSAGE.sms);
  }

  private async readInbox(since: number): Promise<number> {
    const now = Date.now();
    const count = this.record((await this.options.messages("sms", since)).toReversed());
    this.store.setMeta("sms.read", String(now));
    if (count > 0) this.options.trackersChanged();
    return count;
  }

  /** Returns how many entries are new. */
  private record(messages: Message[]): number {
    const trackers = this.store.trackers();
    const watches = this.store.watches().filter(({ on }) => on);
    let count = 0;
    for (const message of messages) {
      for (const watch of watches) {
        const tracker = trackers.find(({ id }) => id === watch.trackerId);
        if (tracker !== undefined && message.at >= watch.since && this.capture(tracker, watch, message)) count += 1;
      }
    }
    return count;
  }

  private capture(tracker: StoredTracker, watch: StoredWatch, message: Message): boolean {
    let found: ReturnType<typeof read>;
    try {
      found = read(tracker, watch, message);
    } catch {
      // The tracker changed so that the watch does not fit it any more. The page says so.
      return false;
    }
    if (found === undefined) return false;
    const { values, numbers } = found;
    const { source, from, at } = message;
    // The words themselves are not kept.
    const hash = createHash("sha256").update(`${source}\n${from}\n${plainText(message.text)}`).digest("hex");
    return this.store.transaction(() => {
      if (this.store.hasCapture(tracker.id, hash, at, SAME_MESSAGE[source])) return false;
      const twin = numbers === "" ? undefined : this.store.twinEntry(tracker.id, { source, from, numbers, at }, SAME_EVENT);
      const entryId = twin ?? randomUUID();
      if (twin === undefined) this.store.addEntry(tracker.id, at, values, entryId);
      this.store.addCapture({ trackerId: tracker.id, entryId, source, from, hash, numbers, at });
      return twin === undefined;
    });
  }

  async command(command: WatchCommand): Promise<void> {
    switch (command.name) {
      case "watches":
        break;
      case "source.set":
        try {
          await this.setSource(command.source, command.on);
        } finally {
          await this.changed();
        }
        return;
      case "watch.on":
        this.store.setWatch(command.id, command.on, Date.now());
        break;
      case "watch.delete":
        this.store.deleteWatch(command.id);
        break;
    }
    await this.changed();
  }

  /** Shows the present state on the page, and tells Kotlin which apps matter. */
  async changed(): Promise<void> {
    const watches = this.store.watches();
    const trackers = this.store.trackers();
    this.options.setApps([...new Set(watches.flatMap(({ on, source, from }) => (on && source === "notification" && from !== undefined ? [from] : [])))]);
    const items = watches.map(({ since: _, ...watch }) => {
      const tracker = trackers.find(({ id }) => id === watch.trackerId);
      return { ...watch, trackerName: tracker?.name ?? "", broken: tracker === undefined || !fits(tracker, watch) };
    });
    this.options.post({ type: "watches", sources: await this.options.sources(), items });
  }
}

function fits(tracker: StoredTracker, watch: WatchShape): boolean {
  try {
    cleanWatch(tracker, watch);
    return true;
  } catch {
    return false;
  }
}
