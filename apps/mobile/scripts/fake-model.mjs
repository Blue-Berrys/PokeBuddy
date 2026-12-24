// A fake service for checks on the emulator. It speaks the OpenAI and the Anthropic API. The owner's last words choose the answer:
// a word of CALLS calls that tool, "break" loses the connection once, "dead" always, "slow" takes 20 seconds,
// A message with pictures gets their number.
// "refuse" is a refused key, "minutes" sends 32 pieces, one a minute.
import { createServer } from "node:http";

const CALLS = {
  alarm: ["alarm_set", { time: "07:00", label: "PokeBuddy" }],
  calnew: ["calendar_create", { title: "Dentist", start: "2027-01-05T10:00", end: "2027-01-05T10:30", location: "Main St" }],
  callist: ["calendar_list", { from: "2027-01-05T00:00", to: "2027-01-06T00:00" }],
  clip: ["clipboard_write", { text: "copied by the Herder" }],
  notify: ["notify_show", { title: "Tea is ready", text: "From the Herder" }],
  mapnav: ["map_navigate", { destination: "Main Station" }],
  websearch: ["web_search", { query: "财经新闻" }],
  webread: ["web_read", { url: "https://example.com/" }],
  remember: ["memory_write", { kind: "owner", text: "The owner likes tea", evidence: "remember" }],
  recall: ["memory_search", { query: "tea" }],
  forget: ["memory_remove", {}],
  trnew: ["tracker_create", { name: "体重", fields: [{ name: "体重", type: "number", unit: "kg" }, { name: "备注", type: "text" }], view: "line" }],
  tradd: ["tracker_add", { values: { 体重: 73.5 }, at: "2026-12-01T08:00" }],
  trread: ["tracker_read", {}],
  trshow: ["ui_show", { kind: "tracker" }],
  trgoal: ["tracker_create", { name: "喝水", fields: [{ name: "喝水量", type: "number", unit: "ml" }], view: "goal", goal: 2000, quick: [200, 300, 500] }],
  trstreak: ["tracker_create", { name: "运动", fields: [{ name: "完成", type: "check" }], view: "streak" }],
  trspend: ["tracker_create", { name: "支出", fields: [{ name: "金额", type: "number", unit: "元" }], view: "total" }],
  waform: ["watch_examples", { source: "sms", words: "消费" }],
  wasms: ["watch_create", { source: "sms", patterns: ["消费{金额}元"], past_days: 1 }],
  wanote: ["watch_create", { source: "notification", from: "com.android.shell", patterns: ["付款{金额}元"] }],
  remindme: ["schedule_create", { kind: "reminder", title: "交房租", repeat: "once" }],
  reportme: ["schedule_create", { kind: "report", title: "早报", task: "Say hello", repeat: "once" }],
  trbmi: ["tracker_update", { add: [{ name: "BMI", type: "number", formula: "{体重} / (1.77 * 1.77)" }] }],
};
/** A full minute that is at least 45 seconds away, on the clock of the phone. */
function soon(timeZone) {
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(Date.now() + 105_000)
      .map(({ type, value }) => [type, value]),
  );
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}
const broken = new Set();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

createServer(async (request, response) => {
  let body = "";
  for await (const part of request) body += part;
  if (request.method === "GET") {
    response.writeHead(200, { "content-type": "application/json" });
    return response.end(JSON.stringify({ data: [{ id: "fake" }, { id: "fake-large" }] }));
  }
  // The client adds "?beta=true".
  const anthropic = request.url.startsWith("/v1/messages");
  const { model, messages } = JSON.parse(body);
  // Anthropic sends tool results as words of the user.
  const result = (m) => (m.role === "tool" ? m : Array.isArray(m.content) && m.content.find((part) => part.type === "tool_result"));
  const answered = result(messages.at(-1));
  const last = answered ? { role: "tool", content: Array.isArray(answered.content) ? answered.content.map((part) => part.text).join("") : answered.content } : messages.at(-1);
  // A review of the memory finds one fact, when the owner said "I live in Berlin".
  const review = body.includes("You keep the long-term memory of the Herder");
  const said = messages.findLast((m) => m.role === "user" && !result(m))?.content ?? "";
  // Pictures are long, and any word could be in them.
  // Some keyboards make the first letter large.
  const words = review ? "review" : JSON.stringify(Array.isArray(said) ? said.filter((part) => part.type === "text") : said).toLowerCase();
  const pictures = Array.isArray(said) ? said.filter((part) => part.type === "image" || part.type === "image_url").length : 0;
  const has = (word) => words.includes(word);
  const log = (what) => console.log(new Date().toISOString(), words, `after ${last.role}:`, what);
  let open = true;
  response.on("close", () => {
    open = false;
  });
  if (has("refuse")) {
    log("401");
    response.writeHead(401, { "content-type": "application/json" });
    return response.end(JSON.stringify({ error: { message: `Incorrect API key: ${request.headers.authorization ?? request.headers["x-api-key"]}` } }));
  }
  response.writeHead(200, { "content-type": "text/event-stream" });
  const event = (type, data) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  if (anthropic) {
    event("message_start", { message: { id: "x", type: "message", role: "assistant", model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  }
  let block = false;
  const send = (delta, finish_reason = null) => {
    if (!anthropic) return sendOpenAi(delta, finish_reason);
    const call = delta.tool_calls?.[0];
    if (!block && (call || delta.content)) {
      block = true;
      event("content_block_start", { index: 0, content_block: call ? { type: "tool_use", id: call.id, name: call.function.name, input: {} } : { type: "text", text: "" } });
    }
    if (call) event("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: call.function.arguments } });
    if (delta.content) event("content_block_delta", { index: 0, delta: { type: "text_delta", text: delta.content } });
    if (finish_reason === null) return;
    event("content_block_stop", { index: 0 });
    event("message_delta", { delta: { stop_reason: finish_reason === "stop" ? "end_turn" : "tool_use" }, usage: { output_tokens: 1 } });
    event("message_stop", {});
  };
  const end = () => response.end(anthropic ? "" : "data: [DONE]\n\n");
  const sendOpenAi = (delta, finish_reason) =>
    response.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  const word = Object.keys(CALLS).find(has);
  if (word !== undefined && last.role === "user") {
    const [name, input] = CALLS[word];
    // The prompt lists memories as "- [id] text".
    if (word === "forget") input.id = /- \[([^\]]+)\]/.exec(body)?.[1] ?? "none";
    if (["tradd", "trread", "trbmi"].includes(word)) input.tracker = /- \[([^\]]+)\] 体重:/.exec(body)?.[1] ?? "none";
    if (word === "wasms" || word === "wanote") input.tracker = /- \[([^\]]+)\] 支出:/.exec(body)?.[1] ?? "none";
    if (word === "wasms") input.from = /wasms (\d+)/i.exec(words)?.[1];
    if (word === "trshow") input.id = /- \[([^\]]+)\] 体重:/.exec(body)?.[1] ?? "none";
    if (name === "schedule_create") input.first = soon(/It is [^(]*\(([^)]+)\)/.exec(body)?.[1] ?? "UTC");
    log(`calls ${name}`);
    const call = { index: 0, id: "call_1", type: "function", function: { name, arguments: JSON.stringify(input) } };
    send({ role: "assistant", tool_calls: [call] });
    send({}, "tool_calls");
    return end();
  }
  const evidence = "I live in Berlin";
  const changes = body.includes(evidence) ? [{ action: "add", kind: "profile", text: "The owner lives in Berlin", evidence }] : [];
  const answer = review ? [JSON.stringify({ changes })] : last.role === "tool" ? `The tool said **${last.content}**`.split(/(?<= )/) : pictures > 0 ? [`Saw pictures: ${pictures}`] : undefined;
  const [count, pause] = answer ? [answer.length, 50] : has("minutes") ? [32, 60_000] : has("slow") ? [20, 1_000] : [8, 200];
  const breaks = has("dead") || (has("break") && !broken.has(words));
  broken.add(words);
  let sent = 0;
  for (; sent < count && open; sent += 1) {
    if (breaks && sent === 3) {
      log("broke the connection");
      return response.destroy();
    }
    send({ role: "assistant", content: answer?.[sent] ?? `${anthropic ? "part" : "piece"} ${sent + 1} ` });
    await wait(pause);
  }
  if (open) {
    send({}, "stop");
    end();
  }
  log(`sent ${sent}${open ? "" : ", closed by the client"}`);
}).listen(8787, "127.0.0.1", () => console.log("fake model on 8787"));
