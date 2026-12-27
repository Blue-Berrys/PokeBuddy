// Builds the web page, the Node bundle and the tool list, and copies them into the Android and the iOS project.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = resolve(app, "../../packages");
const dist = join(app, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(join(app, "web/index.html"), join(dist, "index.html"));
await build({
  entryPoints: [join(app, "web/main.tsx")],
  outfile: join(dist, "main.js"),
  bundle: true,
  format: "esm",
  jsx: "automatic",
  loader: { ".woff2": "file" },
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  target: "es2022",
  logLevel: "warning",
});

// Phones may have a web view that is years old. It drops what it does not know, and with it every color.
const css = readFileSync(join(app, "web/main.css"), "utf8");
const tooNew = /\b(light-dark|color-mix|oklch)\((?=[^)])/.exec(css)?.[1];
if (tooNew !== undefined) throw new Error(`main.css uses ${tooNew}(), which older web views do not have`);

const { version } = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
// Tests of the updater point the app to a server on the computer.
const updateUrl = process.env.POKEBUDDY_UPDATE_URL ?? "https://api.github.com/repos/Blue-Berrys/PokeBuddy/releases/latest";

const runtime = join(app, "android/app/src/main/assets/runtime");
rmSync(runtime, { recursive: true, force: true });
mkdirSync(runtime, { recursive: true });
await build({
  entryPoints: [join(packages, "runtime/src/main.ts")],
  outfile: join(runtime, "main.cjs"),
  bundle: true,
  platform: "node",
  define: { APP_VERSION: JSON.stringify(version), UPDATE_URL: JSON.stringify(updateUrl) },
  format: "cjs",
  target: "node24",
  logLevel: "warning",
});

const tools = ["phone", "web", "memory", "tracker", "watch", "schedule", "ui", "computer"].flatMap((name) => {
  const folder = join(packages, "tools", name);
  return readdirSync(folder).map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")));
});
writeFileSync(join(runtime, "tools.json"), JSON.stringify(tools));

const ios = join(app, "ios/App");
rmSync(join(ios, "App/runtime"), { recursive: true, force: true });
cpSync(runtime, join(ios, "App/runtime"), { recursive: true });
const [major, minor, patch] = version.split(".").map(Number);
writeFileSync(join(ios, "Version.xcconfig"), `MARKETING_VERSION = ${version}\nCURRENT_PROJECT_VERSION = ${major * 10_000 + minor * 100 + patch}\n`);
