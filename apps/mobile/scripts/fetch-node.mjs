// Downloads the embedded Node build into vendor/ and checks it (ADR 0004).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "24.5.0-capawesome.1";
const SHA256 = "1aba9dc5f9df5aed0b4fbfdb9b23252b4b5642fbc6df0e53a777669bbb5cc3b5";
const URL_ = `https://github.com/capawesome-team/nodejs-mobile/releases/download/v${VERSION}/nodejs-mobile-v${VERSION}-android.zip`;

const vendor = resolve(dirname(fileURLToPath(import.meta.url)), "../vendor");
const target = join(vendor, `node-${VERSION}`);
if (!existsSync(join(target, "include/node/node.h"))) {
  mkdirSync(target, { recursive: true });
  const file = join(vendor, "node.zip");
  // curl follows HTTPS_PROXY; fetch in Node does not by default.
  const download = spawnSync("curl", ["-fL", "--retry", "3", "-o", file, URL_], { stdio: "inherit" });
  if (download.status !== 0) throw new Error(`could not download ${URL_}`);
  const actual = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (actual !== SHA256) {
    rmSync(file);
    throw new Error(`checksum is ${actual}, expected ${SHA256}`);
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
