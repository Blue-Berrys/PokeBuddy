import type { Shown, ToolMode } from "@pokebuddy/tools";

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

/** Where a message comes from. */
export type MessageSource = "sms" | "notification";

/** Handled by Watches. */
export type WatchCommand =
  | { name: "watches" }
  /** Kotlin asks the owner before it turns one on. */
  | { name: "source.set"; source: MessageSource; on: boolean }
  | { name: "watch.on"; id: string; on: boolean }
  | { name: "watch.delete"; id: string };

/** Handled by Schedules. */
export type ScheduleCommand =
  | { name: "schedules" }
  | { name: "schedule.on"; id: string; on: boolean }
  | { name: "schedule.delete"; id: string };

/** Handled by PhoneDevices. */
export type DeviceCommand =
  | { name: "devices" }
  /** The tasks on the owner's computers. */
  | { name: "tasks" }
  /** More words of the owner for a task. */
  | { name: "task.prompt"; computer: string; task: string; words: string }
  /** `turn`: the one the owner saw. The computer refuses when the task went on since. */
  | { name: "task.stop" | "task.end"; computer: string; task: string; turn: number }
  /** The owner's answer to one approval. `shown`: the text they saw; the computer refuses when it changed since. */
  | { name: "task.approve"; computer: string; task: string; item: string; shown: string; action: "allow" | "deny" }
  /** Opens the native card for one the owner has to sign. */
  | { name: "approval.open"; computer: string; item: string }
  /** Takes back work that has not started. */
  | { name: "command.cancel"; id: string }
  /** Sends work again that was refused or got no answer. It never runs twice. */
  | { name: "command.again"; id: string }
  /** With the link a paired computer made. */
  | { name: "device.join"; link: string }
  /** Ends a pairing, or puts a failed one away. */
  | { name: "device.cancel" }
  | { name: "device.leave" };

export type PageCommand =
  | TrackerCommand
  | WatchCommand
  | ScheduleCommand
  | DeviceCommand
  | { name: "load" }
  /** With the ids of pictures that were picked or shared. While a turn runs, it waits for its end. */
  | { name: "send"; text: string; pictures?: string[] }
  /** Takes back a message that still waits. */
  | { name: "unsend"; id: string }
  | { name: "stop" }
  /** Shows the calendar event or the clock. */
  | { name: "result.open"; kind: string; id: string }
  /** Removes the calendar event again. */
  | { name: "event.undo"; id: string }
  | { name: "continue" }
  /** Deletes every message. */
  | { name: "clear" }
  /** Talk with this model from now on. It is added when it is new, and its service too. */
  | ({ name: "model.use"; model: string } & ServiceAddress)
  /** Offer it in the chat. The first one is used at once. */
  | ({ name: "model.add"; model: string } & ServiceAddress)
  | ({ name: "model.remove"; model: string } & ServiceAddress)
  /** With its key, unless another service at the same address needs it. */
  | ({ name: "service.remove" } & ServiceAddress)
  /** Asks a saved service in its other API from now on. */
  | ({ name: "service.switch" } & ServiceAddress)
  /** These three answer with a "service" event; the service need not be saved. */
  | ({ name: "service.open" } & ServiceAddress)
  | ({ name: "key.edit" } & ServiceAddress)
  | ({ name: "models.list" } & ServiceAddress)
  | { name: "tools" }
  | { name: "tool.mode"; tool: string; mode: ToolMode }
  | { name: "permissions.open" }
  | { name: "memories" }
  | { name: "memory.save"; id: string; text: string }
  | { name: "memory.delete"; id: string }
  /** Takes back the newest change. */
  | { name: "memory.undo" }
  | { name: "memory.review"; on: boolean }
  | { name: "update.check" }
  | { name: "update.install" };

export type TurnState = "idle" | "running" | "interrupted" | "failed";

/** A picture of the owner, as a file in the app's private folder. */
export interface PictureView {
  id: string;
  path: string;
}

export type MessageView =
  /** `report`: the title of the schedule that asked, instead of the owner. */
  | { id: string; kind: "owner" | "herder"; text: string; pictures?: PictureView[]; report?: string }
  | { id: string; kind: "tool"; tool: string; state: string; text: string; shows?: Shown };

export interface ConversationView {
  id: string;
  turn: TurnState;
  /** Why the turn failed or is tried again, in the words of the model service. */
  error: string;
  /** How often in a row the request failed and was tried again; 0 when all is well. */
  retries: number;
  messages: MessageView[];
  /** What the owner wrote during the turn. */
  queued: { id: string; text: string; pictures?: PictureView[] }[];
  /** The answer that is still arriving. */
  partial: string;
}

/** How requests to a model service are written. */
export type ModelApi = "openai-completions" | "anthropic-messages";

export interface ServiceAddress {
  api: ModelApi;
  baseUrl: string;
}

export interface ServiceView {
  /** The address as the page sent it. */
  address: ServiceAddress;
  /** The same, as it is saved. */
  tidy: ServiceAddress;
  hasKey: boolean;
  state: "idle" | "listing" | "listed" | "failed";
  models: string[];
  error: string;
}

export interface SavedService extends ServiceAddress {
  /** The ones the owner wants to choose from in the chat. */
  models: string[];
  /** Its address in the other API, once the owner switched. */
  other?: string;
}

/** The model in use, and every service the owner saved. */
export interface SettingsView extends ServiceAddress {
  /** "" when there is none. */
  model: string;
  hasKey: boolean;
  services: (SavedService & { hasKey: boolean; switched: ServiceAddress })[];
}

export interface ToolView {
  name: string;
  title: string;
  mode: ToolMode;
  /** False when the tool always asks. */
  canAllow: boolean;
  permission: "none" | "granted" | "missing";
}

/** The names are AgentHerd's (ADR 0010). */
export type MemoryKind = "profile" | "owner" | "decision" | "person";

export interface MemoryView {
  id: string;
  kind: MemoryKind;
  text: string;
  /** What the owner said; "" for memories from before quotes were kept. */
  evidence: string;
  updatedAt: number;
}

export interface TrackerField {
  name: string;
  type: "number" | "text" | "check" | "date";
  /** Only for numbers. */
  unit?: string;
  /** Only for a number the app calculates from the others (ADR 0015). The owner does not fill it in. */
  formula?: string;
}

export type TrackerColor = "indigo" | "blue" | "teal" | "green" | "orange" | "pink";

export interface TrackerShape {
  name: string;
  fields: TrackerField[];
  /** The template the app draws it with (ADR 0016). */
  view: "line" | "goal" | "total" | "streak" | "list";
  /** Missing means the color of its view. */
  color?: TrackerColor;
  /** Only for "goal": the amount for one day. */
  goal?: number;
  /** Only for "goal": amounts recorded with one tap. */
  quick?: number[];
}

/** Field names with their values. A date is YYYY-MM-DD. */
export type EntryValues = Record<string, number | string | boolean>;

export interface EntryView {
  id: string;
  at: number;
  values: EntryValues;
  /** The message a watch read it from; missing when the owner or the Herder recorded it. */
  origin?: { source: MessageSource; from: string };
}

/** A rule that fills a tracker from messages (ADR 0017). */
export interface WatchShape {
  source: MessageSource;
  /** Part of the sender's number, or the package name of an app. */
  from?: string;
  /** Fixed words, * for anything, and {field} for a value. The first that fits counts. */
  patterns: string[];
  /** Values that are the same in every entry. */
  set?: EntryValues;
}

export interface WatchView extends WatchShape {
  id: string;
  trackerId: string;
  trackerName: string;
  on: boolean;
  /** True when the tracker changed so that the watch cannot fill it any more. */
  broken: boolean;
}

/** A reminder shows its title. A report gives its task to the model and tells the owner the answer. */
export interface ScheduleShape {
  kind: "reminder" | "report";
  title: string;
  /** Only for a report. */
  task?: string;
  /** YYYY-MM-DDTHH:mm in the phone's time zone. */
  first: string;
  repeat: "once" | "daily" | "weekdays" | "weekly" | "monthly";
}

export interface ScheduleView extends ScheduleShape {
  id: string;
  on: boolean;
  /** When it is due, in ms; null when it is over or paused. */
  next: number | null;
}

export interface SourceState {
  on: boolean;
  /** Whether the system lets the app read it. */
  allowed: boolean;
  /** When the last message arrived, in ms; 0 when none did. */
  last: number;
}

export interface TrackerView extends TrackerShape {
  id: string;
  /** Whether the Herder may read the entries. */
  readable: boolean;
  latest: EntryView | null;
  /** The newest ones, newest first, for the change and the small chart. */
  recent: EntryView[];
  /** For "goal", "total" and "streak": what each day adds up to, by YYYY-MM-DD. */
  days: Record<string, number>;
}

/** What a widget may know: only the newest entry (ADR 0008). */
export type WidgetView = Omit<TrackerView, "recent" | "days">;

/** A part of the view of AgentHerd's packages/devices. */
export interface DevicesView {
  /** "off": not paired. */
  state: "off" | "connecting" | "online" | "offline";
  /** A code; the page has the words. */
  problem?: string;
  /** Host name of the sync server. */
  server?: string;
  self: { name: string };
  /** `seen`: when it was last connected, in ms; 0 when never. */
  devices: { id: string; name: string; system: string; online: boolean; seen: number }[];
  pairing?: {
    step: "link" | "compare" | "joining" | "failed";
    digits?: string;
    /** The computer's name. */
    name?: string;
    problem?: string;
  };
}

/** The names are AgentHerd's. */
export type TaskStage = "queued" | "working" | "needs-owner" | "stuck" | "done" | "failed";

/** Something the computer asks the owner before it goes on. */
export interface TaskWait {
  id: string;
  title: string;
  text: string;
  reason?: string;
  /** When the computer stops waiting, in ms. */
  until: number;
  /** AgentHerd's hash of what is shown. */
  shown: string;
  /** Where it has to be allowed instead. The phone can still refuse it. */
  where?: "channel" | "computer";
  /** The phone can allow it with a signature, once the computer has its key. */
  sign?: true;
}

/** The approval the owner signs now, or the last one. */
export interface SigningView {
  computer: string;
  item: string;
  state: "opening" | "card" | "checking" | "ended";
  /** Only with "ended": a code of AgentHerd or of the phone. */
  why: string;
}

export interface TaskView {
  id: string;
  /** The id of the computer that runs it. */
  computer: string;
  title: string;
  project: string;
  agent: string;
  stage: TaskStage;
  /** With "failed": the owner refused a step and the agent stopped for it. */
  refused?: true;
  /** The latest one, as Markdown. */
  report: string;
  /** How many prompts it got. */
  turn: number;
  /** The owner's words that started it; only for one that came from a phone. */
  words?: string;
  /** Its last change, in ms. */
  at: number;
  /** Why it ended, or ""; missing while it is open. */
  ended?: string;
  waits: TaskWait[];
}

/** "expired": no answer within 24 hours. The computer starts it no more, but it may have done it before. */
export type CommandState = "waiting" | "done" | "refused" | "unsure" | "expired";

/** Something the owner asked of a computer. */
export interface CommandView {
  id: string;
  /** The first try. The chat names this one. */
  origin: string;
  computer: string;
  type: "start" | "prompt" | "stop" | "end" | "approve";
  /** Only for "approve": the approval it answers. */
  item?: string;
  /** Only for "start". */
  title: string;
  /** Only for "start" and "prompt". */
  words: string;
  state: CommandState;
  /** Why it was refused: a code of AgentHerd, or "". */
  why: string;
  /** Missing until a start has one. */
  task?: string;
  /** Whether the owner took it back. The computer may have been faster. */
  cancelled: boolean;
  at: number;
}

export interface TasksView {
  /** `allowed`: whether the owner lets this phone see the tasks there; null when it has not said. */
  computers: { id: string; name: string; online: boolean; allowed: boolean | null; signs?: boolean }[];
  tasks: TaskView[];
  signing?: SigningView;
  /** Newest first. */
  commands: CommandView[];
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

export type Problem = "busy" | "no-settings" | "bad-url" | "insecure-url" | "no-model" | "bad-link" | "unexpected";

export type PageEvent =
  | { type: "settings"; settings: SettingsView }
  | { type: "service"; service: ServiceView }
  | { type: "conversation"; conversation: ConversationView | null }
  | { type: "delta"; conversationId: string; text: string }
  | { type: "tools"; tools: ToolView[] }
  /** `reviews`: whether the conversation is read again for memories. */
  | { type: "memories"; items: MemoryView[]; canUndo: boolean; reviews: boolean }
  | { type: "trackers"; items: TrackerView[] }
  /** Newest first; `more` when older ones are not sent. */
  | { type: "entries"; trackerId: string; entries: EntryView[]; more: boolean }
  | { type: "watches"; sources: Record<MessageSource, SourceState>; items: WatchView[] }
  | { type: "schedules"; items: ScheduleView[] }
  | { type: "devices"; devices: DevicesView }
  | { type: "tasks"; tasks: TasksView }
  | { type: "update"; update: UpdateView }
  | { type: "problem"; problem: Problem; detail: string };
