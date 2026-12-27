import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type {
  ConversationView,
  DevicesView,
  EntryView,
  MemoryView,
  PageCommand,
  PageEvent,
  PictureView,
  Problem,
  ScheduleView,
  ServiceView,
  SettingsView,
  TasksView,
  ToolView,
  TrackerView,
  UpdateView,
} from "@pokebuddy/runtime/page";

interface Shared {
  text: string;
  pictures: PictureView[];
  problem: "" | "many" | "unreadable";
}

export interface BackgroundView {
  /** "restricted" when the owner or the system forbade running in the background. */
  battery: "free" | "limited" | "restricted";
  maker: "vivo" | "other";
}
export type BackgroundPage = "battery" | "autostart" | "power" | "details";

interface RuntimePlugin {
  send(options: { command: PageCommand }): Promise<void>;
  /** Opens the system's picker. The pictures come as "shared". */
  pick(): Promise<void>;
  /** Reads copied pictures, after the owner pasted. They come as "shared". Android only. */
  paste(): Promise<void>;
  background(): Promise<BackgroundView>;
  /** Opens a page of the system settings, and answers when the owner is back. */
  openBackground(options: { page: BackgroundPage }): Promise<BackgroundView>;
  addListener(event: "event", listener: (event: PageEvent) => void): Promise<PluginListenerHandle>;
  /** The room the system bars take, in CSS pixels. */
  addListener(event: "insets", listener: (sizes: Record<"top" | "right" | "bottom" | "left", number>) => void): Promise<PluginListenerHandle>;
  /** A link to pair was opened. */
  addListener(event: "pair", listener: (pair: { link: string }) => void): Promise<PluginListenerHandle>;
  /** The owner picked or pasted pictures, or shared something from another app. */
  addListener(event: "shared", listener: (shared: Shared) => void): Promise<PluginListenerHandle>;
  /** A widget was tapped. */
  addListener(event: "tracker", listener: (tracker: { id: string }) => void): Promise<PluginListenerHandle>;
}

/** An iPhone has no widgets of ours, gives no app the messages, and installs no app from a file. */
export const isIos = Capacitor.getPlatform() === "ios";

const plugin = registerPlugin<RuntimePlugin>("Runtime");

export const send = (command: PageCommand): void => void plugin.send({ command });

export const pickPictures = (): void => void plugin.pick();
export const pastePictures = (): void => void plugin.paste();

export const loadBackground = (): Promise<BackgroundView> => plugin.background();
export const openBackground = (page: BackgroundPage): Promise<BackgroundView> => plugin.openBackground({ page });

/** An address the page can load. */
export const pictureUrl = ({ path }: PictureView): string => Capacitor.convertFileSrc(path);

/** For one message. The runtime has the same number. */
export const MAX_PICTURES = 4;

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
  /** Missing until the runtime has sent them. */
  tasks?: TasksView;
  /** A link to pair that was opened and is not in the field yet. */
  pairLink: string;
  /** Not sent yet. */
  pictures: PictureView[];
  /** Shared words that are not in the field yet. */
  sharedText: string;
  update?: UpdateView;
  problem: string;
}

let state: State = { conversation: null, tools: [], memories: { items: [], canUndo: false, reviews: true }, trackers: [], schedules: [], pairLink: "", pictures: [], sharedText: "", problem: "" };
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
export const setPictures = (pictures: PictureView[]): void => update({ pictures });
export const clearSharedText = (): void => update({ sharedText: "" });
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
    case "tasks":
      return update({ tasks: event.tasks });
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
  await plugin.addListener("shared", ({ text, pictures, problem }) => {
    const all = [...state.pictures, ...pictures];
    const words = problem === "unreadable" ? "有图片读不出来，没有加进来。" : problem === "many" || all.length > MAX_PICTURES ? `一次最多 ${MAX_PICTURES} 张图片，多的没有加进来。` : "";
    location.hash = "";
    update({ pictures: all.slice(0, MAX_PICTURES), sharedText: [state.sharedText, text].filter(Boolean).join("\n") });
    // Leaving a page clears the problem of that page, so this one comes after it.
    if (words !== "") setTimeout(() => update({ problem: words }), 100);
  });
  await plugin.addListener("tracker", ({ id }) => {
    location.hash = `tracker/${id}`;
  });
  send({ name: "load" });
}
