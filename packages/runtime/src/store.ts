import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { AssistantMessage, ToolResultMessage, UserMessage } from "@earendil-works/pi-ai";
import type { ActionEnd, ToolCall } from "@pokebuddy/tools";
import type { EntryValues, EntryView, HistoryItem, MemoryView, TrackerShape, TurnState } from "./page.ts";

export type ChatMessage = UserMessage | AssistantMessage | ToolResultMessage;

export interface StoredMessage {
  id: string;
  message: ChatMessage;
}

export interface Conversation {
  id: string;
  title: string;
  turn: TurnState;
  error: string;
}

export interface StoredTracker extends TrackerShape {
  id: string;
  readable: boolean;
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
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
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
      CREATE INDEX IF NOT EXISTS actions_by_conversation ON actions (conversation_id, started_at);
    `);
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

  createConversation(title: string): string {
    const id = randomUUID();
    const now = Date.now();
    this.db
      .prepare("INSERT INTO conversations (id, device_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, this.deviceId, title, now, now);
    return id;
  }

  conversation(id: string): Conversation | undefined {
    return this.db.prepare("SELECT id, title, turn, error FROM conversations WHERE id = ?").get(id) as Conversation | undefined;
  }

  interrupted(): string[] {
    return this.db.prepare("SELECT id FROM conversations WHERE turn = 'interrupted'").all().map((row) => row.id as string);
  }

  setTurn(id: string, turn: TurnState, error = ""): void {
    this.db.prepare("UPDATE conversations SET turn = ?, error = ? WHERE id = ?").run(turn, error, id);
  }

  deleteConversation(id: string): void {
    this.db.prepare("DELETE FROM conversations WHERE id = ?").run(id);
  }

  /** Newest first. An empty text finds every conversation. */
  history(text: string): HistoryItem[] {
    const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
    return this.db
      .prepare(
        `SELECT id, title, updated_at AS updatedAt, turn FROM conversations c
         WHERE title LIKE ? ESCAPE '\\' OR EXISTS (
           SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.text LIKE ? ESCAPE '\\'
         ) ORDER BY updated_at DESC LIMIT 200`,
      )
      .all(pattern, pattern) as unknown as HistoryItem[];
  }

  addMessage(conversationId: string, message: ChatMessage): void {
    const now = Date.now();
    // Tool results are not what the owner looks for.
    const text = message.role === "toolResult" ? "" : textOf(message);
    this.db
      .prepare("INSERT INTO messages (id, device_id, conversation_id, json, text, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), this.deviceId, conversationId, JSON.stringify(message), text, now);
    this.db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
  }

  messages(conversationId: string): StoredMessage[] {
    return this.db
      .prepare("SELECT id, json FROM messages WHERE conversation_id = ? ORDER BY seq")
      .all(conversationId)
      .map((row) => ({ id: row.id as string, message: JSON.parse(row.json as string) as ChatMessage }));
  }

  /** Newest first. */
  memories(): MemoryView[] {
    return this.db
      .prepare("SELECT id, text, updated_at AS updatedAt FROM memories ORDER BY updated_at DESC, rowid DESC")
      .all() as unknown as MemoryView[];
  }

  memory(id: string): MemoryView | undefined {
    return this.memories().find((memory) => memory.id === id);
  }

  addMemory(text: string): string {
    const id = randomUUID();
    const now = Date.now();
    this.db.prepare("INSERT INTO memories VALUES (?, ?, ?, ?, ?)").run(id, this.deviceId, text, now, now);
    return id;
  }

  updateMemory(id: string, text: string): void {
    this.db.prepare("UPDATE memories SET text = ?, updated_at = ? WHERE id = ?").run(text, Date.now(), id);
  }

  deleteMemory(id: string): void {
    this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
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

  setReadable(id: string, on: boolean): void {
    this.db.prepare("UPDATE trackers SET readable = ?, updated_at = ? WHERE id = ?").run(on ? 1 : 0, Date.now(), id);
  }

  deleteTracker(id: string): void {
    this.db.prepare("DELETE FROM trackers WHERE id = ?").run(id);
  }

  /** Newest first, with both ends of the time included. */
  entries(trackerId: string, { from = -8.64e15, to = 8.64e15, limit }: { from?: number; to?: number; limit: number }): EntryView[] {
    return this.db
      .prepare("SELECT id, at, json FROM entries WHERE tracker_id = ? AND at BETWEEN ? AND ? ORDER BY at DESC, rowid DESC LIMIT ?")
      .all(trackerId, from, to, limit)
      .map((row) => ({ id: row.id as string, at: row.at as number, values: JSON.parse(row.json as string) as EntryValues }));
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
