// Starts the Herder inside the app. The arguments are the app's private folder and its cache folder.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { StreamFn } from "@agentherd/herder-loop";
import { validateToolArguments } from "@earendil-works/pi-ai";
import { streamSimple as anthropic } from "@earendil-works/pi-ai/api/anthropic-messages";
import { streamSimple as openai } from "@earendil-works/pi-ai/api/openai-completions";
import { type ToolCall, ToolCatalog, type ToolDeclaration } from "@pokebuddy/tools";
import { ComputerSource } from "./computers.ts";
import { PhoneDevices } from "./devices.ts";
import { Herder } from "./herder.ts";
import { askGate, Host, PhoneSource, ToolStates } from "./host.ts";
import { MemorySource } from "./memory.ts";
import type { MessageSource, PageEvent, SourceState } from "./page.ts";
import { Pictures } from "./pictures.ts";
import { Schedules } from "./schedules.ts";
import { Store } from "./store.ts";
import { Trackers } from "./trackers.ts";
import { UiSource } from "./ui.ts";
import { Updater } from "./updater.ts";
import { type Message, Watches } from "./watches.ts";
import { WebSource } from "./web.ts";

// Set by apps/mobile/scripts/build.mjs.
declare const APP_VERSION: string;
declare const UPDATE_URL: string;

function validate(declaration: ToolDeclaration, input: unknown): string | undefined {
  try {
    const tool = { name: declaration.name, description: "", parameters: declaration.input };
    validateToolArguments(tool, {
      type: "toolCall",
      id: "check",
      name: declaration.name,
      arguments: input as Record<string, unknown>,
    } as Parameters<typeof validateToolArguments>[1]);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const [, , folder, cache] = process.argv;
if (folder === undefined || cache === undefined) throw new Error("The app's folders are missing");

// The app's Node is built for one of the two.
const platform = (process.platform as string) === "ios" ? "ios" : "android";
const store = new Store(join(folder, "pokebuddy.db"));
const pictures = new Pictures(join(folder, "pictures"));
pictures.tidy(store.pictures());
const host = new Host(
  (command) => void ready.then(({ herder }) => herder.command(command)),
  async (entry) => (await ready).trackers.record(entry),
  async (message) => (await ready).watches.receive(message),
  async ({ event, schedule }) => {
    const { schedules } = await ready;
    if (event === "snooze") return schedules.snooze(schedule);
    // A report takes longer than Kotlin may wait.
    schedules.due().catch((error: Error) => host.post({ type: "ui", event: { type: "problem", problem: "unexpected", detail: error.message } }));
  },
);
const states = new ToolStates(host);

async function request(message: { type: string } & Record<string, unknown>): Promise<string> {
  const reply = await host.request({ ...message, id: randomUUID() });
  if (!reply.ok) throw new Error(reply.text);
  return reply.text;
}

let working = 0;
/** The service runs while anybody needs it. */
function setWorking(on: boolean): void {
  working += on ? 1 : -1;
  if (working === (on ? 1 : 0)) host.post({ type: "service", on });
}

async function start(): Promise<{ herder: Herder; trackers: Trackers; watches: Watches; schedules: Schedules }> {
  await states.load();
  const inNode = (area: string) => states.declarations(false).filter(({ name }) => name.startsWith(`${area}.`));
  const ask = (call: ToolCall, question: string) => askGate(host, call, question);
  const post = (event: PageEvent) => host.post({ type: "ui", event });
  const trackers = new Trackers({
    store,
    declarations: inNode("tracker"),
    ask,
    post,
    showWidgets: (items) => host.post({ type: "widgets", trackers: items }),
    pin: (tracker) => host.post({ type: "widget.pin", tracker }),
  });
  const watches = new Watches({
    store,
    declarations: inNode("watch"),
    ask,
    post,
    trackersChanged: () => trackers.changed(),
    sources: async () => JSON.parse(await request({ type: "sources" })) as Record<MessageSource, SourceState>,
    setSource: async (source, on) => void (await request({ type: "source.set", source, on })),
    messages: async (source, since, app = "") => JSON.parse(await request({ type: "messages", source, since, app })) as Message[],
    setApps: (apps) => host.post({ type: "source.apps", apps }),
  });
  const devices = new PhoneDevices({
    store,
    about: { name: await request({ type: "device.name" }), system: platform === "ios" ? "iOS" : "Android", version: APP_VERSION },
    keys: await request({ type: "secret.get" }).then((keys) => keys || undefined, () => undefined),
    saveKeys: (keys = "") =>
      void request({ type: "secret.set", value: keys }).catch((error: Error) =>
        post({ type: "problem", problem: "unexpected", detail: error.message }),
      ),
    post,
    native: request,
  });
  // The chat works without the other devices.
  devices.start().catch((error: Error) => post({ type: "problem", problem: "unexpected", detail: error.message }));
  const schedules: Schedules = new Schedules({
    store,
    declarations: inNode("schedule"),
    ask,
    post,
    wake: (at) => host.post({ type: "wake", at }),
    notify: (notice) => host.post({ type: "notice", ...notice }),
    report: (title, task) => herder.report(title, task),
    setWorking,
  });
  // The app may have ended before the widgets got the last change.
  trackers.changed();
  const herder: Herder = new Herder({
    store,
    pictures,
    tools: {
      catalog: new ToolCatalog(
        [
          new PhoneSource(host, states.declarations(true)),
          new MemorySource(store, inNode("memory"), ask),
          new WebSource(store, inNode("web"), ask),
          trackers,
          watches,
          schedules,
          new UiSource(store, inNode("ui"), ask),
          new ComputerSource({ store, declarations: inNode("computer"), ask, devices }),
        ],
        platform,
        (tool) => states.isOn(tool),
      ),
      validate,
    },
    streamFn: ((model, context, options) =>
      ((model.api === "anthropic-messages" ? anthropic : openai) as StreamFn)(model, context, options)) as StreamFn,
    post,
    trackers,
    watches,
    schedules,
    devices,
    answered: (result) => host.post({ type: "answered", ...result }),
    openResult: async (kind, id) => void (await request({ type: "result.open", kind, result: id })),
    undoEvent: async (id) => void (await request({ type: "event.undo", event: id })),
    getKey: (origin) => request({ type: "key.get", origin }),
    editKey: async (origin) => void (await request({ type: "key.edit", origin })),
    removeKey: async (origin) => void (await request({ type: "key.remove", origin })),
    toolViews: async () => {
      await states.load();
      return states.views();
    },
    setToolMode: async (tool, mode) => void (await request({ type: "tool.mode", tool, mode })),
    openPermissions: async () => void (await request({ type: "permissions.open" })),
    updates: new Updater({
      version: APP_VERSION,
      url: UPDATE_URL,
      abi: process.arch === "arm64" ? "arm64-v8a" : "x86_64",
      file: join(cache, "updates", "pokebuddy.apk"),
      post: (update) => post({ type: "update", update }),
      install: async () => void (await request({ type: "update.install" })),
    }),
    setWorking,
  });
  // A restart of the phone forgets the alarm. What was missed comes at once.
  schedules.changed();
  return { herder, trackers, watches, schedules };
}

const ready = start();
