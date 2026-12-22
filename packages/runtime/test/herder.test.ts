import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { StreamFn } from "@agentherd/herder-loop";
import { type AssistantMessage, createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { ToolCatalog, type ToolDeclaration } from "@pokebuddy/tools";
import { Herder } from "../src/herder.ts";
import type { ConversationView, PageEvent } from "../src/page.ts";
import { checkSettings } from "../src/settings.ts";
import { Store } from "../src/store.ts";

const declaration: ToolDeclaration = {
  name: "test.write",
  version: 1,
  description: "",
  input: { type: "object", properties: {} },
  effect: "write",
  confirm: "ask",
  permissions: [],
  platforms: ["android"],
  retry: "never",
};
const KEY = "sk-secret";
const say = (text: string) => fauxAssistantMessage([fauxText(text)]);
const fail = (errorMessage: string) => fauxAssistantMessage([fauxText("half")], { stopReason: "error", errorMessage });
const callTool = () => fauxAssistantMessage([fauxToolCall("test_write", {}, { id: "call" })], { stopReason: "toolUse" });

/** Opens the same database every time, as restarts of the app do. */
function phone(t: TestContext): () => Store {
  const dir = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  let store: Store | undefined;
  const close = () => {
    if (store?.db.isOpen) store.db.close();
  };
  t.after(() => {
    close();
    rmSync(dir, { recursive: true });
  });
  return () => {
    close();
    store = new Store(join(dir, "test.db"));
    return store;
  };
}

function setup(store: Store, responses: AssistantMessage[], onDelta?: (herder: Herder) => void) {
  const core = createFauxCore({ tokensPerSecond: 500, tokenSize: { min: 1, max: 1 } });
  core.setResponses(responses);
  const events: PageEvent[] = [];
  const seen: string[][] = [];
  const state = { runs: 0, working: [] as boolean[] };
  const source = {
    list: () => [declaration],
    prepare: async () => ({ ok: true as const }),
    run: async () => {
      state.runs += 1;
      return { ok: true, text: "written" };
    },
  };
  const herder: Herder = new Herder({
    store,
    tools: { catalog: new ToolCatalog([source], "android"), validate: () => undefined },
    streamFn: ((_model, context, options) => {
      seen.push(context.messages.map((m) => m.role));
      return core.streamSimple(core.getModel(), context, options);
    }) as StreamFn,
    post: (event) => {
      events.push(event);
      if (event.type === "delta") onDelta?.(herder);
    },
    getKey: async () => KEY,
    editKey: async () => {},
    setWorking: (on) => state.working.push(on),
    retryDelayMs: 1,
  });
  store.setMeta("model", JSON.stringify({ baseUrl: "https://example.com/v1", model: "m" }));
  const view = (): ConversationView => {
    const last = events.findLast((e) => e.type === "conversation");
    assert(last?.type === "conversation" && last.conversation !== null);
    return last.conversation;
  };
  return { herder, events, seen, state, view, left: () => core.getPendingResponseCount() };
}
const send = (herder: Herder, text: string) => herder.command({ name: "send", conversationId: null, text });

test("a conversation is kept, found by its words and deleted", async (t) => {
  const open = phone(t);
  const store = open();
  const first = setup(store, [say("三只羊")]);
  await send(first.herder, "有几只 100% 的羊");
  assert.deepEqual(first.view().messages.map((m) => [m.kind, m.text]), [["owner", "有几只 100% 的羊"], ["herder", "三只羊"]]);
  assert.deepEqual(first.state.working, [true, false]);

  const again = open();
  assert.equal(again.deviceId, store.deviceId);
  assert.equal(again.history("三只").length, 1);
  assert.equal(again.history("0%").length, 1);
  assert.equal(again.history("0_").length, 0);
  const { id } = first.view();
  await setup(again, []).herder.command({ name: "delete", id });
  assert.deepEqual([again.history("").length, again.messages(id).length], [0, 0]);
});

test("a passing failure shows its reason, drops the half answer and asks again", async (t) => {
  const store = phone(t)();
  const { herder, view, events, seen } = setup(store, [fail(`503 no accounts for ${KEY}`), say("whole")]);
  await send(herder, "hi");
  assert.equal(view().turn, "idle");
  assert.deepEqual(view().messages.map((m) => m.text), ["hi", "whole"]);
  assert(events.some((e) => e.type === "conversation" && e.conversation?.retries === 1 && e.conversation.error === "503 no accounts for ***"));
  assert.equal(view().error, "");
  assert.deepEqual(seen[1], seen[0]);
});

test("after three retries the turn fails, and the owner can continue it", async (t) => {
  const store = phone(t)();
  const broken = [1, 2, 3, 4].map(() => fail("terminated"));
  const { herder, view } = setup(store, [...broken, say("whole")]);
  await send(herder, "hi");
  assert.deepEqual([view().turn, view().error], ["failed", "terminated"]);
  await herder.command({ name: "continue", id: view().id });
  assert.deepEqual([view().turn, view().error, view().messages.at(-1)?.text], ["idle", "", "whole"]);
});

test("a refused key is not tried again, and the key is not shown", async (t) => {
  const store = phone(t)();
  const { herder, view, left } = setup(store, [fail(`401 bad key ${KEY}`), say("never")]);
  await send(herder, "hi");
  assert.deepEqual([view().turn, view().error, left()], ["failed", "401 bad key ***", 1]);
});

test("a connection that breaks after a tool ran does not run the tool again", async (t) => {
  const store = phone(t)();
  const { herder, view, state } = setup(store, [callTool(), fail("terminated"), say("ok")]);
  await send(herder, "write");
  assert.equal(state.runs, 1);
  assert.deepEqual(view().messages.map((m) => (m.kind === "tool" ? `${m.tool} ${m.state}: ${m.text}` : m.text)), ["write", "test.write done: written", "ok"]);
});

test("stop keeps what was said, and the model does not see it again", async (t) => {
  const store = phone(t)();
  const { herder, view, seen } = setup(store, [say("one two three four five six seven eight nine ten"), say("next")], (h) => void h.command({ name: "stop" }));
  await send(herder, "count");
  assert.equal(view().turn, "idle");
  assert.equal(view().messages.length, 2);
  await herder.command({ name: "send", conversationId: view().id, text: "again" });
  assert.deepEqual(seen[1]?.filter((role) => role !== "system"), ["user", "user"]);
});

for (const [name, started, ended, expected] of [
  ["before the tool started", false, false, "refused"],
  ["while the tool ran", true, false, "unsure"],
  ["after the tool ended", true, true, "done"],
] as const) {
  test(`killed ${name}: the turn continues, the tool does not run again`, async (t) => {
    const open = phone(t);
    const before = open();
    const id = before.createConversation("write");
    before.addMessage(id, { role: "user", content: "write", timestamp: 1 });
    before.addMessage(id, callTool());
    if (started) before.startAction({ id: "a", tool: "test.write", input: {} }, id, "call");
    if (ended) before.endAction("a", "done", "written");
    before.setTurn(id, "running");

    const store = open();
    const { herder, view, state } = setup(store, [say("I see")]);
    await herder.command({ name: "load" });
    assert.equal(view().turn, "interrupted");
    const step = view().messages[1];
    assert(step?.kind === "tool");
    assert.equal(step.state, expected);
    await herder.command({ name: "continue", id });
    assert.deepEqual([view().turn, view().messages.at(-1)?.text, state.runs], ["idle", "I see", 0]);
  });
}

test("a key only goes over HTTPS or to the owner's network", () => {
  assert.deepEqual(checkSettings(" https://api.example.com/v1/ ", " m "), { baseUrl: "https://api.example.com/v1", model: "m" });
  assert.deepEqual(checkSettings("http://10.0.2.2:8787/v1", "m"), { baseUrl: "http://10.0.2.2:8787/v1", model: "m" });
  assert.equal(checkSettings("http://api.example.com/v1", "m"), "insecure-url");
  assert.equal(checkSettings("http://10.0.0.1.example.com/v1", "m"), "insecure-url");
  assert.equal(checkSettings("ftp://x", "m"), "bad-url");
  assert.equal(checkSettings("nonsense", "m"), "bad-url");
  assert.equal(checkSettings("https://example.com", " "), "no-model");
});
