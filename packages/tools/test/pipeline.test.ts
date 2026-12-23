import assert from "node:assert/strict";
import { test } from "node:test";
import { type Prepared, runTool, ToolCatalog, type ToolDeclaration, type ToolOutcome } from "../src/index.ts";

const declaration: ToolDeclaration = {
  name: "test.write",
  version: 1,
  title: "",
  description: "",
  input: {},
  effect: "write",
  confirm: "ask",
  permissions: [],
  platforms: ["android"],
  retry: "never",
};

function setup(prepared: Prepared, run: () => Promise<ToolOutcome>, platform = "android") {
  const steps: string[] = [];
  const source = {
    list: () => [declaration],
    prepare: async () => (steps.push("prepare"), prepared),
    run: async () => (steps.push("run"), run()),
  };
  const options = {
    catalog: new ToolCatalog([source], platform),
    log: {
      start: () => void steps.push("start"),
      end: (_id: string, state: string) => void steps.push(state),
    },
    validate: (_d: ToolDeclaration, input: unknown) => (input === "bad" ? "bad input" : undefined),
  };
  return { options, steps };
}
const fine = async () => ({ ok: true, text: "ok" });

test("the start is saved before the action runs", async () => {
  const { options, steps } = setup({ ok: true }, fine);
  assert.equal((await runTool(options, "test.write", {})).state, "done");
  assert.deepEqual(steps, ["prepare", "start", "run", "done"]);
});

test("a refused card runs and records nothing", async () => {
  const { options, steps } = setup({ ok: false, reason: "no" }, fine);
  assert.deepEqual(await runTool(options, "test.write", {}), { state: "refused", text: "no" });
  assert.deepEqual(steps, ["prepare"]);
});

test("bad input, an unknown tool and another platform never reach the source", async () => {
  const here = setup({ ok: true }, fine);
  assert.equal((await runTool(here.options, "test.write", "bad")).state, "refused");
  assert.equal((await runTool(here.options, "test.other", {})).state, "refused");
  const ios = setup({ ok: true }, fine, "ios");
  assert.equal((await runTool(ios.options, "test.write", {})).state, "refused");
  assert.deepEqual([...here.steps, ...ios.steps], []);
});

test("only a finished action shows something", async () => {
  const shows = { kind: "tracker", id: "1" };
  const done = setup({ ok: true }, async () => ({ ok: true, text: "ok", shows }));
  assert.deepEqual(await runTool(done.options, "test.write", {}), { state: "done", text: "ok", shows });
  const failed = setup({ ok: true }, async () => ({ ok: false, text: "no", shows }));
  assert.deepEqual(await runTool(failed.options, "test.write", {}), { state: "failed", text: "no" });
});

test("a run that throws is unsure, a reported failure is failed", async () => {
  const lost = setup({ ok: true }, async () => { throw new Error("lost"); });
  assert.equal((await runTool(lost.options, "test.write", {})).state, "unsure");
  const failed = setup({ ok: true }, async () => ({ ok: false, text: "no clock app" }));
  assert.equal((await runTool(failed.options, "test.write", {})).state, "failed");
});
