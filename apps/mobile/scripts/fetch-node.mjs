// Downloads the embedded Node build into vendor/ and checks it (ADR 0004).
// Usage: node scripts/fetch-node.mjs [android|ios]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASES = {
  android: {
    folder: "node-24.5.0-capawesome.1",
    url: "https://github.com/capawesome-team/nodejs-mobile/releases/download/v24.5.0-capawesome.1/nodejs-mobile-v24.5.0-capawesome.1-android.zip",
    sha256: "1aba9dc5f9df5aed0b4fbfdb9b23252b4b5642fbc6df0e53a777669bbb5cc3b5",
  },
  // Without a JIT there is no WebAssembly, which fetch needs. This build brings a replacement (ADR 0018).
  ios: {
    folder: "node-24.24.0-0-ios",
    url: "https://github.com/digidem/nodejs-mobile/releases/download/v24.24.0-0/nodejs-mobile-ios-24.24.0-0.zip",
    sha256: "79360cec946a2b1f5428da99ed184f21160260b73238a7ec8603a8d79e196341",
  },
};
const platform = process.argv[2] ?? "android";
if (!Object.hasOwn(RELEASES, platform)) throw new Error(`Unknown platform ${platform}`);
const { folder, url, sha256 } = RELEASES[platform];

const vendor = resolve(dirname(fileURLToPath(import.meta.url)), "../vendor");
// The Gradle and the Xcode project name these folders.
const target = join(vendor, folder);
if (!existsSync(join(target, "include/node/node.h"))) {
  mkdirSync(target, { recursive: true });
  const file = join(vendor, "node.zip");
  // curl follows HTTPS_PROXY; fetch in Node does not by default.
  const download = spawnSync("curl", ["-fL", "--retry", "3", "-o", file, url], { stdio: "inherit" });
  if (download.status !== 0) throw new Error(`could not download ${url}`);
  const actual = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (actual !== sha256) {
    rmSync(file);
    throw new Error(`checksum is ${actual}, expected ${sha256}`);
  }
  const windows = process.platform === "win32";
  const [command, args] = windows
    ? [join(process.env.SystemRoot ?? "C:/Windows", "System32/tar.exe"), ["-xf", file, "-C", target]]
    : ["unzip", ["-q", file, "-d", target]];
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  rmSync(file);
  if (status !== 0) {
    rmSync(target, { recursive: true });
    throw new Error("could not unpack the archive");
  }
}
console.log(target);
