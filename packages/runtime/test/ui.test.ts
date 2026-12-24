import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { runTool, ToolCatalog, type ToolDeclaration } from "@pokebuddy/tools";
import trackerAdd from "../../tools/tracker/tracker.add.json" with { type: "json" };
import trackerCreate from "../../tools/tracker/tracker.create.json" with { type: "json" };
import trackerRead from "../../tools/tracker/tracker.read.json" with { type: "json" };
import uiShow from "../../tools/ui/ui.show.json" with { type: "json" };
import { agentTools } from "../src/agent-tools.ts";
import { messageViews } from "../src/herder.ts";
import { type ChatMessage, Store } from "../src/store.ts";
import { Trackers } from "../src/trackers.ts";
import { UiSource } from "../src/ui.ts";

const WEIGHT = { name: "体重", fields: [{ name: "体重", type: "number", unit: "kg" }], view: "line" };

function setup(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  const store = new Store(join(folder, "test.db"));
  t.after(() => {
    store.db.close();
    rmSync(folder, { recursive: true });
  });
  const ask = async () => ({ ok: true as const });
  const trackers = new Trackers({
    store,
    declarations: [trackerCreate, trackerAdd, trackerRead] as ToolDeclaration[],
    ask,
    post: () => {},
    showWidgets: () => {},
    pin: () => {},
  });
  const options = {
    catalog: new ToolCatalog([trackers, new UiSource(store, [uiShow] as ToolDeclaration[], ask)], "android"),
    log: { start: () => {}, end: () => {} },
    validate: () => undefined,
  };
  return { store, options, call: (tool: string, input: unknown) => runTool(options, tool, input) };
}

test("a tracker is shown when it is made, filled or read, and when the Herder shows it", async (t) => {
  const { store, call } = setup(t);
  const made = await call("tracker.create", WEIGHT);
  const id = store.trackers()[0]?.id ?? "";
  const shows = { kind: "tracker", id };
  assert.deepEqual(made.shows, shows);
  assert.deepEqual((await call("tracker.add", { tracker: id, values: { 体重: 73.5 } })).shows, shows);
  assert.deepEqual((await call("tracker.read", { tracker: id })).shows, shows);
  assert.deepEqual((await call("ui.show", { kind: "tracker", id })).shows, shows);
});

test("a thing that does not exist, or a kind nobody knows, is not shown", async (t) => {
  const { store, call } = setup(t);
  await call("tracker.create", WEIGHT);
  const id = store.trackers()[0]?.id ?? "";
  for (const input of [{ kind: "tracker", id: "none" }, { kind: "page", id }]) {
    const result = await call("ui.show", input);
    assert.deepEqual([result.state, result.shows], ["refused", undefined]);
  }
});

test("what is shown is saved with the message, and the model gets only the words", async (t) => {
  const { store, options } = setup(t);
  const id = store.addTracker(WEIGHT as Parameters<Store["addTracker"]>[0]);
  const tool = agentTools(options, () => options.log).find(({ name }) => name === "ui_show");
  const input = { kind: "tracker", id };
  const { content, details } = (await tool?.execute("call", input)) ?? assert.fail();
  assert.deepEqual(content, [{ type: "text", text: "done: The owner sees it in the chat now" }]);

  const conversation = store.createConversation();
  const call = { type: "toolCall", id: "call", name: "ui_show", arguments: input };
  store.addMessage(conversation, { role: "assistant", content: [call], stopReason: "toolUse", timestamp: 1 } as unknown as ChatMessage);
  store.addMessage(conversation, { role: "toolResult", toolCallId: "call", toolName: "ui_show", content, details, isError: false, timestamp: 2 } as ChatMessage);
  const [view] = messageViews(store.messages(conversation), (id) => id);
  assert(view?.kind === "tool");
  assert.deepEqual([view.tool, view.state, view.shows], ["ui.show", "done", { kind: "tracker", id }]);
});
