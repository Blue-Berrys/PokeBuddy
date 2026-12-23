import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { MessageSource, PageEvent, SourceState, TrackerField, TrackerShape } from "../src/page.ts";
import { parsePattern } from "../src/pattern.ts";
import { Store } from "../src/store.ts";
import { hideNumbers, type Message, promptWatches, Watches } from "../src/watches.ts";

const FIELDS: TrackerField[] = [
  { name: "金额", type: "number", unit: "元" },
  { name: "商户", type: "text" },
  { name: "完成", type: "check" },
  { name: "两倍", type: "number", formula: "{金额} * 2" },
];
const SPENDING: TrackerShape = { name: "支出", fields: FIELDS, view: "total" };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const match = (pattern: string, text: string) => parsePattern(pattern, FIELDS).match(text);

test("a pattern finds the values of its fields", () => {
  const bank = "【工商银行】您尾号1234卡12月20日09:30消费人民币1,234.50元，余额88.10元。";
  assert.deepEqual(match("消费*{金额}元", bank), { 金额: 1234.5 });
  assert.deepEqual(match("在{商户}消费{金额}元", "您在 星巴克 消费３２．５元"), { 商户: "星巴克", 金额: 32.5 });
  assert.deepEqual(match("付款给{商户}", "付款给 全家便利店"), { 商户: "全家便利店" });
  // The part of a longer number is not a number, but one after a comma is.
  assert.deepEqual(match("尾号*,{金额}元", "尾号1234，32.50元"), { 金额: 32.5 });
  assert.equal(match("消费{金额}元", "消费约50元"), undefined);
  assert.equal(match("消费*{金额}美元", bank), undefined);
});

test("a pattern that fits everything or a field that cannot be filled is refused", () => {
  for (const pattern of ["{金额}", "*{金额}*", "，{金额}元", "消费{没有}元", "消费{两倍}元", "消费{完成}元", "消费{商户}{金额}元", "消费*{商户}元", "消费{金额}或{金额}元"]) {
    assert.throws(() => parsePattern(pattern, FIELDS), pattern);
  }
});

test("a hostile message does not keep the app busy", () => {
  const pattern = "aa*aa*aa*aa*aa*aa*aa*{金额}zz";
  const start = performance.now();
  assert.equal(match(pattern, "a1".repeat(500) + "aa".repeat(500)), undefined);
  assert.equal(match(pattern, "a".repeat(1_000)), undefined);
  assert.ok(performance.now() - start < 1_000);
});

test("the model sees the form of a message, without numbers and links", () => {
  assert.equal(hideNumbers("尾号1234消费３２.50元 https://bank.example/a?id=9 查看"), "尾号0000消费00.00元 [link] 查看");
});

function setup(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  const store = new Store(join(folder, "test.db"));
  t.after(() => {
    store.db.close();
    rmSync(folder, { recursive: true });
  });
  const tracker = store.addTracker(SPENDING);
  const sources: Record<MessageSource, SourceState> = {
    sms: { on: false, allowed: true, last: 0 },
    notification: { on: false, allowed: true, last: 0 },
  };
  const phone = { inbox: [] as Message[], agrees: true, asked: 0, apps: [] as string[], shown: 0 };
  const questions: string[] = [];
  const events: PageEvent[] = [];
  const watches = new Watches({
    store,
    declarations: [],
    ask: async (_call, question) => {
      questions.push(question);
      return phone.agrees ? { ok: true } : { ok: false, reason: "The owner refused" };
    },
    post: (event) => events.push(event),
    trackersChanged: () => {
      phone.shown = store.entries(tracker, { limit: 100 }).length;
    },
    sources: async () => structuredClone(sources),
    setSource: async (source, on) => {
      phone.asked += 1;
      if (on && !phone.agrees) throw new Error("The owner refused");
      sources[source].on = on;
    },
    messages: async (source, since, app) =>
      phone.inbox.filter((message) => message.source === source && message.at >= since && (source === "sms" || message.from === app)).toSorted((a, b) => b.at - a.at),
    setApps: (apps) => {
      phone.apps = apps;
    },
  });
  let calls = 0;
  return {
    store,
    tracker,
    sources,
    phone,
    questions,
    events,
    watches,
    entries: () => store.entries(tracker, { limit: 100 }),
    call: async (tool: string, input: unknown): Promise<string> => {
      const call = { id: String(calls++), tool, input };
      const prepared = await watches.prepare(call);
      return prepared.ok ? (await watches.run(call)).text : `refused: ${prepared.reason}`;
    },
  };
}

const sms = (text: string, at = Date.now(), from = "95588"): Message => ({ source: "sms", from, text, at });
const alipay = (text: string, at = Date.now()): Message => ({ source: "notification", from: "com.eg.android.AlipayGphone", text, at });

test("a text message fills the tracker, and the entry names its sender", async (t) => {
  const { call, tracker, watches, entries, questions, phone, store } = setup(t);
  phone.inbox = [sms("尾号1234消费10.00元", Date.now() - 2 * DAY), sms("尾号1234消费20.00元", Date.now() - 40 * DAY)];
  assert.match(await call("watch.create", { tracker, source: "sms", from: "95588", patterns: ["消费{金额}元"], past_days: 7 }), /2 text messages of the last 90 days fit, and 1 were recorded/);
  assert.match(questions[0] ?? "", /^支出\n短信，号码含 95588\n· 消费\{金额\}元\n\n最近 90 天有 2 条符合/);
  assert.match(questions[0] ?? "", /同时记下最近 7 天的 1 条/);
  assert.equal(phone.shown, 1);
  watches.receive(sms("尾号1234消费32.50元"));
  assert.equal(phone.shown, 2);
  watches.receive(sms("尾号1234消费99元", Date.now(), "10086"));
  assert.deepEqual(entries().map(({ values, origin }) => [values, origin]), [
    [{ 金额: 32.5 }, { source: "sms", from: "95588" }],
    [{ 金额: 10 }, { source: "sms", from: "95588" }],
  ]);
  assert.match(promptWatches(store), /fills 支出 from sms of 95588: 消费\{金额\}元/);
  // Neither the words nor the sender's text are in the database.
  assert.doesNotMatch(JSON.stringify(store.db.prepare("SELECT * FROM captures").all()), /尾号/);
});

test("nothing is read before the owner turned the source on", async (t) => {
  const { call, tracker, phone, questions, store } = setup(t);
  phone.agrees = false;
  phone.inbox = [sms("消费1元")];
  assert.equal(await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"] }), "refused: The owner refused");
  assert.equal(await call("watch.examples", { source: "sms", words: "消费" }), "refused: The owner refused");
  assert.deepEqual(questions, []);
  assert.deepEqual(store.watches(), []);
});

test("the system's no is no yes", async (t) => {
  const { call, tracker, sources, store } = setup(t);
  sources.sms.allowed = false;
  assert.match(await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"] }), /^refused: The system does not let/);
  assert.deepEqual(store.watches(), []);
});

test("the model gets only the examples the owner saw", async (t) => {
  const { call, questions, phone } = setup(t);
  phone.inbox = [sms("尾号1234消费10.00元"), sms("尾号5678消费20.00元"), sms("你好 1")];
  const answer = await call("watch.examples", { source: "sms", words: "尾号 消费" });
  assert.match(answer, /95588: 尾号0000消费00\.00元$/);
  assert.match(questions[0] ?? "", /95588: 尾号0000消费00\.00元$/);
  assert.match(await call("watch.examples", { source: "sms" }), /^refused: Give words/);
  assert.match(await call("watch.examples", { source: "notification", words: "付款" }), /^refused: Give the package/);
  phone.agrees = false;
  assert.equal(await call("watch.examples", { source: "sms", words: "消费" }), "refused: The owner refused");
});

test("one payment that two senders report is one entry, two equal payments are two", async (t) => {
  const { call, tracker, watches, entries, phone } = setup(t);
  await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"] });
  await call("watch.create", { tracker, source: "notification", from: "com.eg.android.AlipayGphone", patterns: ["付款{金额}元"] });
  assert.deepEqual(phone.apps, ["com.eg.android.AlipayGphone"]);
  const now = Date.now() + 1_000;
  watches.receive(sms("09:30消费5元", now));
  watches.receive(alipay("付款5元", now + 2_000));
  assert.equal(entries().length, 1);
  watches.receive(sms("09:31消费5元", now + MINUTE));
  watches.receive(alipay("付款5元", now + MINUTE + 2_000));
  assert.equal(entries().length, 2);
  // Much later it is another one.
  watches.receive(alipay("付款5元", now + 10 * MINUTE));
  assert.equal(entries().length, 3);
});

test("a message counts once, also after its entry was deleted", async (t) => {
  const { call, tracker, watches, entries, store, phone } = setup(t);
  await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"] });
  const message = sms("消费5元", Date.now() + 1_000);
  phone.inbox = [message];
  watches.receive(message);
  await watches.catchUp();
  assert.equal(entries().length, 1);
  store.deleteEntry(entries()[0]?.id ?? "");
  await watches.catchUp();
  assert.equal(entries().length, 0);
});

test("missed text messages are recorded later, but not those from a pause", async (t) => {
  const { call, tracker, watches, entries, phone, store } = setup(t);
  await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"] });
  phone.inbox = [sms("消费5元", Date.now() + 1_000)];
  await watches.catchUp();
  assert.equal(entries().length, 1);
  const id = store.watches()[0]?.id ?? "";
  await watches.command({ name: "watch.on", id, on: false });
  watches.receive(sms("消费6元", Date.now() + 1_000));
  assert.equal(entries().length, 1);
  phone.inbox = [sms("消费7元", Date.now() - 1_000)];
  await watches.command({ name: "watch.on", id, on: true });
  await watches.catchUp();
  assert.equal(entries().length, 1);
});

test("a watch can be replaced, breaks with its tracker, and goes with it", async (t) => {
  const { call, tracker, watches, events, store, entries } = setup(t);
  await call("watch.create", { tracker, source: "sms", patterns: ["没有{金额}元"] });
  const replaces = store.watches()[0]?.id;
  await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"], set: { 商户: "未知" }, replaces });
  assert.equal(store.watches().length, 1);
  watches.receive(sms("消费5元", Date.now() + 1_000));
  assert.deepEqual(entries()[0]?.values, { 金额: 5, 商户: "未知" });
  assert.match(await call("watch.create", { tracker, source: "sms", patterns: ["消费{金额}元"], set: { 金额: 1 } }), /^refused: "金额" is both/);
  store.updateTracker(tracker, { ...SPENDING, fields: [{ name: "数量", type: "number" }] });
  watches.receive(sms("消费8元", Date.now() + 1_000));
  assert.equal(entries().length, 1);
  await watches.changed();
  const last = events.at(-1);
  assert.equal(last?.type === "watches" && last.items[0]?.broken, true);
  store.deleteTracker(tracker);
  assert.deepEqual(store.watches(), []);
});
