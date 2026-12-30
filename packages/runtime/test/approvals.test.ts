import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { PhoneApprovals } from "../src/approvals.ts";
import { Store } from "../src/store.ts";

function setup() {
  const store = new Store(":memory:");
  const sent: [string, string, Record<string, unknown>][] = [];
  const asked: Record<string, unknown>[] = [];
  const phone = { online: true, answer: async (_message: Record<string, unknown>): Promise<string> => "" };
  const approvals = new PhoneApprovals({
    store,
    native: (message) => {
      asked.push(message);
      return phone.answer(message);
    },
    self: () => ({ herd: "h", id: "p" }),
    computer: (id) => (id === "c" ? { name: "Desk", online: phone.online } : undefined),
    send: (...message) => void sent.push(message),
    changed: () => {},
    abilityChanged: () => {},
  });
  const hear = async (kind: string, body: Record<string, unknown>, from = "c", at = Date.now()) => {
    approvals.receive(from, kind, at, body);
    await sleep(5);
  };
  const end = () => {
    approvals.stop();
    store.db.close();
  };
  return { approvals, asked, end, hear, phone, sent };
}

const REQUEST = { request: "r", item: "i", text: "all of it", until: 9 };

test("a computer gets the key first, then the number, and counts only after its yes", async () => {
  const { approvals, asked, end, hear, phone, sent } = setup();
  try {
    phone.answer = async ({ type }) => (type === "approval.key" ? '{"key":"k","commit":"m"}' : type === "approval.digits" ? "n" : "");
    // One that waited at the server for long would replace a key in use.
    await hear("approval.key-wanted", { setup: "old" }, "c", Date.now() - 600_000);
    assert.equal(asked.length, 0);
    await hear("approval.key-wanted", { setup: "s" });
    assert.deepEqual(sent, [["c", "approval.key", { setup: "s", key: "k", commit: "m" }]]);
    await hear("approval.key-random", { setup: "other", random: "x" });
    await hear("approval.key-random", { setup: "s", random: "x" }, "d");
    assert.equal(sent.length, 1);
    await hear("approval.key-random", { setup: "s", random: "x" });
    assert.deepEqual(asked.at(-1), { type: "approval.digits", herd: "h", computer: "c", phone: "p", name: "Desk", random: "x" });
    assert.deepEqual(sent.at(-1), ["c", "approval.key-reveal", { setup: "s", random: "n" }]);
    assert.equal(approvals.signs("c"), false);
    await hear("approval.key-done", { setup: "s", saved: true });
    assert.equal(approvals.signs("c"), true);
    approvals.keepOnly(["d"]);
    assert.equal(approvals.signs("c"), false);
    assert.deepEqual(asked.at(-1), { type: "approval.keep", computers: [] });
  } finally {
    end();
  }
});

test("only the text the owner asked for gets a card, and its signature goes out at once", async () => {
  const { approvals, asked, end, hear, phone, sent } = setup();
  try {
    await hear("approval.request", REQUEST);
    assert.equal(asked.length, 0);
    approvals.open("c", "i");
    assert.deepEqual(sent, [["c", "approval.open", { item: "i" }]]);
    await hear("approval.request", { ...REQUEST, item: "other" });
    await hear("approval.request", REQUEST, "d");
    assert.equal(asked.length, 0);
    phone.answer = async () => "sig";
    await hear("approval.request", REQUEST);
    assert.deepEqual(asked, [{ type: "approval.ask", herd: "h", computer: "c", phone: "p", ...REQUEST }]);
    assert.deepEqual(sent.at(-1), ["c", "approval.signed", { request: "r", signature: "sig" }]);
    assert.equal(approvals.view()?.state, "checking");
    await hear("approval.done", { request: "another", result: "done" });
    assert.equal(approvals.view()?.state, "checking");
    await hear("approval.done", { request: "r", result: "done" });
    assert.deepEqual(approvals.view(), { computer: "c", item: "i", state: "ended", why: "done" });
  } finally {
    end();
  }
});

test("nothing is sent when the owner closes the card or the computer is gone", async () => {
  const { approvals, end, hear, phone, sent } = setup();
  try {
    phone.answer = async () => {
      throw new Error("not-signed");
    };
    approvals.open("c", "i");
    await hear("approval.request", REQUEST);
    assert.equal(approvals.view()?.why, "not-signed");
    // The computer goes away while the card is open: the signature is dropped.
    approvals.open("c", "i");
    phone.answer = async () => {
      phone.online = false;
      return "sig";
    };
    await hear("approval.request", REQUEST);
    assert.equal(approvals.view()?.why, "offline");
    approvals.open("c", "i");
    assert.equal(approvals.view()?.why, "offline");
    assert.deepEqual(sent.map(([, kind]) => kind), ["approval.open", "approval.open"]);
  } finally {
    end();
  }
});
