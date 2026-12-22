// Builds the web page, the Node bundle and the tool list, and copies them into the Android project.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = resolve(app, "../../packages");
const dist = join(app, "dist");
const assets = join(app, "android/app/src/main/assets");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(join(app, "web/index.html"), join(dist, "index.html"));
await build({
  entryPoints: [join(app, "web/main.tsx")],
  outfile: join(dist, "main.js"),
  bundle: true,
  format: "esm",
  jsx: "automatic",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  target: "es2022",
  logLevel: "warning",
});

const runtime = join(assets, "runtime");
rmSync(runtime, { recursive: true, force: true });
mkdirSync(runtime, { recursive: true });
await build({
  entryPoints: [join(packages, "runtime/src/main.ts")],
  outfile: join(runtime, "main.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  logLevel: "warning",
});

const tools = ["phone", "memory"].flatMap((name) => {
  const folder = join(packages, "tools", name);
  return readdirSync(folder).map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")));
});
writeFileSync(join(runtime, "tools.json"), JSON.stringify(tools));
