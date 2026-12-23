import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { parseFormula } from "../src/formula.ts";
import type { PageEvent, WidgetView } from "../src/page.ts";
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
  const widgets: WidgetView[][] = [];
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

test("a formula is arithmetic with the fields and nothing else", () => {
  const of = (text: string) => parseFormula(text).calculate({ a: 100, b: 0, 体重: 73.2 });
  assert.equal(of("{体重} / (1.77 * 1.77)"), 23.36);
  assert.deepEqual([of("1 + 2 * 3"), of("10 - 2 - 3"), of("-(1 + 2) * {a}"), of("8 / 2 / 2")], [7, 5, -300, 2]);
  assert.deepEqual([of("{a} / {b}"), of("{none} + 1")], [undefined, undefined]);
  for (const text of ["", "1 +", "(1", "1 2", "a", "{a} ** 2", "{a}.constructor", "process.exit()", "{}", "1;2", "1".repeat(201)]) {
    assert.throws(() => parseFormula(text), text);
  }
});

test("a tracker gets a calculated field: old entries have it, and nobody records it", async (t) => {
  const { call, command, events, questions, store, widgets } = setup(t);
  await call("tracker.create", WEIGHT);
  const tracker = store().trackers()[0]?.id ?? "";
  await call("tracker.add", { tracker, values: { 体重: 73.2 }, at: "2026-12-01T08:00" });
  const bmi = (height: string) => ({ name: "BMI", type: "number", formula: `{体重} / (${height} * ${height})` });
  assert.match(await call("tracker.update", { tracker, add: [bmi("1.77")] }), /^Changed/);
  assert.equal(questions.at(-1), "体重\n+ BMI（自动计算：{体重} / (1.77 * 1.77)）");
  assert.equal(await call("tracker.read", { tracker }), "2026-12-01T08:00 体重: 73.2 kg, BMI: 23.36");
  assert.deepEqual(widgets.at(-1)?.[0]?.latest?.values, { 体重: 73.2, BMI: 23.36 });
  command({ name: "tracker.open", id: tracker });
  const last = events.at(-1);
  assert(last?.type === "entries");
  assert.equal(last.entries[0]?.values.BMI, 23.36);
  assert.match(await call("tracker.add", { tracker, values: { 体重: 73, BMI: 23 } }), /^refused: "BMI" is calculated/);
  assert.deepEqual(store().entries(tracker, { limit: 9 }).map(({ values }) => values), [{ 体重: 73.2 }]);

  await call("tracker.update", { tracker, add: [bmi("2")] });
  assert.match(await call("tracker.read", { tracker }), /BMI: 18.3$/);
  await call("tracker.update", { tracker, remove: ["BMI"], name: "我的体重" });
  assert.equal(questions.at(-1), "体重 → 我的体重\n− BMI");
  assert.deepEqual(store().trackers().map(({ name, fields }) => [name, fields.length]), [["我的体重", 2]]);
});

test("a change that would lose entries or cannot be calculated is refused without a question", async (t) => {
  const { call, questions, store } = setup(t);
  await call("tracker.create", WEIGHT);
  const tracker = store().trackers()[0]?.id ?? "";
  const before = store().trackers();
  questions.length = 0;
  const number = { name: "x", type: "number" };
  const bad = [
    {},
    { remove: ["体重"] },
    { add: [{ name: "体重", type: "number" }] },
    { add: [{ name: "体重", type: "number", formula: "1 + 1" }] },
    { add: [{ ...number, formula: "{备注} * 2" }] },
    { add: [{ ...number, formula: "{x} * 2" }] },
    { add: [{ ...number, formula: "alert(1)" }] },
    { add: [{ name: "x", type: "text", formula: "{体重}" }] },
    { add: Array.from({ length: 7 }, (_, index) => ({ name: `n${index}`, type: "text" })) },
  ];
  for (const change of bad) assert.match(await call("tracker.update", { tracker, ...change }), /^refused/, JSON.stringify(change));
  assert.deepEqual([questions, store().trackers()], [[], before]);
});

const WATER = { name: "喝水", fields: [{ name: "量", type: "number", unit: "ml" }], view: "goal", goal: 2000, quick: [200, 300] };

test("a goal adds up the amounts of each day", async (t) => {
  const { call, events, questions, store } = setup(t);
  await call("tracker.create", WATER);
  assert.equal(questions[0], "喝水\n· 量（数字，ml）\n每天目标 2000 ml");
  const tracker = store().trackers()[0]?.id ?? "";
  const shown = () => {
    const last = events.findLast((event) => event.type === "trackers");
    return last?.type === "trackers" ? last.items[0]?.days : undefined;
  };
  const day = (hour: number, minute: number, back = 0) => {
    const at = new Date();
    at.setDate(at.getDate() - back);
    return at.setHours(hour, minute, 0, 0);
  };
  const key = (back: number) => {
    const at = new Date(day(12, 0, back));
    return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  };
  store().addEntry(tracker, day(0, 0), { 量: 0.1 });
  store().addEntry(tracker, day(23, 59), { 量: 0.2 });
  store().addEntry(tracker, day(23, 59, 1), { 量: 500 });
  await call("tracker.update", { tracker, goal: 1500 });
  assert.equal(questions.at(-1), "喝水\n改成每天目标 1500 ml");
  assert.deepEqual(shown(), { [key(0)]: 0.3, [key(1)]: 500 });
  assert.deepEqual(store().trackers()[0]?.quick, [200, 300]);
});

test("a chart becomes a goal and back, and its entries stay", async (t) => {
  const { call, questions, store } = setup(t);
  await call("tracker.create", { ...WATER, view: "line", goal: undefined, quick: undefined });
  const tracker = store().trackers()[0]?.id ?? "";
  await call("tracker.add", { tracker, values: { 量: 300 } });
  await call("tracker.update", { tracker, view: "goal", goal: 2000, quick: [250], color: "teal" });
  assert.equal(questions.at(-1), "喝水\n改成每天目标 2000 ml\n快捷数量：250\n颜色：青");
  assert.deepEqual([store().trackers()[0]?.goal, store().trackers()[0]?.color], [2000, "teal"]);
  await call("tracker.update", { tracker, view: "line" });
  const { goal, quick, view } = store().trackers()[0] ?? assert.fail();
  assert.deepEqual([goal, quick, view, store().entries(tracker, { limit: 9 }).length], [undefined, undefined, "line", 1]);
});

test("a view without what it needs is refused without a question", async (t) => {
  const { call, questions, store } = setup(t);
  const text = [{ name: "t", type: "text" }];
  const bad = [
    { ...WATER, goal: undefined },
    { ...WATER, goal: 0 },
    { ...WATER, quick: [1, 2, 3, 4] },
    { ...WATER, quick: [-1] },
    { ...WATER, fields: text },
    { name: "x", fields: text, view: "streak" },
  ];
  for (const input of bad) assert.match(await call("tracker.create", input), /^refused/, JSON.stringify(input));
  assert.deepEqual([questions, store().trackers()], [[], []]);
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
  assert.equal(widgets.at(-1)?.some((item) => "recent" in item || "days" in item), false);
  command({ name: "tracker.delete", id: trackerId });
  assert.deepEqual(widgets.at(-1), []);
  assert.throws(() => record({ id: "three", trackerId, at: 3_000, values: { 体重: 73 } }), /no tracker/);
});

test("a total adds up each day and needs a number", async (t) => {
  const { call, events, store } = setup(t);
  const fields = [{ name: "金额", type: "number", unit: "元" }];
  assert.match(await call("tracker.create", { name: "支出", fields: [{ name: "备注", type: "text" }], view: "total" }), /^refused: A total needs a number/);
  await call("tracker.create", { name: "支出", fields, view: "total" });
  const tracker = store().trackers()[0]?.id;
  await call("tracker.add", { tracker, values: { 金额: 0.1 }, at: "2026-12-20T08:00" });
  await call("tracker.add", { tracker, values: { 金额: 0.2 }, at: "2026-12-20T09:00" });
  const last = events.findLast((event) => event.type === "trackers");
  assert.deepEqual(last?.items[0]?.days, { "2026-12-20": 0.3 });
});
