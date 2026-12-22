// Starts the Herder inside the app. The first argument is the app's private folder.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { StreamFn } from "@agentherd/herder-loop";
import { validateToolArguments } from "@earendil-works/pi-ai";
import { streamSimple } from "@earendil-works/pi-ai/api/openai-completions";
import { ToolCatalog, type ToolDeclaration } from "@pokebuddy/tools";
import alarmSet from "../../tools/phone/alarm.set.json" with { type: "json" };
import { Herder } from "./herder.ts";
import { Host, PhoneSource } from "./host.ts";
import { Store } from "./store.ts";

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

const folder = process.argv[2];
if (folder === undefined) throw new Error("The app's folder is missing");

const host = new Host((command) => void herder.command(command));
const herder = new Herder({
  store: new Store(join(folder, "pokebuddy.db")),
  tools: {
    catalog: new ToolCatalog([new PhoneSource(host, [alarmSet as ToolDeclaration])], "android"),
    validate,
  },
  streamFn: streamSimple as StreamFn,
  post: (event) => host.post({ type: "ui", event }),
  getKey: async (origin) => {
    const reply = await host.request({ type: "key.get", id: randomUUID(), origin });
    if (!reply.ok) throw new Error(reply.text);
    return reply.text;
  },
  editKey: async (origin) => {
    const reply = await host.request({ type: "key.edit", id: randomUUID(), origin });
    if (!reply.ok) throw new Error(reply.text);
  },
  setWorking: (on) => host.post({ type: "service", on }),
});
