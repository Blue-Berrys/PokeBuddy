import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { Devices, memoryStorage } from "@agentherd/devices";
import { startServer } from "@agentherd/sync-server/node";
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
  const phoneCan: unknown[] = [];
  const computer = new Devices({
    storage: memoryStorage(),
    secrets: { get: (name) => secrets.get(name), set: (name, value) => void secrets.set(name, value), delete: (name) => void secrets.delete(name) },
    about: () => ({ name: "Desk", system: "Windows", version: "1", type: "computer" }),
    changed: () => {},
    audit: () => {},
    message: ({ kind }) => void heard.push(kind),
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

    const wait = { itemId: "i1", title: "Run", text: "npm publish", until: 5, shown: "x" };
    state("a", 2, { stage: "needs-owner", waits: [wait, { text: "no id" }] });
    state("b", 1);
    state("broken", 1, { stage: "dancing" });
    list(true, ["a", "b"]);
    await until("the tasks are there", () => tasks().computers[0]?.allowed === true);
    assert.deepEqual(titles(), ["a", "b"]);
    assert.deepEqual(tasks().tasks.find(({ id }) => id === "a")?.waits, [{ id: "i1", title: "Run", text: "npm publish", until: 5 }]);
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
    list(false, []);
    await until("the switch is off", () => tasks().computers[0]?.allowed === false);
    assert.deepEqual(titles(), []);
    state("c", 1);
    list(true, ["c"]);
    await until("it is on again", () => titles().join() === "c");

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
    await until("the tasks are forgotten", () => tasks().computers.length === 0 && tasks().tasks.length === 0);
    await until("the computer forgot the phone", () => computer.view().devices.length === 0);
  } finally {
    await phone.stop();
    await computer.stop();
    await server.close();
    store.db.close();
    rmSync(dir, { recursive: true, maxRetries: 5 });
  }
});
