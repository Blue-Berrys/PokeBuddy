import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { AssistantMessage, ToolResultMessage, UserMessage } from "@earendil-works/pi-ai";
import type { ActionEnd, ToolCall } from "@pokebuddy/tools";
import type { EntryValues, EntryView, MemoryKind, MemoryView, MessageSource, ScheduleShape, TrackerShape, TurnState, WatchShape } from "./page.ts";
import { contentOf, picturesOf } from "./pictures.ts";

/** More would make the page and every turn slow. */
const MAX_MESSAGES = 500;
/** How many changes of the memory can be taken back. */
const MAX_UNDO = 20;

export type MemoryChange =
  | { action: "add"; kind: MemoryKind; text: string; evidence: string }
  | { action: "replace"; id: string; text: string; evidence: string }
  | { action: "remove"; id: string };

/** `report` is the title of the schedule that asked, instead of the owner. */
export type ChatMessage = (UserMessage & { report?: string }) | AssistantMessage | ToolResultMessage;

export interface QueuedMessage {
  id: string;
  text: string;
  /** Their ids. Missing in what an older version saved. */
  pictures?: string[];
}

export interface StoredMessage {
  id: string;
  message: ChatMessage;
}

export interface Conversation {
  id: string;
  turn: TurnState;
  error: string;
}

export interface StoredTracker extends TrackerShape {
  id: string;
  readable: boolean;
}

export interface StoredWatch extends WatchShape {
  id: string;
  trackerId: string;
  on: boolean;
  /** Older messages are not for it. */
  since: number;
}

export interface StoredSchedule extends ScheduleShape {
  id: string;
  on: boolean;
  /** When it is due, in ms; null when it is over. */
  next: number | null;
  /** When the owner wants to be reminded once more; null when not. */
  snoozed: number | null;
}

/** A message that made an entry, without its words. */
export interface Capture {
  trackerId: string;
  entryId: string;
  source: MessageSource;
  from: string;
  hash: string;
  /** The numbers read from it as JSON, or "". */
  numbers: string;
  at: number;
}

export interface ActionRow {
  id: string;
  tool: string;
  state: "started" | ActionEnd;
  text: string | null;
}

/** The words of a message, without tool calls and thinking. */
export function textOf(message: ChatMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

export class Store {
  readonly db: DatabaseSync;
  readonly deviceId: string;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL, title TEXT NOT NULL,
        turn TEXT NOT NULL DEFAULT 'idle', error TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, device_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        json TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, seq);
      CREATE TABLE IF NOT EXISTS actions (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        tool_call_id TEXT NOT NULL, tool TEXT NOT NULL, input TEXT NOT NULL, state TEXT NOT NULL,
        text TEXT, started_at INTEGER NOT NULL, ended_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL, text TEXT NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        kind TEXT NOT NULL DEFAULT 'owner', evidence TEXT NOT NULL DEFAULT ''
      );
      -- before: the row as JSON, or NULL when the change added it.
      CREATE TABLE IF NOT EXISTS memory_revisions (
        seq INTEGER PRIMARY KEY, batch TEXT NOT NULL, memory_id TEXT NOT NULL, before TEXT, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS trackers (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL, shape TEXT NOT NULL,
        readable INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL,
        tracker_id TEXT NOT NULL REFERENCES trackers(id) ON DELETE CASCADE,
        at INTEGER NOT NULL, json TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS entries_by_tracker ON entries (tracker_id, at);
      CREATE TABLE IF NOT EXISTS watches (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL,
        tracker_id TEXT NOT NULL REFERENCES trackers(id) ON DELETE CASCADE,
        shape TEXT NOT NULL, is_on INTEGER NOT NULL DEFAULT 1, since INTEGER NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      -- It stays when its entry is deleted, so that the same message does not bring the entry back.
      CREATE TABLE IF NOT EXISTS captures (
        seq INTEGER PRIMARY KEY, tracker_id TEXT NOT NULL REFERENCES trackers(id) ON DELETE CASCADE,
        entry_id TEXT NOT NULL, source TEXT NOT NULL, sender TEXT NOT NULL,
        hash TEXT NOT NULL, numbers TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS captures_by_tracker ON captures (tracker_id, at);
      CREATE INDEX IF NOT EXISTS captures_by_entry ON captures (entry_id);
      CREATE INDEX IF NOT EXISTS actions_by_conversation ON actions (conversation_id, started_at);
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY, device_id TEXT NOT NULL, shape TEXT NOT NULL,
        is_on INTEGER NOT NULL DEFAULT 1, next_at INTEGER, snoozed_at INTEGER,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
    `);
    // Test builds up to 2026-12-23 kept only the text.
    if (!this.db.prepare("PRAGMA table_info(memories)").all().some((column) => column.name === "kind")) {
      this.db.exec(`
        ALTER TABLE memories ADD COLUMN kind TEXT NOT NULL DEFAULT 'owner';
        ALTER TABLE memories ADD COLUMN evidence TEXT NOT NULL DEFAULT '';
      `);
    }
    this.db.prepare("INSERT OR IGNORE INTO meta VALUES ('deviceId', ?)").run(randomUUID());
    this.deviceId = this.meta("deviceId") as string;
    // Whoever ran these is gone, and nobody saw how they ended.
    this.db.exec(`
      UPDATE actions SET state = 'unsure' WHERE state = 'started';
      UPDATE conversations SET turn = 'interrupted' WHERE turn = 'running';
    `);
  }

  meta(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
    return row?.value as string | undefined;
  }

  setMeta(key: string, value: string): void {
    this.db.prepare("INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, value);
  }

  createConversation(): string {
    const id = randomUUID();
    const now = Date.now();
    this.db
      .prepare("INSERT INTO conversations (id, device_id, title, created_at, updated_at) VALUES (?, ?, '', ?, ?)")
      .run(id, this.deviceId, now, now);
    return id;
  }

  conversation(id: string): Conversation | undefined {
    return this.db.prepare("SELECT id, turn, error FROM conversations WHERE id = ?").get(id) as Conversation | undefined;
  }

  interrupted(): string[] {
    return this.db.prepare("SELECT id FROM conversations WHERE turn = 'interrupted'").all().map((row) => row.id as string);
  }

  setTurn(id: string, turn: TurnState, error = ""): void {
    this.db.prepare("UPDATE conversations SET turn = ?, error = ? WHERE id = ?").run(turn, error, id);
  }

  /** The one the owner talks in. Early test builds could make more. */
  newestConversation(): string | null {
    const row = this.db.prepare("SELECT id FROM conversations ORDER BY updated_at DESC, rowid DESC LIMIT 1").get();
    return (row?.id as string | undefined) ?? null;
  }

  deleteConversations(): void {
    // Message numbers start again, so the place a review reached means nothing any more.
    this.db.exec("DELETE FROM conversations; DELETE FROM meta WHERE key IN ('memory.reviewed', 'queued')");
  }

  /** What the owner wrote while a turn was running, oldest first. */
  queued(): QueuedMessage[] {
    return JSON.parse(this.meta("queued") || "[]") as QueuedMessage[];
  }

  setQueued(messages: QueuedMessage[]): void {
    this.setMeta("queued", JSON.stringify(messages));
  }

  /** Moves what waits into the conversation. False when nothing waits. */
  sendQueued(conversationId: string): boolean {
    const messages = this.queued();
    if (messages.length === 0) return false;
    this.transaction(() => {
      for (const { text, pictures = [] } of messages) this.addMessage(conversationId, { role: "user", content: contentOf(text, pictures), timestamp: Date.now() });
      this.setQueued([]);
    });
    return true;
  }

  /** The model learns with the next turn that the owner took a result back. */
  undoResult(conversationId: string, shows: { kind: string; id: string }): void {
    for (const { id, message } of this.messages(conversationId)) {
      if (message.role !== "toolResult") continue;
      const details = message.details as { shows?: { kind: string; id: string } } | undefined;
      if (details?.shows?.kind !== shows.kind || details.shows.id !== shows.id) continue;
      const undone: ToolResultMessage = {
        ...message,
        content: [{ type: "text", text: `undone: ${textOf(message).replace(/^done: /, "")}. Afterwards the owner took it back` }],
        details: { state: "undone" },
      };
      this.db.prepare("UPDATE messages SET json = ? WHERE id = ?").run(JSON.stringify(undone), id);
    }
  }

  /** The ids of all pictures in the conversations, and of those that wait to be sent. */
  pictures(): Set<string> {
    const rows = this.db.prepare(`SELECT json FROM messages WHERE json LIKE '%"type":"image"%'`).all();
    const sent = rows.flatMap((row) => picturesOf(JSON.parse(row.json as string) as ChatMessage));
    return new Set([...sent, ...this.queued().flatMap(({ pictures = [] }) => pictures)]);
  }

  addMessage(conversationId: string, message: ChatMessage): void {
    const now = Date.now();
    // Tool results are not what the owner looks for, and the task of a report is not their words.
    const text = message.role === "toolResult" || (message.role === "user" && message.report !== undefined) ? "" : textOf(message);
    this.db
      .prepare("INSERT INTO messages (id, device_id, conversation_id, json, text, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), this.deviceId, conversationId, JSON.stringify(message), text, now);
    this.db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
  }

  /** The newest ones, oldest first. */
  messages(conversationId: string): StoredMessage[] {
    return this.db
      .prepare(`SELECT id, json FROM (
           SELECT seq, id, json FROM messages WHERE conversation_id = ? ORDER BY seq DESC LIMIT ${MAX_MESSAGES}
         ) ORDER BY seq`)
      .all(conversationId)
      .map((row) => ({ id: row.id as string, message: JSON.parse(row.json as string) as ChatMessage }));
  }

  /** Newest first. */
  memories(): MemoryView[] {
    return this.db
      .prepare("SELECT id, kind, text, evidence, updated_at AS updatedAt FROM memories ORDER BY updated_at DESC, rowid DESC")
      .all() as unknown as MemoryView[];
  }

  memory(id: string): MemoryView | undefined {
    return this.memories().find((memory) => memory.id === id);
  }

  /** All or nothing, and taken back together. Returns the id of each memory. */
  changeMemories(changes: readonly MemoryChange[]): string[] {
    const batch = randomUUID();
    const now = Date.now();
    return this.transaction(() => {
      const ids = changes.map((change) => {
        const id = change.action === "add" ? randomUUID() : change.id;
        const before = this.db.prepare("SELECT * FROM memories WHERE id = ?").get(id);
        if (change.action !== "add" && before === undefined) throw new Error(`There is no memory ${id}`);
        this.db
          .prepare("INSERT INTO memory_revisions (batch, memory_id, before, at) VALUES (?, ?, ?, ?)")
          .run(batch, id, before === undefined ? null : JSON.stringify(before), now);
        if (change.action === "add") {
          this.db
            .prepare("INSERT INTO memories (id, device_id, kind, text, evidence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .run(id, this.deviceId, change.kind, change.text, change.evidence, now, now);
        } else if (change.action === "replace") {
          this.db.prepare("UPDATE memories SET text = ?, evidence = ?, updated_at = ? WHERE id = ?").run(change.text, change.evidence, now, id);
        } else {
          this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
        }
        return id;
      });
      this.db.exec(`DELETE FROM memory_revisions WHERE batch NOT IN (
        SELECT batch FROM memory_revisions GROUP BY batch ORDER BY MAX(seq) DESC LIMIT ${MAX_UNDO}
      )`);
      return ids;
    });
  }

  /** For good: the owner asked for it, so no earlier state stays either. */
  forgetMemory(id: string): void {
    this.transaction(() => {
      this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM memory_revisions WHERE memory_id = ?").run(id);
    });
  }

  canUndoMemory(): boolean {
    return this.db.prepare("SELECT 1 FROM memory_revisions LIMIT 1").get() !== undefined;
  }

  undoMemory(): void {
    this.transaction(() => {
      const rows = this.db
        .prepare(
          `SELECT memory_id, before FROM memory_revisions
           WHERE batch = (SELECT batch FROM memory_revisions ORDER BY seq DESC LIMIT 1) ORDER BY seq DESC`,
        )
        .all();
      this.db.exec("DELETE FROM memory_revisions WHERE batch = (SELECT batch FROM memory_revisions ORDER BY seq DESC LIMIT 1)");
      for (const { memory_id, before } of rows) {
        this.db.prepare("DELETE FROM memories WHERE id = ?").run(memory_id as string);
        if (before === null) continue;
        const row = JSON.parse(before as string) as Record<string, string | number>;
        this.db
          .prepare(
            `INSERT INTO memories (id, device_id, kind, text, evidence, created_at, updated_at)
             VALUES (:id, :device_id, :kind, :text, :evidence, :created_at, :updated_at)`,
          )
          .run(row);
      }
    });
  }

  transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /** What the owner and the Herder said after a message, oldest first. */
  wordsAfter(conversationId: string, seq: number): { seq: number; role: "owner" | "herder"; text: string }[] {
    return this.db
      .prepare(
        `SELECT seq, text, json_extract(json, '$.role') AS role FROM messages
         WHERE conversation_id = ? AND seq > ? AND text <> '' ORDER BY seq`,
      )
      .all(conversationId, seq)
      .map((row) => ({ seq: row.seq as number, role: row.role === "user" ? "owner" : "herder", text: row.text as string }));
  }

  /** Oldest first, so that they keep their place on the page. */
  trackers(): StoredTracker[] {
    return this.db
      .prepare("SELECT id, shape, readable FROM trackers ORDER BY created_at, rowid")
      .all()
      .map((row) => ({ ...(JSON.parse(row.shape as string) as TrackerShape), id: row.id as string, readable: row.readable === 1 }));
  }

  addTracker(shape: TrackerShape): string {
    const id = randomUUID();
    const now = Date.now();
    this.db
      .prepare("INSERT INTO trackers (id, device_id, shape, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, this.deviceId, JSON.stringify(shape), now, now);
    return id;
  }

  updateTracker(id: string, shape: TrackerShape): void {
    this.db.prepare("UPDATE trackers SET shape = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(shape), Date.now(), id);
  }

  setReadable(id: string, on: boolean): void {
    this.db.prepare("UPDATE trackers SET readable = ?, updated_at = ? WHERE id = ?").run(on ? 1 : 0, Date.now(), id);
  }

  deleteTracker(id: string): void {
    this.db.prepare("DELETE FROM trackers WHERE id = ?").run(id);
  }

  /** Newest first, with both ends of the time included. */
  entries(trackerId: string, { from = -8.64e15, to = 8.64e15, limit }: { from?: number; to?: number; limit: number }): EntryView[] {
    return this.db
      .prepare(
        `SELECT id, at, json, (
           SELECT json_object('source', source, 'from', sender) FROM captures WHERE entry_id = entries.id ORDER BY seq LIMIT 1
         ) AS origin
         FROM entries WHERE tracker_id = ? AND at BETWEEN ? AND ? ORDER BY at DESC, rowid DESC LIMIT ?`,
      )
      .all(trackerId, from, to, limit)
      .map((row) => ({
        id: row.id as string,
        at: row.at as number,
        values: JSON.parse(row.json as string) as EntryValues,
        ...(row.origin === null ? {} : { origin: JSON.parse(row.origin as string) as NonNullable<EntryView["origin"]> }),
      }));
  }

  /** The same id again replaces the entry. */
  addEntry(trackerId: string, at: number, values: EntryValues, id: string = randomUUID()): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO entries (id, device_id, tracker_id, at, json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET at = excluded.at, json = excluded.json, updated_at = excluded.updated_at`,
      )
      .run(id, this.deviceId, trackerId, at, JSON.stringify(values), now, now);
  }

  updateEntry(id: string, at: number, values: EntryValues): void {
    this.db.prepare("UPDATE entries SET at = ?, json = ?, updated_at = ? WHERE id = ?").run(at, JSON.stringify(values), Date.now(), id);
  }

  deleteEntry(id: string): void {
    this.db.prepare("DELETE FROM entries WHERE id = ?").run(id);
  }

  /** Oldest first. */
  watches(): StoredWatch[] {
    return this.db
      .prepare("SELECT id, tracker_id, shape, is_on, since FROM watches ORDER BY created_at, rowid")
      .all()
      .map((row) => ({
        ...(JSON.parse(row.shape as string) as WatchShape),
        id: row.id as string,
        trackerId: row.tracker_id as string,
        on: row.is_on === 1,
        since: row.since as number,
      }));
  }

  /** With an id it replaces that watch. Returns the id. */
  saveWatch(trackerId: string, shape: WatchShape, since: number, id: string = randomUUID()): string {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO watches (id, device_id, tracker_id, shape, since, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET tracker_id = excluded.tracker_id, shape = excluded.shape, is_on = 1,
           since = excluded.since, updated_at = excluded.updated_at`,
      )
      .run(id, this.deviceId, trackerId, JSON.stringify(shape), since, now, now);
    return id;
  }

  /** Turned on again, it starts with what arrives from now on. */
  setWatch(id: string, on: boolean, now: number): void {
    this.db.prepare("UPDATE watches SET since = CASE WHEN is_on = 0 AND ? = 1 THEN ? ELSE since END, is_on = ?, updated_at = ? WHERE id = ?").run(on ? 1 : 0, now, on ? 1 : 0, now, id);
  }

  restartWatches(source: MessageSource, now: number): void {
    this.db.prepare("UPDATE watches SET since = ? WHERE json_extract(shape, '$.source') = ?").run(now, source);
  }

  deleteWatch(id: string): void {
    this.db.prepare("DELETE FROM watches WHERE id = ?").run(id);
  }

  addCapture({ trackerId, entryId, source, from, hash, numbers, at }: Capture): void {
    this.db
      .prepare("INSERT INTO captures (tracker_id, entry_id, source, sender, hash, numbers, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(trackerId, entryId, source, from, hash, numbers, at);
  }

  hasCapture(trackerId: string, hash: string, at: number, within: number): boolean {
    return (
      this.db
        .prepare("SELECT 1 FROM captures WHERE tracker_id = ? AND hash = ? AND at BETWEEN ? AND ? LIMIT 1")
        .get(trackerId, hash, at - within, at + within) !== undefined
    );
  }

  /** The entry another sender made for the same event, unless this sender told about it already. */
  twinEntry(trackerId: string, { source, from, numbers, at }: Pick<Capture, "source" | "from" | "numbers" | "at">, within: number): string | undefined {
    const row = this.db
      .prepare(
        `SELECT entry_id FROM captures AS other WHERE tracker_id = ? AND numbers = ? AND at BETWEEN ? AND ? AND NOT EXISTS (
           SELECT 1 FROM captures WHERE entry_id = other.entry_id AND source = ? AND sender = ?
         ) ORDER BY abs(at - ?) LIMIT 1`,
      )
      .get(trackerId, numbers, at - within, at + within, source, from, at);
    return row?.entry_id as string | undefined;
  }

  /** Oldest first. */
  schedules(): StoredSchedule[] {
    return this.db
      .prepare("SELECT id, shape, is_on, next_at, snoozed_at FROM schedules ORDER BY created_at, rowid")
      .all()
      .map((row) => ({
        ...(JSON.parse(row.shape as string) as ScheduleShape),
        id: row.id as string,
        on: row.is_on === 1,
        next: row.next_at as number | null,
        snoozed: row.snoozed_at as number | null,
      }));
  }

  addSchedule(shape: ScheduleShape, next: number): string {
    const id = randomUUID();
    const now = Date.now();
    // Those that are over stay for a week, because their notification may still offer to remind later.
    this.db.prepare("DELETE FROM schedules WHERE next_at IS NULL AND snoozed_at IS NULL AND updated_at < ?").run(now - 7 * 86_400_000);
    this.db
      .prepare("INSERT INTO schedules (id, device_id, shape, next_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, this.deviceId, JSON.stringify(shape), next, now, now);
    return id;
  }

  setSchedule(id: string, { on, next, snoozed }: Pick<StoredSchedule, "on" | "next" | "snoozed">): void {
    this.db
      .prepare("UPDATE schedules SET is_on = ?, next_at = ?, snoozed_at = ?, updated_at = ? WHERE id = ?")
      .run(on ? 1 : 0, next, snoozed, Date.now(), id);
  }

  deleteSchedule(id: string): void {
    this.db.prepare("DELETE FROM schedules WHERE id = ?").run(id);
  }

  startAction(call: ToolCall, conversationId: string, toolCallId: string): void {
    this.db
      .prepare(
        `INSERT INTO actions (id, device_id, conversation_id, tool_call_id, tool, input, state, started_at)
         VALUES (?, ?, ?, ?, ?, ?, 'started', ?)`,
      )
      .run(call.id, this.deviceId, conversationId, toolCallId, call.tool, JSON.stringify(call.input), Date.now());
  }

  endAction(id: string, state: ActionEnd, text: string): void {
    this.db.prepare("UPDATE actions SET state = ?, text = ?, ended_at = ? WHERE id = ?").run(state, text, Date.now(), id);
  }

  /** The newest action of a tool call. Some services use the same call id again in a later answer. */
  action(conversationId: string, toolCallId: string, since: number): ActionRow | undefined {
    return this.db
      .prepare(
        `SELECT id, tool, state, text FROM actions
         WHERE conversation_id = ? AND tool_call_id = ? AND started_at >= ? ORDER BY started_at DESC LIMIT 1`,
      )
      .get(conversationId, toolCallId, since) as ActionRow | undefined;
  }
}
