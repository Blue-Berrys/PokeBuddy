// Builds an IPA without a signature into out/, with its checksum. Whoever installs it signs it with their own
// Apple account (docs/ios-install.md). It publishes nothing. Needs a Mac with Xcode 26 or later.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(app, "out");
const build = join(app, "ios/App/build");
const { version } = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));

function run(command, args, options) {
  const { status } = spawnSync(command, args, { cwd: app, stdio: "inherit", ...options });
  if (status !== 0) throw new Error(`${command} ended with ${status}`);
}

run(process.execPath, ["scripts/fetch-node.mjs", "ios"]);
run(process.execPath, ["scripts/build.mjs"]);
run(process.execPath, ["node_modules/@capacitor/cli/bin/capacitor", "sync", "ios"]);
run("xcodebuild", [
  "-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Release", "-destination", "generic/platform=iOS",
  "-derivedDataPath", build, "-quiet", "CODE_SIGNING_ALLOWED=NO", "build",
]);
const name = `pokebuddy-${version}-ios-unsigned.ipa`;
const payload = join(build, "Payload");
rmSync(payload, { recursive: true, force: true });
mkdirSync(payload);
cpSync(join(build, "Build/Products/Release-iphoneos/PokeBuddy.app"), join(payload, "PokeBuddy.app"), { recursive: true, verbatimSymlinks: true });
mkdirSync(out, { recursive: true });
rmSync(join(out, name), { force: true });
run("zip", ["-qry", join(out, name), "Payload"], { cwd: build });
rmSync(payload, { recursive: true });
const sum = `${createHash("sha256").update(readFileSync(join(out, name))).digest("hex")}  ${name}\n`;
writeFileSync(join(out, "SHA256SUMS-ios"), sum);
console.log(sum);
