import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { UpdateView } from "../src/page.ts";
import { isNewer, Updater } from "../src/updater.ts";

const APK = Buffer.from("the new app");

async function setup(t: TestContext, tag: string | undefined, change: Record<string, unknown> = {}) {
  const server = createServer((request, response) => {
    if (request.url === "/apk") return response.end(APK);
    if (tag === undefined) return response.writeHead(404).end();
    const { port } = server.address() as AddressInfo;
    const digest = `sha256:${createHash("sha256").update(APK).digest("hex")}`;
    const asset = { name: "pokebuddy-arm64-v8a.apk", size: APK.length, digest, browser_download_url: `http://127.0.0.1:${port}/apk`, ...change };
    response.end(JSON.stringify({ tag_name: tag, assets: [{ ...asset, name: "pokebuddy-x86_64.apk", digest: "" }, asset] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const folder = mkdtempSync(join(tmpdir(), "pokebuddy-"));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    rmSync(folder, { recursive: true });
  });
  const file = join(folder, "updates", "new.apk");
  const installed: string[] = [];
  let view: UpdateView | undefined;
  const updater = new Updater({
    version: "0.9.0",
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/latest`,
    abi: "arm64-v8a",
    file,
    post: (update) => {
      view = update;
    },
    install: async () => void installed.push(readFileSync(file, "utf8")),
  });
  return { updater, file, installed, view: () => view };
}

test("versions are compared as numbers", () => {
  assert.equal(isNewer("v0.10.0", "0.9.9"), true);
  assert.equal(isNewer("v1.0.0", "0.9.9"), true);
  assert.equal(isNewer("v0.9.0", "0.9.0"), false);
  assert.equal(isNewer("v0.9.9", "0.10.0"), false);
  assert.throws(() => isNewer("nightly", "0.9.0"));
});

test("a newer release is downloaded for this processor and handed over", async (t) => {
  const { updater, installed, view } = await setup(t, "v0.10.0");
  await updater.check();
  assert.deepEqual([view()?.state, view()?.next], ["available", "0.10.0"]);
  await updater.install();
  assert.deepEqual(installed, [APK.toString()]);
});

for (const [name, change] of [
  ["a wrong checksum", { digest: `sha256:${"0".repeat(64)}` }],
  ["no checksum", { digest: null }],
  ["a wrong size", { size: 5 }],
] as const) {
  test(`a file with ${name} is deleted and not installed`, async (t) => {
    const { updater, file, installed, view } = await setup(t, "v0.10.0", change);
    await updater.check();
    await updater.install();
    assert.deepEqual([view()?.state, installed.length, existsSync(file)], ["failed", 0, false]);
  });
}

test("no release and the same release both mean up to date", async (t) => {
  for (const tag of [undefined, "v0.9.0"]) {
    const { updater, installed, view } = await setup(t, tag);
    await updater.check();
    await updater.install();
    assert.deepEqual([view()?.state, installed.length], ["latest", 0]);
  }
});
