import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { StreamFn } from "@agentherd/herder-loop";
import { type AssistantMessage, createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { type Prepared, ToolCatalog, type ToolDeclaration } from "@pokebuddy/tools";
import memoryRemove from "../../tools/memory/memory.remove.json" with { type: "json" };
import memoryWrite from "../../tools/memory/memory.write.json" with { type: "json" };
import { Herder, recentMessages } from "../src/herder.ts";
import { MemorySource } from "../src/memory.ts";
import type { ConversationView, PageEvent } from "../src/page.ts";
import { cannotSee, Pictures } from "../src/pictures.ts";
import { checkSettings, listModels } from "../src/settings.ts";
import { type ChatMessage, Store, textOf } from "../src/store.ts";
import { Trackers } from "../src/trackers.ts";

const declaration: ToolDeclaration = {
  name: "test.write",
  version: 1,
  title: "",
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

function setup(
  store: Store,
  responses: AssistantMessage[],
  onDelta?: (herder: Herder) => void,
  pictures = new Pictures(join(tmpdir(), "pokebuddy-no-pictures")),
) {
  const core = createFauxCore({ tokensPerSecond: 500, tokenSize: { min: 1, max: 1 } });
  core.setResponses(responses);
  const events: PageEvent[] = [];
  const seen: string[][] = [];
  const prompts: string[] = [];
  /** The pictures of each request, or "blind" when the model gets words for them. */
  const shown: (string[] | "blind")[] = [];
  const answers: { ok: boolean; text: string }[] = [];
  const state = { runs: 0, working: [] as boolean[], off: "", answer: { ok: true } as Prepared, asked: "", removed: [] as string[] };
  const memory = new MemorySource(store, [memoryWrite, memoryRemove] as ToolDeclaration[], async (_call, question) => {
    state.asked = question;
    return state.answer;
  });
  const source = {
    list: () => [declaration],
    prepare: async () => ({ ok: true as const }),
    run: async () => {
      state.runs += 1;
      return { ok: true, text: "written" };
    },
  };
  const trackers = new Trackers({
    store,
    declarations: [],
    ask: async () => state.answer,
    post: (event) => events.push(event),
    showWidgets: () => {},
    pin: () => {},
  });
  const herder: Herder = new Herder({
    store,
    pictures,
    trackers,
    devices: { command: async () => {} },
    schedules: { command: () => {}, changed: () => {} },
    answered: (result) => answers.push(result),
    openResult: async () => {},
    undoEvent: async () => {},
    watches: { command: async () => {}, changed: async () => {}, catchUp: async () => {} },
    tools: { catalog: new ToolCatalog([source, memory], "android", (tool) => tool !== state.off), validate: () => undefined },
    streamFn: ((model, context, options) => {
      const parts = context.messages.flatMap((m) => (m.role === "user" && Array.isArray(m.content) ? m.content : []));
      shown.push(model.input.includes("image") ? parts.flatMap((part) => (part.type === "image" ? [part.data] : [])) : "blind");
      seen.push(context.messages.map((m) => m.role));
      prompts.push(JSON.stringify(context.messages[0]));
      return core.streamSimple(core.getModel(), context, options);
    }) as StreamFn,
    post: (event) => {
      events.push(event);
      if (event.type === "delta") onDelta?.(herder);
    },
    getKey: async () => KEY,
    editKey: async () => {},
    removeKey: async (origin) => void state.removed.push(origin),
    toolViews: async () => [],
    setToolMode: async () => {},
    openPermissions: async () => {},
    updates: { show: () => {}, check: async () => {}, install: async () => {} },
    setWorking: (on) => state.working.push(on),
    retryDelayMs: 1,
  });
  store.setMeta("model", JSON.stringify({ baseUrl: "https://example.com/v1", model: "m" }));
  const view = (): ConversationView => {
    const last = events.findLast((e) => e.type === "conversation");
    assert(last?.type === "conversation" && last.conversation !== null);
    return last.conversation;
  };
  return { herder, events, seen, prompts, shown, answers, state, view, left: () => core.getPendingResponseCount() };
}
const send = (herder: Herder, text: string) => herder.command({ name: "send", text });
const texts = (view: ConversationView) => view.messages.map((m) => m.text);

test("words sent during a turn wait for its end, and can be taken back", async (t) => {
  let sent = false;
  const { herder, view, state, answers } = setup(phone(t)(), [say("first answer"), say("second answer")], (running) => {
    if (sent) return;
    sent = true;
    for (const text of ["wrong", "one", "two"]) void send(running, text);
    void running.command({ name: "unsend", id: view().queued[0]?.id ?? "" });
    assert.deepEqual(view().queued.map(({ text }) => text), ["one", "two"]);
  });
  await send(herder, "hello");
  assert.deepEqual(texts(view()), ["hello", "first answer", "one", "two", "second answer"]);
  assert.deepEqual(view().queued, []);
  // The service stays on between the turns, and one notice is enough.
  assert.deepEqual(state.working.filter((on) => !on).length, state.working.filter((on) => on).length);
  assert.equal(state.working.at(-1), false);
  assert.deepEqual(answers, [{ ok: true, text: "second answer" }]);
});

test("stop goes on with what waits; a failure and a restart keep it", async (t) => {
  const open = phone(t);
  let sent = false;
  const stopped = setup(open(), [say("a long answer"), say("next")], (running) => {
    if (sent) return;
    sent = true;
    void send(running, "instead");
    void running.command({ name: "stop" });
  });
  await send(stopped.herder, "hello");
  assert.deepEqual(texts(stopped.view()).slice(-2), ["instead", "next"]);

  sent = false;
  const failed = setup(open(), [fail("400 bad request")], (running) => {
    if (sent) return;
    sent = true;
    void send(running, "later");
  });
  await send(failed.herder, "again");
  assert.equal(failed.view().turn, "failed");
  assert.equal(failed.answers.at(-1)?.ok, false);

  const restarted = setup(open(), [say("done"), say("and later")]);
  await restarted.herder.command({ name: "load" });
  assert.deepEqual(restarted.state.working, []);
  assert.deepEqual(restarted.view().queued.map(({ text }) => text), ["later"]);
  await restarted.herder.command({ name: "continue" });
  assert.deepEqual(texts(restarted.view()).slice(-3), ["done", "later", "and later"]);
});

test("a report sees only its task, gets no tool that writes, and is not the owner's words", async (t) => {
  const store = phone(t)();
  const { herder, seen, prompts, view, answers } = setup(store, [say("hi"), say("**Rain** at [noon](https://example.com)"), say("yes")]);
  await send(herder, "hello");
  assert.equal(await herder.report("天气", "Tell the weather"), "Rain at noon");
  assert.deepEqual(seen[1]?.filter((role) => role !== "system"), ["user"]);
  // The first message holds the tools.
  assert.deepEqual(prompts.map((prompt) => prompt.includes('"test_write"')), [true, false]);
  const task = view().messages.find((message) => message.kind === "owner" && message.report !== undefined);
  assert.equal(task?.text, "Tell the weather");
  const id = store.newestConversation() as string;
  assert.deepEqual(store.wordsAfter(id, 0).filter(({ role }) => role === "owner").map(({ text }) => text), ["hello"]);
  // The owner asks back, and the Herder sees everything again.
  await send(herder, "an umbrella?");
  assert.deepEqual(seen[2]?.filter((role) => role !== "system"), ["user", "assistant", "user", "assistant", "user"]);
  // The report has its own notification.
  assert.deepEqual(answers.map(({ text }) => text), ["hi", "yes"]);
});

test("a report waits for the turn that runs, and says why it failed", async (t) => {
  let report: Promise<string> | undefined;
  const { herder, view } = setup(phone(t)(), [say("hi there"), fail("400 bad request")], (running) => {
    report ??= running.report("新闻", "Tell the news").catch((error: Error) => error.message);
  });
  await send(herder, "hello");
  assert.match((await report) ?? "", /400 bad request/);
  assert.deepEqual(texts(view()).slice(0, 3), ["hello", "hi there", "Tell the news"]);
});

test("an event the owner took back is not done any more, for the page and the model", async (t) => {
  const store = phone(t)();
  const { herder, view } = setup(store, []);
  await send(herder, "hello").catch(() => {});
  const id = store.newestConversation() as string;
  store.addMessage(id, fauxAssistantMessage([fauxToolCall("calendar_create", {}, { id: "made" })], { stopReason: "toolUse" }));
  store.addMessage(id, {
    role: "toolResult", toolCallId: "made", toolName: "calendar_create", isError: false, timestamp: 1,
    content: [{ type: "text", text: "done: Added" }], details: { state: "done", shows: { kind: "event", id: "7" } },
  });
  await herder.command({ name: "event.undo", id: "7" });
  const last = view().messages.at(-1);
  assert(last?.kind === "tool");
  assert.deepEqual([last.state, last.shows], ["undone", undefined]);
  assert.match(textOf(store.messages(id).at(-1)?.message as ChatMessage), /^undone: /);
});

test("one conversation goes on after a restart until the owner clears it", async (t) => {
  const open = phone(t);
  const store = open();
  const first = setup(store, [say("three")]);
  await send(first.herder, "how many sheep");
  assert.deepEqual(first.state.working, [true, false]);

  const again = open();
  assert.equal(again.deviceId, store.deviceId);
  const second = setup(again, [say("four")]);
  await send(second.herder, "and now");
  assert.deepEqual(second.view().messages.map((m) => m.text), ["how many sheep", "three", "and now", "four"]);
  assert.deepEqual(second.seen[0]?.filter((role) => role !== "system"), ["user", "assistant", "user"]);
  const { id } = second.view();
  await second.herder.command({ name: "clear" });
  assert.deepEqual([again.newestConversation(), again.messages(id).length], [null, 0]);
  const last = second.events.at(-1);
  assert(last?.type === "conversation" && last.conversation === null);
});

test("the model gets the newest turns that fit, and always the whole last one", () => {
  const user = (size: number) => ({ role: "user" as const, content: "x".repeat(size), timestamp: 1 });
  const all = [user(60_000), say("a"), user(60_000), say("b"), user(10)];
  const old = user(60_000);
  assert.deepEqual(recentMessages(all), all.slice(2));
  const huge = [old, user(200_000), say("c")];
  assert.deepEqual(recentMessages(huge), huge.slice(1));
  assert.deepEqual(recentMessages([]), []);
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
  await herder.command({ name: "continue" });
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
  await herder.command({ name: "send", text: "again" });
  assert.deepEqual(seen[1]?.filter((role) => role !== "system"), ["user", "user"]);
});

test("a memory is in the next prompt until the owner agrees to forget it", async (t) => {
  const store = phone(t)();
  const call = (name: string, input: Record<string, string>) => fauxAssistantMessage([fauxToolCall(name, input)], { stopReason: "toolUse" });
  await send(setup(store, [call("memory_write", { kind: "owner", text: "likes tea", evidence: "I like tea" }), say("ok")]).herder, "I like tea");
  const id = store.memories()[0]?.id ?? "";

  const refused = setup(store, [call("memory_remove", { id }), say("ok")]);
  refused.state.answer = { ok: false, reason: "The owner refused" };
  await send(refused.herder, "forget it");
  assert.match(refused.prompts[0] ?? "", /likes tea/);
  assert.match(refused.state.asked, /likes tea/);
  assert.equal(store.memories().length, 1);

  await send(setup(store, [call("memory_remove", { id }), say("ok")]).herder, "forget it");
  const after = setup(store, [say("ok")]);
  await send(after.herder, "hi");
  assert.doesNotMatch(after.prompts[0] ?? "", /likes tea/);
});

test("a page that starts gets the trackers, because the chat may show one", async (t) => {
  const { herder, events } = setup(phone(t)(), []);
  await herder.command({ name: "load" });
  assert.deepEqual(events.filter(({ type }) => type === "trackers" || type === "conversation").map(({ type }) => type), ["trackers", "conversation"]);
});

test("a tracker a widget opened stays open while the page starts", async (t) => {
  const store = phone(t)();
  const id = store.addTracker({ name: "体重", fields: [{ name: "体重", type: "number" }], view: "line" });
  const { herder, events } = setup(store, []);
  await herder.command({ name: "tracker.open", id });
  await herder.command({ name: "load" });
  await herder.command({ name: "entry.save", trackerId: id, id: null, at: 1_000, values: { 体重: 73 } });
  const last = events.findLast((event) => event.type === "entries");
  assert(last?.type === "entries" && last.entries.length === 1);
});

test("the prompt describes trackers but holds none of their entries", async (t) => {
  const store = phone(t)();
  const id = store.addTracker({ name: "体重", fields: [{ name: "体重", type: "number", unit: "kg" }], view: "line" });
  store.addEntry(id, 1, { 体重: 72.5 });
  const { herder, prompts } = setup(store, [say("ok")]);
  await send(herder, "hi");
  assert(prompts[0]?.includes(`[${id}] 体重: 体重 (number, kg)`));
  assert.doesNotMatch(prompts[0] ?? "", /72\.5/);
});

test("what a phone has no tool for is not mentioned", async (t) => {
  const { herder, prompts } = setup(phone(t)(), [say("ok")]);
  await send(herder, "hi");
  assert.doesNotMatch(prompts[0] ?? "", /text messages|watch_create|schedule_create/);
});

test("a tool that is off is not offered and does not run", async (t) => {
  const { herder, prompts, state } = setup(phone(t)(), [callTool(), say("ok")]);
  state.off = "test.write";
  await send(herder, "write");
  assert.equal(state.runs, 0);
  assert.match(prompts[0] ?? "", /memory_write/);
  assert.doesNotMatch(prompts[0] ?? "", /test_write/);
});

for (const [name, started, ended, expected] of [
  ["before the tool started", false, false, "refused"],
  ["while the tool ran", true, false, "unsure"],
  ["after the tool ended", true, true, "done"],
] as const) {
  test(`killed ${name}: the turn continues, the tool does not run again`, async (t) => {
    const open = phone(t);
    const before = open();
    const id = before.createConversation();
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
    await herder.command({ name: "continue" });
    assert.deepEqual([view().turn, view().messages.at(-1)?.text, state.runs], ["idle", "I see", 0]);
  });
}

test("a key only goes over HTTPS or to the owner's network", () => {
  const openai = (baseUrl: string, model = "m") => checkSettings({ api: "openai-completions", baseUrl }, model);
  assert.deepEqual(openai(" https://api.example.com/v1/ ", " m "), { api: "openai-completions", baseUrl: "https://api.example.com/v1", model: "m" });
  assert.deepEqual(openai("http://10.0.2.2:8787/v1"), { api: "openai-completions", baseUrl: "http://10.0.2.2:8787/v1", model: "m" });
  assert.equal(openai("http://api.example.com/v1"), "insecure-url");
  assert.equal(openai("http://10.0.0.1.example.com/v1"), "insecure-url");
  assert.equal(openai("ftp://x"), "bad-url");
  assert.equal(openai("nonsense"), "bad-url");
  assert.equal(openai("https://example.com", " "), "no-model");
  const anthropic = checkSettings({ api: "anthropic-messages", baseUrl: "https://api.example.com/v1/" }, "m");
  assert.deepEqual(anthropic, { api: "anthropic-messages", baseUrl: "https://api.example.com", model: "m" });
});

test("the models of a service are listed in its own API, and a redirect does not get the key", async (t) => {
  const asked: unknown[] = [];
  const server = createServer(({ url, headers }, response) => {
    asked.push([url, headers.authorization ?? headers["x-api-key"]]);
    if (url === "/moved/models") response.writeHead(302, { location: "/v1/models" });
    response.end(JSON.stringify({ data: [{ id: "b" }, { id: "a" }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.deepEqual(await listModels({ api: "openai-completions", baseUrl: `${base}/v1` }, "k"), ["a", "b"]);
  assert.deepEqual(await listModels({ api: "anthropic-messages", baseUrl: base }, "k"), ["a", "b"]);
  await assert.rejects(listModels({ api: "openai-completions", baseUrl: `${base}/moved` }, "k"));
  assert.deepEqual(asked, [["/v1/models", "Bearer k"], ["/v1/models?limit=1000", "k"], ["/moved/models", "Bearer k"]]);
});

test("the owner keeps several services, switches between them, and a removed one takes its key along", async (t) => {
  const store = phone(t)();
  // Saved by a version that knew only one.
  const { herder, events, state } = setup(store, [say("a")]);
  const [A, B] = [
    { api: "openai-completions", baseUrl: "https://example.com/v1" },
    { api: "anthropic-messages", baseUrl: "https://other.example" },
  ] as const;
  const view = () => {
    const last = events.findLast((event) => event.type === "settings");
    assert(last?.type === "settings");
    const { baseUrl, model, services } = last.settings;
    return [baseUrl, model, ...services.map((service) => [service.baseUrl, service.models, service.hasKey])];
  };
  await herder.command({ name: "model.add", ...A, model: " n " });
  assert.deepEqual(view(), [A.baseUrl, "m", [A.baseUrl, ["m", "n"], true]]);
  await herder.command({ name: "model.use", ...B, baseUrl: "https://other.example/v1/", model: "x" });
  assert.deepEqual(view(), [B.baseUrl, "x", [A.baseUrl, ["m", "n"], true], [B.baseUrl, ["x"], true]]);
  await herder.command({ name: "model.remove", ...B, model: "x" });
  assert.deepEqual(view(), [A.baseUrl, "m", [A.baseUrl, ["m", "n"], true], [B.baseUrl, [], true]]);
  await herder.command({ name: "model.add", api: B.api, baseUrl: "https://example.com", model: "y" });
  await herder.command({ name: "service.remove", ...A });
  assert.deepEqual(view().slice(0, 2), ["https://example.com", "y"]);
  // The other service at this address still needs the key.
  assert.deepEqual(state.removed, []);
  await herder.command({ name: "service.remove", api: B.api, baseUrl: "https://example.com" });
  await herder.command({ name: "service.remove", ...B });
  assert.deepEqual(state.removed, ["https://example.com", "https://other.example"]);
  assert.deepEqual(view(), ["", ""]);
  await herder.command({ name: "send", text: "hi" });
  assert.equal(events.findLast((event) => event.type === "problem")?.problem, "no-settings");
});

test("a service switches to its other API and back with its models, and one saved in both stays as it is", async (t) => {
  const { herder, events, state } = setup(phone(t)(), []);
  const view = () => {
    const last = events.findLast((event) => event.type === "settings");
    assert(last?.type === "settings");
    const { api, baseUrl, model, services } = last.settings;
    return [api, baseUrl, model, ...services.map((service) => [service.api, service.baseUrl, service.models])];
  };
  // Nothing answers there, so the list fails at once.
  const [openai, anthropic] = ["openai-completions", "anthropic-messages"] as const;
  const [plain, v1] = ["http://127.0.0.1:9", "http://127.0.0.1:9/v1"];
  await herder.command({ name: "service.remove", api: openai, baseUrl: "https://example.com/v1" });
  state.removed.length = 0;
  for (const base of [v1, plain]) {
    await herder.command({ name: "model.use", api: openai, baseUrl: base, model: "a" });
    await herder.command({ name: "model.add", api: openai, baseUrl: base, model: "b" });
    await herder.command({ name: "service.switch", api: openai, baseUrl: base });
    assert.deepEqual(view(), [anthropic, plain, "a", [anthropic, plain, ["a", "b"]]]);
    const shown = events.findLast((event) => event.type === "service")?.service;
    assert.deepEqual([shown?.address, shown?.state], [{ api: anthropic, baseUrl: plain }, "failed"]);
    await herder.command({ name: "service.switch", api: anthropic, baseUrl: plain });
    assert.deepEqual(view(), [openai, base, "a", [openai, base, ["a", "b"]]]);
    await herder.command({ name: "service.remove", api: openai, baseUrl: base });
  }
  await herder.command({ name: "model.use", api: anthropic, baseUrl: plain, model: "c" });
  await herder.command({ name: "service.switch", api: anthropic, baseUrl: plain });
  assert.deepEqual(view(), [openai, v1, "c", [openai, v1, ["c"]]]);
  await herder.command({ name: "model.add", api: anthropic, baseUrl: plain, model: "d" });
  await herder.command({ name: "service.switch", api: openai, baseUrl: v1 });
  assert.deepEqual(view(), [openai, v1, "c", [openai, v1, ["c"]], [anthropic, plain, ["d"]]]);
});

test("a service stays when its key is entered before a model is chosen", async (t) => {
  const store = phone(t)();
  const { herder, events } = setup(store, []);
  // Nothing answers there, so the list fails at once.
  const address = { api: "openai-completions", baseUrl: "http://127.0.0.1:9" } as const;
  await herder.command({ name: "key.edit", ...address });
  const last = events.findLast((event) => event.type === "settings");
  assert(last?.type === "settings");
  assert.deepEqual(last.settings.services.map(({ baseUrl, models }) => [baseUrl, models]), [["https://example.com/v1", ["m"]], [address.baseUrl, []]]);
  assert.equal(last.settings.model, "m");
  assert.equal(events.findLast((event) => event.type === "service")?.service.state, "failed");
});

const [PAID, RECEIPT] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"] as const;

function album(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const pictures = new Pictures(folder);
  for (const id of [PAID, RECEIPT]) writeFileSync(join(folder, `${id}.jpg`), id.slice(-1));
  return { folder, pictures, data: (id: string) => Buffer.from(id.slice(-1)).toString("base64") };
}

test("a picture goes to the model and stays a file", async (t) => {
  const { folder, pictures, data } = album(t);
  const store = phone(t)();
  const { herder, shown, view } = setup(store, [say("12 yuan"), say("yes"), say("a")], undefined, pictures);
  // Without words, and with ids that are no pictures.
  await herder.command({ name: "send", text: " ", pictures: ["../../pokebuddy", "00000000-0000-4000-8000-000000000009", PAID] });
  assert.deepEqual(shown, [[data(PAID)]]);
  assert.deepEqual(view().messages[0], { id: view().messages[0]?.id, kind: "owner", text: "", pictures: [{ id: PAID, path: join(folder, `${PAID}.jpg`) }] });
  assert.doesNotMatch(JSON.stringify(store.db.prepare("SELECT json FROM messages").all()), new RegExp(data(PAID)));
  await herder.command({ name: "send", text: "And this?", pictures: [RECEIPT] });
  assert.deepEqual(shown[1], [data(PAID), data(RECEIPT)]);
  // A file that is gone does not stop the conversation.
  rmSync(join(folder, `${PAID}.jpg`));
  await herder.command({ name: "send", text: "Go on" });
  assert.deepEqual(shown[2], [data(RECEIPT)]);
  await herder.command({ name: "clear" });
  assert.equal(existsSync(join(folder, `${RECEIPT}.jpg`)), false);
});

test("a picture sent during a turn waits over a restart, and a report does not see it", async (t) => {
  const { folder, pictures, data } = album(t);
  const open = phone(t);
  let sent = false;
  const failed = setup(open(), [fail("400 bad request")], (running) => {
    if (sent) return;
    sent = true;
    void running.command({ name: "send", text: "", pictures: [PAID] });
  }, pictures);
  await send(failed.herder, "hello");
  assert.deepEqual(failed.view().queued.map(({ text, pictures }) => [text, pictures]), [["", [{ id: PAID, path: join(folder, `${PAID}.jpg`) }]]]);

  const store = open();
  const old = new Date(Date.now() - 2 * 86_400_000);
  utimesSync(join(folder, `${PAID}.jpg`), old, old);
  pictures.tidy(store.pictures());
  const { herder, shown, view } = setup(store, [say("hi"), say("12 yuan"), say("Rain")], undefined, pictures);
  await herder.command({ name: "continue" });
  assert.deepEqual(shown, [[], [data(PAID)]]);
  assert.deepEqual(view().queued, []);
  assert.equal(await herder.report("天气", "Tell the weather"), "Rain");
  assert.deepEqual(shown[2], []);
});

test("a model that cannot see says so once, and another one goes on", async (t) => {
  const { pictures, data } = album(t);
  const refusal = "400 messages[1]: unknown variant `image_url`, expected `text`";
  const { herder, shown, view } = setup(phone(t)(), [fail(refusal), say("words"), say("12 yuan"), fail(refusal), say("later")], undefined, pictures);
  await herder.command({ name: "send", text: "How much?", pictures: [PAID] });
  assert.equal(view().turn, "failed");
  assert.match(view().error, /看不了图片/);
  // It is not asked again, and other questions work.
  await herder.command({ name: "continue" });
  assert.deepEqual(shown, [[data(PAID)]]);
  await herder.command({ name: "send", text: "Never mind" });
  assert.deepEqual([view().turn, shown[1]], ["idle", "blind"]);
  const address = { api: "openai-completions", baseUrl: "https://example.com/v1" } as const;
  await herder.command({ name: "model.use", ...address, model: "sees" });
  await herder.command({ name: "send", text: "How much was it?" });
  assert.deepEqual(shown[2], [data(PAID)]);
  // The choice is another try. An old picture does not fail the turn.
  await herder.command({ name: "model.use", ...address, model: "m" });
  await herder.command({ name: "send", text: "Thanks" });
  assert.deepEqual([view().turn, shown[3], shown[4]], ["idle", [data(PAID)], "blind"]);
});

test("only a refusal to see counts as one", () => {
  for (const reason of ["No endpoints found that support image input", "image_url is only supported by certain models", "该模型不支持图片输入"]) assert.ok(cannotSee(reason), reason);
  for (const reason of ["401 Incorrect API key", "The image is too large", "Image exceeds 5 MB", "429 rate limit"]) assert.ok(!cannotSee(reason), reason);
});

test("pictures that were never sent go after a day", (t) => {
  const { folder, pictures } = album(t);
  const old = new Date(Date.now() - 2 * 86_400_000);
  utimesSync(join(folder, `${PAID}.jpg`), old, old);
  pictures.tidy(new Set([PAID]));
  assert.ok(pictures.has(PAID) && pictures.has(RECEIPT));
  pictures.tidy(new Set());
  assert.deepEqual([pictures.has(PAID), pictures.has(RECEIPT)], [false, true]);
});
