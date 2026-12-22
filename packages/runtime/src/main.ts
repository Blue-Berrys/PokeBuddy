// The test runtime of plan 001: one command per check. It is replaced by the real one.
import { subscribe } from "node:diagnostics_channel";
import { join } from "node:path";
import { Agent, type AgentTool, type StreamFn } from "@agentherd/herder-loop";
import {
  createFauxCore,
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
  type Model,
  validateToolArguments,
} from "@earendil-works/pi-ai";
import { streamSimple } from "@earendil-works/pi-ai/api/openai-completions";
import { type PipelineOptions, ToolCatalog, type ToolDeclaration } from "@herdpocket/tools";
import alarmSet from "../../tools/phone/alarm.set.json" with { type: "json" };
import { agentTools } from "./agent-tools.ts";
import { type Command, Host, PhoneSource } from "./host.ts";
import { Store } from "./store.ts";

/** The development computer, as the emulator sees it. */
const FAKE_SERVICE = "http://10.0.2.2:8787/v1";

const store = new Store(join(process.argv[2] ?? ".", "test.db"));
const host = new Host((command) => {
  void run(command);
});
const catalog = new ToolCatalog([new PhoneSource(host, [alarmSet as ToolDeclaration])], "android");

function report(name: string, ok: boolean, detail: string): void {
  host.post({ type: "ui", event: { name, ok, detail } });
}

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

function scripted(responses: Parameters<ReturnType<typeof createFauxCore>["setResponses"]>[0], tools: AgentTool[] = []) {
  const core = createFauxCore({});
  core.setResponses(responses);
  return new Agent({
    initialState: { model: core.getModel(), systemPrompt: "Test", tools },
    streamFn: core.streamSimple as StreamFn,
  });
}

function fakeServiceAgent(id: string): Agent {
  const model: Model<"openai-completions"> = {
    id,
    name: id,
    api: "openai-completions",
    provider: "fake",
    baseUrl: FAKE_SERVICE,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 100_000,
    maxTokens: 1_000,
  };
  return new Agent({
    initialState: { model, systemPrompt: "Test" },
    streamFn: streamSimple as StreamFn,
    getApiKey: () => "not-a-key",
  });
}

function lastAssistant(agent: Agent): { text: string; stop: string; error: string } {
  const message = agent.state.messages.findLast((m) => m.role === "assistant");
  if (message?.role !== "assistant") return { text: "", stop: "none", error: "" };
  const text = message.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  return { text, stop: message.stopReason, error: message.errorMessage ?? "" };
}

/** Counts the pieces of a streamed answer. */
async function stream(agent: Agent, onPiece: (count: number) => void): Promise<number> {
  let pieces = 0;
  agent.subscribe((event) => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
      pieces += 1;
      onPiece(pieces);
    }
  });
  await agent.prompt("go");
  return pieces;
}

const checks: Record<string, (command: Command) => Promise<void>> = {
  async node() {
    report("node", true, `${process.version} ${process.platform} ${process.arch}`);
  },
  async sqlite() {
    const mode = store.db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    const starts = store.db.prepare("SELECT count(*) AS n FROM starts").get() as { n: number };
    store.db.prepare("INSERT INTO notes (text) VALUES (?)").run("the shepherd counts sheep");
    const found = store.db.prepare("SELECT count(*) AS n FROM notes WHERE notes MATCH 'shepherd'").get() as { n: number };
    report("sqlite", mode.journal_mode === "wal" && found.n > 0, `${mode.journal_mode}, starts ${starts.n}, found ${found.n}`);
  },
  async loop() {
    const agent = scripted([fauxAssistantMessage([fauxText("你好 🐑")])]);
    await agent.prompt("hi");
    const last = lastAssistant(agent);
    report("loop", last.text === "你好 🐑" && last.stop === "stop", `${last.text} (${last.stop})`);
  },
  async stream() {
    const agent = fakeServiceAgent("short");
    const pieces = await stream(agent, () => {});
    const last = lastAssistant(agent);
    report("stream", pieces > 1 && last.stop === "stop", `${pieces} pieces, ${last.stop} ${last.error}`);
  },
  async abort() {
    const agent = fakeServiceAgent("short");
    const pieces = await stream(agent, (count) => {
      if (count === 3) agent.abort();
    });
    const last = lastAssistant(agent);
    report("abort", pieces < 8 && last.stop === "aborted", `${pieces} pieces, ${last.stop}`);
  },
  async alarm({ holdMs }) {
    const options: PipelineOptions = { catalog, log: store, validate };
    if (holdMs !== undefined) {
      options.onStarted = () => {
        report("alarm-started", true, `waiting ${holdMs} ms`);
        return new Promise((resolve) => setTimeout(resolve, holdMs));
      };
    }
    const agent = scripted(
      [
        fauxAssistantMessage([fauxToolCall("alarm_set", { time: "07:00", label: "HerdPocket" })], { stopReason: "toolUse" }),
        fauxAssistantMessage([fauxText("ok")]),
      ],
      agentTools(options),
    );
    await agent.prompt("wake me at 7");
    const result = agent.state.messages.findLast((m) => m.role === "toolResult");
    const text = result?.role === "toolResult" ? result.content.map((c) => (c.type === "text" ? c.text : "")).join("") : "no result";
    report("alarm", text.startsWith("done"), text);
  },
  async actions() {
    report("actions", true, store.actions().map((a) => `${a.tool}=${a.state}`).join(", ") || "none");
  },
  async background() {
    host.post({ type: "service", on: true });
    try {
      const agent = fakeServiceAgent("minutes");
      const start = Date.now();
      const pieces = await stream(agent, (count) =>
        report("background-piece", true, `${count} at ${Math.round((Date.now() - start) / 1000)} s`),
      );
      const last = lastAssistant(agent);
      const minutes = (Date.now() - start) / 60_000;
      report("background", minutes >= 30 && last.stop === "stop", `${pieces} pieces in ${minutes.toFixed(1)} min, ${last.stop} ${last.error}`);
    } finally {
      host.post({ type: "service", on: false });
    }
  },
};

async function run(command: Command): Promise<void> {
  try {
    const check = checks[command.name];
    if (check === undefined) throw new Error("unknown check");
    await check(command);
  } catch (error) {
    report(command.name, false, error instanceof Error ? (error.stack ?? error.message) : String(error));
  }
}

// The loop only says "terminated"; this says why.
subscribe("undici:request:error", (message) => {
  const { error } = message as { error: Error & { code?: string; cause?: { code?: string; message?: string } } };
  report("request-error", false, [error.code, error.message, error.cause?.code, error.cause?.message].filter(Boolean).join(" / "));
});

report("ready", true, process.version);
