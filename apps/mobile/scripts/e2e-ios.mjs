// Runs scenarios of docs/spec/05-delivery.md in the iOS simulator, with the fake model service.
// It makes its own simulator and deletes it, so no data of yours is touched.
// Usage: node scripts/e2e-ios.mjs   (after build.mjs and "cap sync ios")
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { availableParallelism, loadavg } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const scripts = dirname(fileURLToPath(import.meta.url));
const app = resolve(scripts, "..");
const out = join(app, "out/e2e-ios");
const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { encoding: "utf8" }).trim();

const { runtimes } = JSON.parse(simctl("list", "runtimes", "--json"));
const runtime = runtimes.filter(({ platform, isAvailable }) => platform === "iOS" && isAvailable).at(-1);
if (runtime === undefined) throw new Error("No iOS simulator is installed: xcodebuild -downloadPlatform iOS");
const phones = runtime.supportedDeviceTypes.filter(({ productFamily }) => productFamily === "iPhone");
const id = simctl("create", "PokeBuddy scenarios", phones.at(-1).identifier, runtime.identifier);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const model = spawn(process.execPath, [join(scripts, "fake-model.mjs")], { stdio: "inherit" });
try {
  simctl("boot", id);
  simctl("bootstatus", id);
  // A new simulator keeps the computer busy for minutes after its first start, and the app would time out.
  const calm = availableParallelism() * 2;
  for (let waited = 0; loadavg()[0] > calm && waited < 600; waited += 10) await sleep(10_000);
  console.log(`Load ${loadavg()[0].toFixed(0)}, starting the scenarios`);
  // With a hardware keyboard the one on the screen, which the page must make room for, stays away.
  const { status } = spawnSync(
    "xcodebuild",
    ["-project", "ios/App/App.xcodeproj", "-scheme", "App", "-destination", `id=${id}`, "-derivedDataPath", "ios/App/build",
      "-resultBundlePath", join(out, "result.xcresult"), "-parallel-testing-enabled", "NO", "-quiet", "test"],
    { cwd: app, stdio: "inherit" },
  );
  if (status !== 0) process.exitCode = 1;
} finally {
  model.kill();
  spawnSync("xcrun", ["simctl", "shutdown", id]);
  spawnSync("xcrun", ["simctl", "delete", id]);
}
