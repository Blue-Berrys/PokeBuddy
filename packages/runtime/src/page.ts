import type { ToolMode } from "@pokebuddy/tools";

// What the page and the runtime say to each other. Types only: the page must not bundle the runtime.

/** Handled by Trackers. */
export type TrackerCommand =
  | { name: "trackers" }
  | { name: "tracker.open"; id: string }
  | { name: "tracker.readable"; id: string; on: boolean }
  | { name: "tracker.delete"; id: string }
  /** Asks the launcher for a widget of this tracker. */
  | { name: "tracker.pin"; id: string }
  /** A null id adds an entry. */
  | { name: "entry.save"; trackerId: string; id: string | null; at: number; values: EntryValues }
  | { name: "entry.delete"; id: string };

export type PageCommand =
  | TrackerCommand
  | { name: "load" }
  | { name: "new" }
  | { name: "open"; id: string }
  | { name: "send"; conversationId: string | null; text: string }
  | { name: "stop" }
  | { name: "continue"; id: string }
  | { name: "delete"; id: string }
  | { name: "search"; text: string }
  | { name: "settings.save"; baseUrl: string; model: string }
  | { name: "key.edit" }
  | { name: "tools" }
  | { name: "tool.mode"; tool: string; mode: ToolMode }
  | { name: "permissions.open" }
  | { name: "memories" }
  | { name: "memory.save"; id: string; text: string }
  | { name: "memory.delete"; id: string }
  | { name: "update.check" }
  | { name: "update.install" };

export type TurnState = "idle" | "running" | "interrupted" | "failed";

export type MessageView =
  | { id: string; kind: "owner" | "herder"; text: string }
  | { id: string; kind: "tool"; tool: string; state: string; text: string };

export interface ConversationView {
  id: string;
  title: string;
  turn: TurnState;
  /** Why the turn failed or is tried again, in the words of the model service. */
  error: string;
  /** How often in a row the request failed and was tried again; 0 when all is well. */
  retries: number;
  messages: MessageView[];
  /** The answer that is still arriving. */
  partial: string;
}

export interface SettingsView {
  baseUrl: string;
  model: string;
  hasKey: boolean;
}

export interface HistoryItem {
  id: string;
  title: string;
  updatedAt: number;
  turn: TurnState;
}

export interface ToolView {
  name: string;
  title: string;
  mode: ToolMode;
  /** False when the tool always asks. */
  canAllow: boolean;
  permission: "none" | "granted" | "missing";
}

export interface MemoryView {
  id: string;
  text: string;
  updatedAt: number;
}

export interface TrackerField {
  name: string;
  type: "number" | "text" | "check" | "date";
  /** Only for numbers. */
  unit?: string;
}

export interface TrackerShape {
  name: string;
  fields: TrackerField[];
  view: "line" | "list";
}

/** Field names with their values. A date is YYYY-MM-DD. */
export type EntryValues = Record<string, number | string | boolean>;

export interface EntryView {
  id: string;
  at: number;
  values: EntryValues;
}

export interface TrackerView extends TrackerShape {
  id: string;
  /** Whether the Herder may read the entries. */
  readable: boolean;
  latest: EntryView | null;
}

export interface UpdateView {
  /** The version of this app. */
  version: string;
  state: "idle" | "checking" | "latest" | "available" | "downloading" | "failed";
  /** The newer version, once one was found. */
  next: string;
  percent: number;
  error: string;
}

export type Problem = "busy" | "no-settings" | "bad-url" | "insecure-url" | "no-model" | "unexpected";

export type PageEvent =
  | { type: "settings"; settings: SettingsView }
  | { type: "conversation"; conversation: ConversationView | null }
  | { type: "delta"; conversationId: string; text: string }
  | { type: "history"; text: string; items: HistoryItem[] }
  | { type: "tools"; tools: ToolView[] }
  | { type: "memories"; items: MemoryView[] }
  | { type: "trackers"; items: TrackerView[] }
  /** Newest first; `more` when older ones are not sent. */
  | { type: "entries"; trackerId: string; entries: EntryView[]; more: boolean }
  | { type: "update"; update: UpdateView }
  | { type: "problem"; problem: Problem; detail: string };
