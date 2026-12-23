import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type TestContext, test } from "node:test";
import { reviewMemories } from "../src/memory-review.ts";
import { hasSecret, memoryProblem, search } from "../src/memory-rules.ts";
import { Store } from "../src/store.ts";

function open(t: TestContext): Store {
  const store = new Store(":memory:");
  t.after(() => store.db.close());
  return store;
}

/** A conversation long enough for a review. */
function talk(store: Store, ...words: string[]): string {
  const id = store.newestConversation() ?? store.createConversation();
  const filler = Array.from({ length: 10 }, (_, index) => `message ${index}`);
  for (const content of [...words, ...filler]) store.addMessage(id, { role: "user", content, timestamp: 1 });
  return id;
}

const answer = (...changes: (object | null)[]) => async () => `Here it is:\n${JSON.stringify({ changes })}`;
const texts = (store: Store) => store.memories().map(({ text }) => text);
const add = (text: string, evidence = text) => ({ action: "add" as const, kind: "owner" as const, text, evidence });

test("only what the owner said and settled is kept", () => {
  const typed = ["我喜欢喝茶", "我是不是喜欢咖啡？", "如果下雨我就不去", "以后都用公制", "今天用公制"];
  const problem = (evidence: string, kind: "owner" | "decision" = "owner") => memoryProblem(kind, "x", evidence, typed);
  assert.equal(problem("喜欢喝茶"), undefined);
  assert.match(problem("我喜欢咖啡") ?? "", /own words/);
  assert.match(problem(" ") ?? "", /own words/);
  assert.match(problem("我是不是喜欢咖啡？") ?? "", /question/);
  assert.match(problem("如果下雨我就不去") ?? "", /question/);
  assert.equal(problem("以后都用公制", "decision"), undefined);
  assert.match(problem("今天用公制", "decision") ?? "", /settle/);
});

test("secrets are found, and ordinary words about them are not", () => {
  for (const text of ["密码是 hunter22", "我的wifi密码：abc12345", "验证码 482913", "api key: a1b2c3d4", "sk-abcdefghijklmnop1234", "my password is hunter22"]) {
    assert(hasSecret(text), text);
  }
  for (const text of ["我用密码管理器", "He forgot his password", "生日是 1990-01-02", "电话 13800138000"]) assert(!hasSecret(text), text);
});

test("search finds Chinese without spaces and puts the best first", () => {
  const items = ["我喜欢跑步", "我喜欢喝茶", "Lives in Berlin", "女儿叫小雨"].map((text) => ({ text }));
  const found = (query: string) => search(items, query).map(({ text }) => text);
  assert.deepEqual(found("喜欢喝什么茶"), ["我喜欢喝茶", "我喜欢跑步"]);
  assert.deepEqual(found("berlin 小雨"), ["Lives in Berlin", "女儿叫小雨"]);
  assert.deepEqual(found("天气"), []);
});

test("a database from before kinds keeps its memories", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  const path = join(dir, "test.db");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE memories (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, text TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    INSERT INTO memories VALUES ('a', 'd', 'likes tea', 1, 2)`);
  old.close();
  const store = new Store(path);
  t.after(() => {
    store.db.close();
    rmSync(dir, { recursive: true });
  });
  assert.deepEqual({ ...store.memory("a") }, { id: "a", kind: "owner", text: "likes tea", evidence: "", updatedAt: 2 });
});

test("changes are taken back one batch at a time, but not what the owner deleted", (t) => {
  const store = open(t);
  const [tea = "", run = ""] = store.changeMemories([add("tea"), add("run")]);
  store.changeMemories([{ action: "replace", id: tea, text: "coffee", evidence: "e" }, { action: "remove", id: run }]);
  assert.deepEqual(texts(store), ["coffee"]);
  store.undoMemory();
  assert.deepEqual(texts(store).sort(), ["run", "tea"]);
  store.forgetMemory(tea);
  store.undoMemory();
  assert.deepEqual([texts(store), store.canUndoMemory()], [[], false]);
  assert.throws(() => store.changeMemories([add("half"), { action: "remove", id: "none" }]));
  assert.deepEqual([texts(store), store.canUndoMemory()], [[], false]);
});

test("a review keeps what was missed and drops what fails a check", async (t) => {
  const store = open(t);
  const [tea = "", rule = ""] = store.changeMemories([add("likes tea"), { ...add("metric"), kind: "decision" }]);
  talk(store, "I live in Berlin", "no more tea for me", "my password is hunter22");
  let prompt = "";
  const changed = await reviewMemories(store, async (_system, words) => {
    prompt = words;
    return answer(
      { action: "add", kind: "profile", text: "Lives in Berlin", evidence: "I live in Berlin" },
      { action: "add", kind: "profile", text: "lives in berlin.", evidence: "I live in Berlin" },
      { action: "add", kind: "owner", text: "Likes cats", evidence: "I like cats" },
      { action: "add", kind: "decision", text: "No tea", evidence: "no more tea for me" },
      { action: "remove", id: rule, evidence: "no more tea for me" },
      { action: "remove", id: tea, evidence: "no more tea for me" },
      null,
    )();
  });
  assert.equal(changed, true);
  assert.deepEqual(texts(store).sort(), ["Lives in Berlin", "metric"]);
  assert.match(prompt, /likes tea/);
  assert.doesNotMatch(prompt, /hunter22/);
  assert.equal(await reviewMemories(store, () => assert.fail("nothing is unread")), false);
});

test("a review that fails reads the same part again; one that is off sends nothing", async (t) => {
  const store = open(t);
  talk(store, "I live in Berlin");
  await assert.rejects(reviewMemories(store, async () => "sorry"));
  store.setMeta("memory.review", "off");
  assert.equal(await reviewMemories(store, () => assert.fail("reviews are off")), false);
  store.setMeta("memory.review", "on");
  await reviewMemories(store, answer({ action: "add", kind: "profile", text: "Lives in Berlin", evidence: "I live in Berlin" }));
  assert.deepEqual(texts(store), ["Lives in Berlin"]);
});

test("a short talk waits, and a cleared conversation starts from its beginning", async (t) => {
  const store = open(t);
  store.addMessage(store.createConversation(), { role: "user", content: "hi", timestamp: 1 });
  assert.equal(await reviewMemories(store, () => assert.fail("too short")), false);
  talk(store);
  await reviewMemories(store, answer());
  store.deleteConversations();
  talk(store, "I live in Berlin");
  await reviewMemories(store, answer({ action: "add", kind: "profile", text: "Lives in Berlin", evidence: "I live in Berlin" }));
  assert.deepEqual(texts(store), ["Lives in Berlin"]);
});
