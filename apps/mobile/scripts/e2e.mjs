// Runs scenarios of docs/spec/05-delivery.md on a throwaway emulator, with the fake model service.
// It deletes the data of the dev app, so it only starts with E2E_DELETE_DATA=1.
// Usage: E2E_DELETE_DATA=1 node scripts/e2e.mjs <debug apk> [scenario ...]
// E2E-CHAT must be the first one, because it sets the model service.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const [, , apk, ...names] = process.argv;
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

/** What the keyboard or the edge of the screen covers is listed with no height. */
const isVisible = (node) => {
  const [left, top, right, bottom] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node).slice(1).map(Number);
  return right > left && bottom > top;
};

async function tapNode(what, matches) {
  const node = await until(what, () => screen().findLast((node) => matches(node) && isVisible(node)));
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
  // %s is a space.
  shell(`input text '${text.replaceAll(" ", "%s")}'`);
  await sleep(500);
}

async function say(text) {
  await type(0, text);
  await tap("发送");
}

// Text messages of earlier runs stay on the emulator, so each run has its own sender.
const BANK = `1069${String(Date.now()).slice(-8)}`;
const sms = (text) => adb("emu", "sms", "send", BANK, text);
const launch = () => shell(`am start -W -n ${APP}/io.github.blueberrys.pokebuddy.MainActivity`);
const nextAlarm = () => shell("settings get system next_alarm_formatted").trim();

const SCENARIOS = {
  "E2E-CHAT": async () => {
    launch();
    await tap("设置模型服务");
    await tap("添加服务");
    await tapRow("自定义");
    await type(0, "http://10.0.2.2:8787/v1");
    // The keyboard may cover the button, so its own key asks for the models.
    shell("input keyevent ENTER");
    await tapRow("fake-large");
    await see("使用中");
    await tap("返回");
    await tap("返回");
    await say("hello");
    await see("piece 8");
  },
  "E2E-ANTHROPIC": async () => {
    // A second service, and the choice between both in the chat.
    await tap("设置");
    await tapRow("模型服务");
    await tap("添加服务");
    await tapRow("自定义");
    await tap("Anthropic 兼容");
    await type(0, "http://10.0.2.2:8787");
    // The keyboard may cover the button, so its own key asks for the models.
    shell("input keyevent ENTER");
    await tapRow("fake-large");
    await see("删除这个服务");
    await tap("返回");
    await tap("返回");
    await tap("返回");
    await tapRow("主管，模型 fake-large");
    await see("10.0.2.2:8787 · OpenAI 兼容");
    await see("10.0.2.2:8787 · Anthropic 兼容");
    await tapRow("fake-large");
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
  "E2E-SMS": async () => {
    sms("您尾号1234卡消费10.00元");
    await say("trspend");
    await see("按天和按月合计");
    await tap("允许");
    await see("今天 0 元");
    await say("waform");
    await see("开始自动记录？");
    await tap("允许");
    await tapNode("the system's question", (node) => node.includes("permission_allow_button"));
    await see("您尾号0000卡消费00.00元");
    await tap("允许");
    await see("Every digit is hidden");
    await say(`wasms ${BANK}`);
    await see("最近 90 天有 1 条符合");
    await tap("允许");
    await see("今天 10 元");
    sms("您尾号1234卡消费32.50元");
    await see("今天 42.5 元");
    // A message with a code is skipped, though the rest fits.
    sms("验证码 482913，用于消费8.00元");
    // The system starts the app for the first one. After a forced stop it does not, and the inbox has the second.
    shell("input keyevent HOME");
    await sleep(1_000);
    shell(`am kill ${APP}`);
    sms("您尾号1234卡消费1.00元");
    await until("the app was started", () => shell(`pidof ${APP} || true`).trim() !== "");
    await sleep(4_000);
    shell(`am force-stop ${APP}`);
    sms("您尾号1234卡消费2.00元");
    await sleep(2_000);
    launch();
    await see("今天 45.5 元");
  },
  "E2E-NOTIFICATION": async () => {
    shell(`cmd notification allow_listener ${APP}/io.github.blueberrys.pokebuddy.NotificationSource`);
    await say("wanote");
    await see("开始自动记录？");
    await tap("允许");
    await see("通知，来自 com.android.shell");
    await tap("允许");
    await see("New messages that fit");
    const post = (tag, text) => shell(`cmd notification post -t 支付 ${tag} ${text}`);
    post("a", "付款20.00元");
    await see("今天 65.5 元");
    // The bank tells about the same payment.
    sms("您尾号1234卡消费20.00元");
    post("b", "付款3.00元");
    await see("今天 68.5 元");
  },
  "E2E-SHARE": async () => {
    // A real picture in the gallery: the screen of the phone.
    const name = `share-${Date.now()}.png`;
    shell(`screencap -p /sdcard/Pictures/${name}`);
    shell(`content call --uri content://media --method scan_file --arg /sdcard/Pictures/${name}`);
    const row = await until("the picture in the gallery", () => /_id=(\d+)/.exec(shell(`content query --uri content://media/external/images/media --projection _id --where "_display_name='${name}'"`)));
    const share = (extras) => shell(`am start -W -a android.intent.action.SEND ${extras} -n ${APP}/io.github.blueberrys.pokebuddy.MainActivity`);
    // `am` lends only the picture in the data (-d). When an app shares, Android also lends the one in the extra.
    const uri = `content://media/external/images/media/${row[1]}`;
    // The app is not running, so the picture also has to wait for the page.
    shell(`am force-stop ${APP}`);
    share(`-d ${uri} -t image/png --grant-read-uri-permission --eu android.intent.extra.STREAM ${uri}`);
    await see("要发的图片");
    share("-t text/plain --es android.intent.extra.TEXT shared-words");
    await see("shared-words");
    // Nothing goes to the model before the owner sends it.
    if (screen().some((node) => node.includes("Saw pictures"))) throw new Error("A shared picture was sent by itself");
    await tap("发送");
    await see("Saw pictures: 1");
    await tap("查看图片");
    await see("你发的图片");
    shell("input keyevent 4");
    await sleep(700);
    shell(`rm /sdcard/Pictures/${name}`);
    shell(`am force-stop ${APP}`);
    launch();
    await see("查看图片");
  },
  "E2E-BACKGROUND": async () => {
    // A choice of an earlier run stays, even when the app's data is deleted.
    shell(`cmd deviceidle whitelist -${APP}`);
    await tap("设置");
    await tapRow("后台运行");
    await see("未允许");
    await tapRow("电池不受限制");
    await tapNode("the system's question", (node) => node.includes("android:id/button1"));
    await see("已允许");
    await tap("返回");
    await tap("返回");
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
    if (names.length > 0 && !names.includes(name)) continue;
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
