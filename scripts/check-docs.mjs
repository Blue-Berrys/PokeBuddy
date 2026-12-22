#!/usr/bin/env node
// Checks the docs rules a script can check: relative links resolve, every ADR has the sections and
// a matching index row, and every plan is in the plan table.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set([".git", "node_modules", "dist", "build", "out"]);
const errors = [];
const read = (path) => readFileSync(join(root, path), "utf8");

function markdown(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const path = join(dir, e.name);
    if (e.isDirectory()) return markdown(path);
    return e.name.endsWith(".md") ? [path] : [];
  });
}

for (const file of markdown(root)) {
  const text = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
  for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(link)) continue;
    if (!existsSync(join(dirname(file), link.split("#")[0]))) {
      errors.push(`${relative(root, file)}: broken link ${link}`);
    }
  }
}

const adrIndex = read("docs/adr/README.md");
for (const name of readdirSync(join(root, "docs/adr")).filter((n) => n !== "README.md")) {
  const path = `docs/adr/${name}`;
  const number = /^(\d{4})-[a-z0-9-]+\.md$/.exec(name)?.[1];
  if (number === undefined) {
    errors.push(`${path}: the name must be NNNN-slug.md`);
    continue;
  }
  const text = read(path);
  const title = new RegExp(`^# ADR ${number}: (.+)$`, "m").exec(text)?.[1];
  const status = /^- Status: (Proposed|Accepted|Rejected|Superseded by \d{4})$/m.exec(text)?.[1];
  if (title === undefined) errors.push(`${path}: the title must be "# ADR ${number}: ..."`);
  if (status === undefined) errors.push(`${path}: unknown or missing status`);
  for (const section of ["Context", "Decision", "Alternatives", "Consequences"]) {
    if (!text.includes(`\n## ${section}\n`)) errors.push(`${path}: no section ${section}`);
  }
  if (!adrIndex.includes(`| [${number}](${name}) | ${title} | ${status} |`)) {
    errors.push(`${path}: the row in docs/adr/README.md is missing or differs`);
  }
}

const planIndex = read("plans/README.md");
for (const name of readdirSync(join(root, "plans"))) {
  if (name === "README.md" || name === "TEMPLATE.md") continue;
  if (!planIndex.includes(`](${name})`)) errors.push(`plans/${name}: not in plans/README.md`);
}

for (const error of errors) console.error(error);
if (errors.length > 0) process.exitCode = 1;
else console.log("docs ok");
