import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Store } from "../src/store.ts";

test("an action without a saved end is unsure after a restart; a finished one is kept", () => {
  const dir = mkdtempSync(join(tmpdir(), "herdpocket-"));
  try {
    const first = new Store(join(dir, "test.db"));
    first.start({ id: "a", tool: "alarm.set", input: {} });
    first.start({ id: "b", tool: "alarm.set", input: {} });
    first.end("b", "done", "ok");
    first.db.close();
    const second = new Store(join(dir, "test.db"));
    assert.deepEqual(Object.fromEntries(second.actions().map((a) => [a.id, a.state])), { a: "unsure", b: "done" });
    second.db.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
