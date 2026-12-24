import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type {
  ConversationView,
  DevicesView,
  EntryView,
  MemoryView,
  PageCommand,
  PageEvent,
  Problem,
  ScheduleView,
  ServiceView,
  SettingsView,
  ToolView,
  TrackerView,
  UpdateView,
} from "@pokebuddy/runtime/page";

interface RuntimePlugin {
  send(options: { command: PageCommand }): Promise<void>;
  addListener(event: "event", listener: (event: PageEvent) => void): Promise<PluginListenerHandle>;
  /** The room the system bars take, in CSS pixels. */
  addListener(event: "insets", listener: (sizes: Record<"top" | "right" | "bottom" | "left", number>) => void): Promise<PluginListenerHandle>;
  /** A link to pair was opened. */
  addListener(event: "pair", listener: (pair: { link: string }) => void): Promise<PluginListenerHandle>;
  /** A widget was tapped. */
  addListener(event: "tracker", listener: (tracker: { id: string }) => void): Promise<PluginListenerHandle>;
}

/** An iPhone has no widgets of ours, gives no app the messages, and installs no app from a file. */
export const isIos = Capacitor.getPlatform() === "ios";

const plugin = registerPlugin<RuntimePlugin>("Runtime");

export const send = (command: PageCommand): void => void plugin.send({ command });

export interface State {
  /** Missing until the runtime has answered. */
  settings?: SettingsView;
  /** The service that is being set up. */
  service?: ServiceView;
  conversation: ConversationView | null;
  tools: ToolView[];
  memories: { items: MemoryView[]; canUndo: boolean; reviews: boolean };
  trackers: TrackerView[];
  /** Of the tracker that was opened last. */
  entries?: { trackerId: string; entries: EntryView[]; more: boolean };
  /** Missing until the runtime has sent them. */
  watches?: Omit<Extract<PageEvent, { type: "watches" }>, "type">;
  schedules: ScheduleView[];
  devices?: DevicesView;
  /** A link to pair that was opened and is not in the field yet. */
  pairLink: string;
  update?: UpdateView;
  problem: string;
}

let state: State = { conversation: null, tools: [], memories: { items: [], canUndo: false, reviews: true }, trackers: [], schedules: [], pairLink: "", problem: "" };
const listeners = new Set<() => void>();

export const getState = (): State => state;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(change: Partial<State>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

export const clearProblem = (): void => update({ problem: "" });
export const clearPairLink = (): void => update({ pairLink: "" });

const PROBLEMS: Record<Problem, string> = {
  busy: "主管还在回答，请先等它完成或点停止。",
  "no-settings": "请先添加模型服务，并选一个模型。",
  "bad-url": "服务地址不对，应类似 https://api.example.com/v1",
  "insecure-url": "公网地址必须用 https，否则密钥会泄露。",
  "no-model": "请填写模型名。",
  "bad-link": "这不是添加设备的链接。它以 agentherd:// 开头，要整段粘贴。",
  unexpected: "出错了：",
};

function receive(event: PageEvent): void {
  switch (event.type) {
    case "settings":
      return update({ settings: event.settings, problem: "" });
    case "service":
      return update({ service: event.service, problem: "" });
    case "conversation":
      return update({ conversation: event.conversation });
    case "delta": {
      const { conversation } = state;
      if (conversation?.id !== event.conversationId) return;
      return update({ conversation: { ...conversation, partial: conversation.partial + event.text } });
    }
    case "tools":
      return update({ tools: event.tools });
    case "memories":
      return update({ memories: event });
    case "trackers":
      return update({ trackers: event.items, problem: "" });
    case "entries":
      return update({ entries: event });
    case "watches":
      return update({ watches: event });
    case "schedules":
      return update({ schedules: event.items });
    case "devices":
      return update({ devices: event.devices });
    case "update":
      return update({ update: event.update });
    case "problem":
      return update({ problem: PROBLEMS[event.problem] + event.detail });
  }
}

export async function connect(): Promise<void> {
  await plugin.addListener("insets", (sizes) => {
    for (const [side, size] of Object.entries(sizes)) document.documentElement.style.setProperty(`--${side}`, `${size}px`);
  });
  await plugin.addListener("event", receive);
  await plugin.addListener("pair", ({ link }) => {
    update({ pairLink: link });
    location.hash = "devices";
  });
  await plugin.addListener("tracker", ({ id }) => {
    location.hash = `tracker/${id}`;
  });
  send({ name: "load" });
}
