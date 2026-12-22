// A fake OpenAI-compatible service for checks on the emulator. The owner's last words choose the answer:
// "alarm" calls alarm.set, "break" loses the connection once, "dead" always, "slow" takes 20 seconds,
// "refuse" is a refused key, "minutes" sends 32 pieces, one a minute.
import { createServer } from "node:http";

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
  if (has("alarm") && last.role === "user") {
    log("calls alarm_set");
    const call = { index: 0, id: "call_1", type: "function", function: { name: "alarm_set", arguments: JSON.stringify({ time: "07:00", label: "PokeBuddy" }) } };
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
