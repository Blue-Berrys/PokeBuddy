// Runs scenarios of docs/spec/05-delivery.md on a throwaway emulator, with the fake model service.
// It deletes the data of the dev app, so it only starts with E2E_DELETE_DATA=1.
// Usage: E2E_DELETE_DATA=1 node scripts/e2e.mjs <debug apk>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const [, , apk] = process.argv;
if (process.env.E2E_DELETE_DATA !== "1" || apk === undefined) throw new Error("Usage: E2E_DELETE_DATA=1 node scripts/e2e.mjs <debug apk>");
const scripts = dirname(fileURLToPath(import.meta.url));
const out = resolve(scripts, "../out/e2e");
const APP = "io.github.blueberrys.pokebuddy.dev";

const adb = (...args) => execFileSync("adb", args, { maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
const shell = (command) => adb("shell", command).toString();

function screen() {
  try {
    shell("uiautomator dump /sdcard/ui.xml");
    return shell("cat /sdcard/ui.xml").match(/<node [^>]*>/g) ?? [];
  } catch {
    // It fails while the page moves.
    return [];
  }
}

const says = (node, text) => ["text", "content-desc"].some((name) => node.includes(` ${name}="${text}"`));

async function until(what, find, seconds = 40) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const found = find();
    if (found) return found;
    await sleep(500);
  }
  throw new Error(`Did not see: ${what}`);
}

const see = (part) => until(part, () => screen().some((node) => node.includes(part)));

async function tapNode(what, matches) {
  const node = await until(what, () => screen().findLast(matches));
  const [left, top, right, bottom] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node).slice(1).map(Number);
  shell(`input tap ${(left + right) >> 1} ${(top + bottom) >> 1}`);
  await sleep(700);
}
const tap = (text) => tapNode(text, (node) => says(node, text));

/** For rows that hold more than their title. */
const tapRow = (text) => tapNode(text, (node) => node.includes(text) && node.includes('clickable="true"'));

async function type(index, text) {
  await until(`field ${index}`, () => screen().filter((node) => node.includes("android.widget.EditText")).length > index);
  const field = screen().filter((node) => node.includes("android.widget.EditText"))[index];
  await tapNode(`field ${index}`, (node) => node === field || node.includes(/bounds="[^"]+"/.exec(field)[0]));
  shell(`input text '${text}'`);
  await sleep(500);
}

async function say(text) {
  await type(0, text);
  await tap("发送");
}

const launch = () => shell(`am start -W -n ${APP}/io.github.blueberrys.pokebuddy.MainActivity`);
const nextAlarm = () => shell("settings get system next_alarm_formatted").trim();

const SCENARIOS = {
  "E2E-CHAT": async () => {
    launch();
    await tap("设置模型服务");
    await tapRow("服务商");
    await tapRow("自定义");
    await type(0, "http://10.0.2.2:8787/v1");
    await tap("获取模型列表");
    await tap("从 2 个模型里选");
    await tap("fake");
    await tap("保存");
    await see("已保存");
    await tap("返回");
    await say("hello");
    await see("piece 8");
  },
  "E2E-ANTHROPIC": async () => {
    await tap("设置");
    await tapRow("模型服务");
    await tap("Anthropic 兼容");
    await tap("保存");
    await see("已保存");
    await tap("返回");
    await tap("返回");
    await say("hello");
    await see("part 8");
  },
  "E2E-DENY": async () => {
    const before = nextAlarm();
    await say("alarm");
    await tap("拒绝");
    await see("没有执行");
    await see("The owner refused");
    if (nextAlarm() !== before) throw new Error("An alarm was set after a refusal");
  },
  "E2E-ALARM": async () => {
    await say("alarm");
    await tap("允许");
    await until("an alarm at 7:00", () => /\b0?7:00/.test(nextAlarm()));
  },
  "E2E-SHOW": async () => {
    await say("trnew");
    await tap("允许");
    await see("还没有记录");
    await tap("记一笔");
    await type(0, "73.5");
    await tap("记一笔");
    await see("73.5 kg");
    await see("今天 ");
    await tap("记一笔");
    await type(0, "73.2");
    await tap("记一笔");
    await see("比上次少 0.3 kg");
    shell(`am force-stop ${APP}`);
    launch();
    await see("73.2 kg");
    await say("trshow");
    await see("The owner sees it");
    await until("both views", () => screen().filter((node) => says(node, "记一笔")).length === 2);
  },
  "E2E-CHANGE": async () => {
    await say("trbmi");
    await see("自动计算");
    await tap("允许");
    await see("BMI 23.36");
  },
  "E2E-TEMPLATES": async () => {
    await say("trgoal");
    await see("每天目标 2000 ml");
    await tap("允许");
    await see("还差 2,000");
    await tap("+300");
    await tap("+300");
    await see("今天 600 ml");
    await see("还差 1,400");
    await say("trstreak");
    await see("每天打卡");
    await tap("允许");
    await see("已连续 0 天");
    await tap("完成今天");
    await see("已连续 1 天");
  },
  "E2E-RESUME": async () => {
    launch();
    await say("slow");
    await sleep(5_000);
    shell(`am force-stop ${APP}`);
    launch();
    await see("上次回答被中断了");
    await tap("继续");
    await see("part 20");
  },
};

mkdirSync(out, { recursive: true });
const model = spawn(process.execPath, [join(scripts, "fake-model.mjs")], { stdio: "inherit" });
let current = "install";
try {
  adb("install", "-r", apk);
  shell(`pm clear ${APP}`);
  adb("logcat", "-c");
  for (const [name, run] of Object.entries(SCENARIOS)) {
    current = name;
    await run();
    console.log(`${name} passed`);
  }
  current = "crashes";
  if (adb("logcat", "-d", "-b", "crash").toString().includes(APP)) throw new Error("The app crashed");
} catch (error) {
  console.error(`${current} failed:`, error);
  process.exitCode = 1;
  writeFileSync(join(out, "screen.png"), adb("exec-out", "screencap", "-p"));
  writeFileSync(join(out, "screen.xml"), screen().join("\n"));
  writeFileSync(join(out, "logcat.txt"), adb("logcat", "-d"));
} finally {
  model.kill();
}
