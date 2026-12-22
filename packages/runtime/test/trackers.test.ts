import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { PageEvent, TrackerView } from "../src/page.ts";
import { Store } from "../src/store.ts";
import { Trackers } from "../src/trackers.ts";

const WEIGHT = { name: " 体重 ", fields: [{ name: "体重", type: "number", unit: "kg" }, { name: "备注", type: "text" }], view: "line" };

function setup(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  let store = new Store(join(folder, "test.db"));
  t.after(() => {
    store.db.close();
    rmSync(folder, { recursive: true });
  });
  const events: PageEvent[] = [];
  const questions: string[] = [];
  const widgets: TrackerView[][] = [];
  const open = () =>
    new Trackers({
      store,
      declarations: [],
      ask: async (_call, question) => {
        questions.push(question);
        return { ok: true };
      },
      post: (event) => events.push(event),
      showWidgets: (items) => widgets.push(items),
      pin: () => {},
    });
  let trackers = open();
  return {
    questions,
    events,
    widgets,
    record: (...args: Parameters<Trackers["record"]>) => trackers.record(...args),
    store: () => store,
    command: (...args: Parameters<Trackers["command"]>) => trackers.command(...args),
    restart: () => {
      store.db.close();
      store = new Store(join(folder, "test.db"));
      trackers = open();
    },
    /** As the pipeline does it. Returns the refusal or the outcome. */
    call: async (tool: string, input: unknown): Promise<string> => {
      const call = { id: "1", tool, input };
      const prepared = await trackers.prepare(call);
      return prepared.ok ? (await trackers.run(call)).text : `refused: ${prepared.reason}`;
    },
  };
}

test("a tracker is made after a question, filled, and read after a restart", async (t) => {
  const { call, questions, store, restart } = setup(t);
  await call("tracker.create", WEIGHT);
  assert.equal(questions[0], "体重\n· 体重（数字，kg）\n· 备注（文字）");
  const tracker = store().trackers()[0]?.id;
  await call("tracker.add", { tracker, values: { 体重: 73 }, at: "2026-12-01T08:00" });
  await call("tracker.add", { tracker, values: { 体重: 72.5, 备注: "after a run" }, at: "2026-12-20T08:00" });
  restart();
  assert.equal(await call("tracker.read", { tracker }), "2026-12-20T08:00 体重: 72.5 kg, 备注: after a run\n2026-12-01T08:00 体重: 73 kg");
  assert.equal(await call("tracker.read", { tracker, from: "2026-12-02T00:00", to: "2026-12-31T00:00" }), "2026-12-20T08:00 体重: 72.5 kg, 备注: after a run");
});

test("reading up to a minute includes what was recorded within it", async (t) => {
  const { call, store } = setup(t);
  await call("tracker.create", WEIGHT);
  const tracker = store().trackers()[0]?.id ?? "";
  store().addEntry(tracker, new Date("2026-12-23T00:05:33").getTime(), { 体重: 72.5 });
  store().addEntry(tracker, new Date("2026-12-23T00:06:00").getTime(), { 体重: 72 });
  assert.equal(await call("tracker.read", { tracker, to: "2026-12-23T00:05" }), "2026-12-23T00:05 体重: 72.5 kg");
});

test("the Herder reads nothing while the owner has reading off, but may still add", async (t) => {
  const { call, command, questions, store } = setup(t);
  await call("tracker.create", WEIGHT);
  const tracker = store().trackers()[0]?.id ?? "";
  command({ name: "tracker.readable", id: tracker, on: false });
  questions.length = 0;
  assert.match(await call("tracker.read", { tracker }), /^refused: The owner does not let you/);
  assert.deepEqual(questions, []);
  assert.equal(await call("tracker.add", { tracker, values: { 体重: 73 } }), "Added to 体重");
});

test("values that do not fit the fields are refused without a question", async (t) => {
  const { call, questions, store } = setup(t);
  await call("tracker.create", { name: "x", fields: [{ name: "n", type: "number" }, { name: "t", type: "text" }, { name: "c", type: "check" }, { name: "d", type: "date" }], view: "list" });
  const tracker = store().trackers()[0]?.id;
  questions.length = 0;
  const bad = [{}, { n: "73" }, { n: Number.NaN }, { t: " " }, { c: "yes" }, { d: "2026-02-30" }, { other: 1 }];
  for (const values of bad) assert.match(await call("tracker.add", { tracker, values }), /^refused/);
  assert.match(await call("tracker.add", { tracker, values: { n: 1 }, at: "2026-02-30T08:00" }), /^refused/);
  assert.match(await call("tracker.add", { tracker: "none", values: { n: 1 } }), /^refused/);
  assert.deepEqual([questions, store().entries(tracker ?? "", { limit: 9 })], [[], []]);
  assert.equal(await call("tracker.add", { tracker, values: { n: 0, t: "a", c: false, d: "2028-02-29" } }), "Added to x");
});

test("a tracker with unclear fields is not made", async (t) => {
  const { call, store } = setup(t);
  const field = { name: "a", type: "text" };
  for (const change of [{ fields: [field, { ...field, name: "a " }] }, { fields: [field] }, { name: " " }]) {
    assert.match(await call("tracker.create", { ...WEIGHT, ...change }), /^refused/);
  }
  assert.equal(store().trackers().length, 0);
});

test("the owner records, corrects and deletes, and the open page follows the Herder", async (t) => {
  const { call, command, events, store } = setup(t);
  await call("tracker.create", WEIGHT);
  const trackerId = store().trackers()[0]?.id ?? "";
  const shown = () => {
    const last = events.findLast((event) => event.type === "entries");
    return last?.type === "entries" ? last.entries.map(({ at, values }) => [at, values.体重]) : undefined;
  };
  command({ name: "tracker.open", id: trackerId });
  command({ name: "entry.save", trackerId, id: null, at: 1_000, values: { 体重: 73 } });
  const id = store().entries(trackerId, { limit: 1 })[0]?.id ?? "";
  command({ name: "entry.save", trackerId, id, at: 2_000, values: { 体重: 72 } });
  assert.deepEqual(shown(), [[2_000, 72]]);
  await call("tracker.add", { tracker: trackerId, values: { 体重: 71 } });
  assert.equal(shown()?.length, 2);
  command({ name: "entry.delete", id });
  assert.equal(shown()?.length, 1);
  command({ name: "tracker.delete", id: trackerId });
  assert.deepEqual([store().trackers().length, store().entries(trackerId, { limit: 9 }).length], [0, 0]);
});

test("an entry from a widget is saved once however often it is sent, and the widgets follow", async (t) => {
  const { call, command, record, store, widgets } = setup(t);
  await call("tracker.create", WEIGHT);
  const trackerId = store().trackers()[0]?.id ?? "";
  const latest = () => widgets.at(-1)?.[0]?.latest?.values;
  record({ id: "one", trackerId, at: 1_000, values: { 体重: 73 } });
  record({ id: "one", trackerId, at: 2_000, values: { 体重: 72 } });
  assert.deepEqual(store().entries(trackerId, { limit: 9 }), [{ id: "one", at: 2_000, values: { 体重: 72 } }]);
  assert.deepEqual(latest(), { 体重: 72 });
  assert.throws(() => record({ id: "two", trackerId, at: 3_000, values: { 体重: "73" } }), /not a number/);
  await call("tracker.add", { tracker: trackerId, values: { 体重: 71 } });
  assert.deepEqual(latest(), { 体重: 71 });
  command({ name: "tracker.delete", id: trackerId });
  assert.deepEqual(widgets.at(-1), []);
  assert.throws(() => record({ id: "three", trackerId, at: 3_000, values: { 体重: 73 } }), /no tracker/);
});
