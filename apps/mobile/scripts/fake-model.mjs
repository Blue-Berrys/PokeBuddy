// A fake OpenAI-compatible service for checks on the emulator. The owner's last words choose the answer:
// a word of CALLS calls that tool, "break" loses the connection once, "dead" always, "slow" takes 20 seconds,
// "refuse" is a refused key, "minutes" sends 32 pieces, one a minute.
import { createServer } from "node:http";

const CALLS = {
  alarm: ["alarm_set", { time: "07:00", label: "PokeBuddy" }],
  calnew: ["calendar_create", { title: "Dentist", start: "2027-01-05T10:00", end: "2027-01-05T10:30", location: "Main St" }],
  callist: ["calendar_list", { from: "2027-01-05T00:00", to: "2027-01-06T00:00" }],
  clip: ["clipboard_write", { text: "copied by the Herder" }],
  notify: ["notify_show", { title: "Tea is ready", text: "From the Herder" }],
  mapnav: ["map_navigate", { destination: "Main Station" }],
  remember: ["memory_write", { text: "The owner likes tea" }],
  recall: ["memory_search", { query: "tea" }],
  forget: ["memory_remove", {}],
  trnew: ["tracker_create", { name: "体重", fields: [{ name: "体重", type: "number", unit: "kg" }, { name: "备注", type: "text" }], view: "line" }],
  tradd: ["tracker_add", { values: { 体重: 73.5 }, at: "2026-12-01T08:00" }],
  trread: ["tracker_read", {}],
};
const broken = new Set();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

createServer(async (request, response) => {
  let body = "";
  for await (const part of request) body += part;
  const { model, messages } = JSON.parse(body);
  const last = messages.at(-1);
  const words = JSON.stringify(messages.findLast((m) => m.role === "user")?.content ?? "");
  const has = (word) => words.includes(word);
  const log = (what) => console.log(new Date().toISOString(), words, `after ${last.role}:`, what);
  let open = true;
  response.on("close", () => {
    open = false;
  });
  if (has("refuse")) {
    log("401");
    response.writeHead(401, { "content-type": "application/json" });
    return response.end(JSON.stringify({ error: { message: `Incorrect API key: ${request.headers.authorization}` } }));
  }
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (delta, finish_reason = null) =>
    response.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  const word = Object.keys(CALLS).find(has);
  if (word !== undefined && last.role === "user") {
    const [name, input] = CALLS[word];
    // The prompt lists memories as "- [id] text".
    if (word === "forget") input.id = /- \[([^\]]+)\]/.exec(JSON.stringify(messages))?.[1] ?? "none";
    if (word === "tradd" || word === "trread") input.tracker = /- \[([^\]]+)\] 体重:/.exec(JSON.stringify(messages))?.[1] ?? "none";
    log(`calls ${name}`);
    const call = { index: 0, id: "call_1", type: "function", function: { name, arguments: JSON.stringify(input) } };
    send({ role: "assistant", tool_calls: [call] });
    send({}, "tool_calls");
    return response.end("data: [DONE]\n\n");
  }
  const answer = last.role === "tool" ? `The tool said **${last.content}**`.split(/(?<= )/) : undefined;
  const [count, pause] = answer ? [answer.length, 50] : has("minutes") ? [32, 60_000] : has("slow") ? [20, 1_000] : [8, 200];
  const breaks = has("dead") || (has("break") && !broken.has(words));
  broken.add(words);
  let sent = 0;
  for (; sent < count && open; sent += 1) {
    if (breaks && sent === 3) {
      log("broke the connection");
      return response.destroy();
    }
    send({ role: "assistant", content: answer?.[sent] ?? `piece ${sent + 1} ` });
    await wait(pause);
  }
  if (open) {
    send({}, "stop");
    response.end("data: [DONE]\n\n");
  }
  log(`sent ${sent}${open ? "" : ", closed by the client"}`);
}).listen(8787, "127.0.0.1", () => console.log("fake model on 8787"));
