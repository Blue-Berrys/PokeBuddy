// What the page and the runtime say to each other. Types only: the page must not bundle the runtime.

export type PageCommand =
  | { name: "load" }
  | { name: "new" }
  | { name: "open"; id: string }
  | { name: "send"; conversationId: string | null; text: string }
  | { name: "stop" }
  | { name: "continue"; id: string }
  | { name: "delete"; id: string }
  | { name: "search"; text: string }
  | { name: "settings.save"; baseUrl: string; model: string }
  | { name: "key.edit" };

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

export type Problem = "busy" | "no-settings" | "bad-url" | "insecure-url" | "no-model" | "unexpected";

export type PageEvent =
  | { type: "settings"; settings: SettingsView }
  | { type: "conversation"; conversation: ConversationView | null }
  | { type: "delta"; conversationId: string; text: string }
  | { type: "history"; text: string; items: HistoryItem[] }
  | { type: "problem"; problem: Problem; detail: string };
