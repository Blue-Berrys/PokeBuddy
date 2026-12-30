import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { Devices, memoryStorage } from "@agentherd/devices";
import { startServer } from "@agentherd/sync-server/node";
import { ComputerSource } from "../src/computers.ts";
import { PhoneDevices } from "../src/devices.ts";
import type { DevicesView, PageEvent, TasksView } from "../src/page.ts";
import { Store } from "../src/store.ts";

const PASSWORD = "correct horse battery";

async function until(what: string, ok: () => boolean): Promise<void> {
  for (let tries = 0; !ok(); tries++) {
    if (tries > 400) throw new Error(`Waited too long: ${what}`);
    await sleep(25);
  }
}

test("the phone joins with a link, comes back with its saved keys, and leaves", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  const server = await startServer({ data: join(dir, "server"), port: 0, matches: async (password) => password === PASSWORD });
  const secrets = new Map<string, string>();
  const heard: string[] = [];
  const commands: Record<string, unknown>[] = [];
  const phoneCan: unknown[] = [];
  const computer = new Devices({
    storage: memoryStorage(),
    secrets: { get: (name) => secrets.get(name), set: (name, value) => void secrets.set(name, value), delete: (name) => void secrets.delete(name) },
    about: () => ({ name: "Desk", system: "Windows", version: "1", type: "computer" }),
    changed: () => {},
    audit: () => {},
    message: ({ kind, body }) => {
      heard.push(kind);
      if (kind === "task.command") commands.push(body);
    },
    abilities: (_device, said) => void phoneCan.push(said),
  });

  const events: PageEvent[] = [];
  const path = join(dir, "phone.db");
  let store = new Store(path);
  let vault: string | undefined;
  /** Whether the phone already counted as paired each time keys were saved. */
  const pairedAtSave: boolean[] = [];
  const open = () =>
    new PhoneDevices({
      store,
      about: { name: "Phone", system: "Android", version: "0.1.0" },
      keys: vault,
      saveKeys: (keys) => {
        vault = keys;
        pairedAtSave.push(store.meta("herd") !== undefined);
      },
      post: (event) => events.push(event),
      // As on an iPhone, which cannot sign.
      native: () => Promise.reject(new Error("This is not possible")),
    });
  const view = () => events.findLast((event) => event.type === "devices")?.devices as DevicesView;
  const tasks = () => events.findLast((event) => event.type === "tasks")?.tasks as TasksView;
  const state = (task: string, rev: number, more: object = {}) =>
    computer.send(computer.view().devices[0]?.id ?? "", "task.state", { task, rev, title: `Title ${task}`, project: "shop", agent: "pi", stage: "working", report: "", at: new Date().toISOString(), waits: [], ...more });
  const list = (allowed: boolean, ids: string[]) => computer.send(computer.view().devices[0]?.id ?? "", "task.list", { allowed, tasks: ids });
  const titles = () => tasks().tasks.map(({ id }) => id).sort();
  let phone = open();
  try {
    await phone.start();
    await computer.start();
    await computer.setServer(`http://127.0.0.1:${server.port}`, PASSWORD);
    await until("the computer is online", () => computer.view().state === "online");
    await computer.startPairing(PASSWORD);

    await phone.command({ name: "device.join", link: "https://example.com" });
    assert.deepEqual(events.at(-1), { type: "problem", problem: "bad-link", detail: "" });

    await phone.command({ name: "device.join", link: ` ${computer.view().pairing?.link}\n` });
    await until("both show digits", () => view().pairing?.step === "compare" && computer.view().pairing?.step === "compare");
    assert.equal(view().pairing?.digits, computer.view().pairing?.digits);
    assert.equal(view().state, "off");
    assert.equal(vault, undefined);

    await computer.confirmPairing(true);
    const bothOnline = () => view().devices[0]?.online === true && computer.view().devices[0]?.online === true;
    await until("both are online", bothOnline);
    assert.equal(computer.view().devices[0]?.name, "Phone");
    assert.equal(view().devices[0]?.name, "Desk");
    assert.equal(pairedAtSave[0], false);

    // The phone says what it understands, and asks a computer that has not said whether it shares.
    await until("the computer knows the phone", () => JSON.stringify(phoneCan.at(-1)) === '{"type":"phone","can":["tasks/1"]}');
    await phone.command({ name: "tasks" });
    assert.deepEqual(tasks().computers.map(({ name, allowed }) => [name, allowed]), [["Desk", null]]);
    await until("the computer is asked", () => heard.includes("task.wanted"));

    const wait = { itemId: "i1", title: "Run", text: "npm publish", until: 5, shown: "x", where: "channel" };
    state("a", 2, { stage: "needs-owner", waits: [wait, { text: "no id" }] });
    state("b", 1, { stage: "failed", refused: true });
    state("broken", 1, { stage: "dancing" });
    list(true, ["a", "b"]);
    await until("the tasks are there", () => tasks().computers[0]?.allowed === true);
    assert.deepEqual(titles(), ["a", "b"]);
    assert.deepEqual(tasks().tasks.find(({ id }) => id === "a")?.waits, [{ id: "i1", title: "Run", text: "npm publish", until: 5, shown: "x", where: "channel" }]);
    assert.deepEqual(tasks().tasks.map(({ id, refused }) => [id, refused]).sort(), [["a", undefined], ["b", true]]);
    // An older state does not replace a newer one, and an old end is not shown.
    state("a", 1, { title: "Old" });
    state("b", 2, { stage: "done", ended: { why: "" }, at: "2020-01-01T00:00:00.000Z" });
    await until("the old end is gone", () => titles().join() === "a");
    assert.equal(tasks().tasks[0]?.title, "Title a");

    // Every private part of the keys stays out of the database.
    const parts = JSON.stringify(JSON.parse(vault ?? "")).match(/"(?:d|key)":"[^"]+"/g) ?? [];
    assert.ok(parts.length > 0);
    const rows = JSON.stringify(["meta", "devices", "device_out", "device_in"].map((table) => store.db.prepare(`SELECT * FROM ${table}`).all()));
    for (const part of parts) assert.ok(!rows.includes(part.split('"')[3] as string));

    await phone.stop();
    store.db.close();
    store = new Store(path);
    phone = open();
    events.length = 0;
    await phone.start();
    await until("the phone is back", bothOnline);
    // The copy outlives a restart, and goes when the owner turns the switch off.
    await phone.command({ name: "tasks" });
    assert.deepEqual(titles(), ["a"]);
    // An update of the computer may have turned the switch off, so it is asked once more after a start.
    const wanted = () => heard.filter((kind) => kind === "task.wanted").length;
    await until("the computer is asked again", () => wanted() === 2);
    await phone.command({ name: "tasks" });
    list(false, []);
    await until("the switch is off", () => tasks().computers[0]?.allowed === false);
    assert.equal(wanted(), 2);
    assert.deepEqual(titles(), []);
    state("c", 1);
    list(true, ["c"]);
    await until("it is on again", () => titles().join() === "c");

    // Giving work: only to a folder the computer named, and only with words the owner typed.
    const answer = (body: Record<string, unknown>) => computer.send(computer.view().devices[0]?.id ?? "", "task.answer", body);
    const newest = () => tasks().commands[0];
    const conversation = store.createConversation();
    store.addMessage(conversation, { role: "user", content: "Fix the 401 in shop-api, please", timestamp: 1 });
    let asked = "";
    const source = new ComputerSource({
      store,
      declarations: [],
      devices: phone,
      ask: async (_call, question) => {
        asked = question;
        return { ok: true };
      },
    });
    const id = tasks().computers[0]?.id ?? "";
    const input = { computer: id, folder: "f1", title: "Fix 401", words: "Fix the 401 in shop-api" };
    const start = { id: "call", tool: "computer.start", input };
    assert.equal((await source.prepare(start)).ok, false);
    computer.send(computer.view().devices[0]?.id ?? "", "task.projects", { projects: [{ id: "p1", name: "shop-api", folders: [{ id: "f1", label: "code/shop-api" }] }] });
    await until("the folder is known", () => phone.place(id, "f1") !== undefined);
    assert.equal((await source.prepare({ ...start, input: { ...input, words: "Delete shop-api" } })).ok, false);
    assert.equal(asked, "");
    assert.deepEqual(await source.prepare(start), { ok: true });
    assert.equal(asked, "Fix 401\nDesk · code/shop-api\n\nFix the 401 in shop-api");

    // A known folder needs no question to the computer; an unknown one does.
    assert.deepEqual((await phone.find("SHOP")).places.map(({ folder }) => folder), ["f1"]);
    assert.equal(commands.length, 0);
    const search = phone.find("blog");
    await until("the computer searches", () => commands.at(-1)?.type === "find");
    answer({ id: commands.at(-1)?.id, state: "done", folders: [{ id: "f2", label: "code/blog" }] });
    assert.deepEqual((await search).places.map(({ folder, project }) => [folder, project]), [["f2", "blog"]]);

    const { shows } = await source.run(start);
    await until("the start arrives", () => commands.at(-1)?.type === "start");
    const sent = commands.at(-1) as Record<string, unknown>;
    assert.equal(shows?.id, sent.id);
    assert.deepEqual(Object.keys(sent).sort(), ["at", "folder", "id", "title", "type", "until", "words"]);
    assert.equal(Number(sent.until) - Number(sent.at), 86_400_000);
    assert.equal(newest()?.state, "waiting");

    // Sent again after a refusal: one entry stays, and an old task is found through it.
    answer({ id: sent.id, state: "refused", why: "no-agent" });
    await until("the refusal", () => newest()?.why === "no-agent");
    await phone.command({ name: "command.again", id: String(sent.id) });
    await until("the second try", () => commands.at(-1)?.replaces === sent.id);
    assert.deepEqual(tasks().commands.map(({ origin, state }) => [origin, state]), [[sent.id, "waiting"]]);
    answer({ id: commands.at(-1)?.id, state: "refused", why: "already", task: "c" });
    await until("the task is named", () => newest()?.task === "c");

    // A cancel that is too late does not hide that the task started.
    const late = (await source.run(start)).shows?.id ?? "";
    await until("another start", () => commands.at(-1)?.id === late);
    await phone.command({ name: "command.cancel", id: late });
    await until("the cancel arrives", () => commands.at(-1)?.type === "cancel");
    assert.equal(commands.at(-1)?.command, late);
    answer({ id: late, state: "done", task: "d" });
    await until("it has started", () => newest()?.state === "done");
    assert.equal(newest()?.cancelled, true);

    await phone.command({ name: "task.prompt", computer: id, task: "c", words: " And a test " });
    await until("more words arrive", () => commands.at(-1)?.type === "prompt");
    assert.equal(commands.at(-1)?.words, "And a test");
    // An answer names the text the owner saw, and a refusal says which approval it was for.
    await phone.command({ name: "task.approve", computer: id, task: "c", item: "i2", shown: "h", action: "deny" });
    await until("the answer arrives", () => commands.at(-1)?.type === "approve");
    const { id: approval, at: _at, ...said } = commands.at(-1) ?? {};
    assert.deepEqual(said, { type: "approve", task: "c", item: "i2", shown: "h", action: "deny" });
    answer({ id: approval, state: "refused", why: "changed", task: "c" });
    await until("the text has changed", () => newest()?.why === "changed");
    assert.equal(newest()?.item, "i2");
    await phone.command({ name: "task.stop", computer: id, task: "c", turn: 3 });
    await until("the stop arrives", () => commands.at(-1)?.type === "stop");
    assert.equal(commands.at(-1)?.turn, 3);
    // The phone believes a refusal, also when it missed that the switch was turned off.
    answer({ id: commands.at(-1)?.id, state: "refused", why: "not-allowed" });
    await until("the phone knows", () => tasks().computers[0]?.allowed === false);
    assert.equal(phone.canGive(), false);

    // After a day without an answer the owner is told.
    store.db.prepare("UPDATE computer_commands SET at = at - 86400001").run();
    await phone.command({ name: "tasks" });
    assert.deepEqual(tasks().commands.slice(0, 3).map(({ type, state }) => [type, state]), [["stop", "refused"], ["approve", "refused"], ["prompt", "expired"]]);

    // A phone that lost its keys says so and can still leave.
    await phone.stop();
    const saved = vault;
    vault = undefined;
    phone = open();
    await phone.start();
    await phone.command({ name: "devices" });
    assert.equal(view().problem, "no-keys");
    vault = saved;
    phone = open();
    await phone.start();
    await until("the phone is back again", bothOnline);

    await phone.command({ name: "device.leave" });
    assert.equal(view().state, "off");
    assert.equal(vault, undefined);
    await until("the tasks are forgotten", () => tasks().computers.length === 0 && tasks().tasks.length === 0 && tasks().commands.length === 0);
    assert.equal(phone.canGive(), false);
    await until("the computer forgot the phone", () => computer.view().devices.length === 0);
  } finally {
    await phone.stop();
    await computer.stop();
    await server.close();
    store.db.close();
    rmSync(dir, { recursive: true, maxRetries: 5 });
  }
});
