// Builds the signed APKs into out/, with their checksums. It publishes nothing.
// Usage: POKEBUDDY_SIGNING=<properties file> node scripts/release.mjs [abi ...]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.env.POKEBUDDY_SIGNING) throw new Error("POKEBUDDY_SIGNING must name the signing properties file");
const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(app, "android");
const out = join(app, "out");
const abis = process.argv.length > 2 ? process.argv.slice(2) : ["arm64-v8a"];
const { version } = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));

function run(command, args, options) {
  const { status } = spawnSync(command, args, { cwd: app, stdio: "inherit", ...options });
  if (status !== 0) throw new Error(`${command} ended with ${status}`);
}

run(process.execPath, ["scripts/build.mjs"]);
run(process.execPath, ["node_modules/@capacitor/cli/bin/capacitor", "sync", "android"]);
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
const sums = abis.map((abi) => {
  if (!/^[a-z0-9_-]+$/.test(abi)) throw new Error(`Unknown processor type ${abi}`);
  const gradle = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
  run(gradle, [":app:assembleRelease", `-Pabi=${abi}`, "--console=plain", "-q"], { cwd: android, shell: process.platform === "win32" });
  const name = `pokebuddy-${version}-${abi}.apk`;
  cpSync(join(android, "app/build/outputs/apk/release/app-release.apk"), join(out, name));
  return `${createHash("sha256").update(readFileSync(join(out, name))).digest("hex")}  ${name}\n`;
});
writeFileSync(join(out, "SHA256SUMS"), sums.join(""));
console.log(sums.join(""));
