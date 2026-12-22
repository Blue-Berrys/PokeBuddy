// A fake OpenAI-compatible service for the checks of plan 001.
// "short": 8 pieces, 200 ms apart. "minutes": 32 pieces, one a minute.
import { createServer } from "node:http";

createServer(async (request, response) => {
  let body = "";
  for await (const part of request) body += part;
  const { model } = JSON.parse(body);
  const [count, wait] = model === "minutes" ? [32, 60_000] : [8, 200];
  let open = true;
  response.on("close", () => {
    open = false;
  });
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (delta, finish_reason = null) =>
    response.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  let sent = 0;
  for (; sent < count && open; sent += 1) {
    send({ role: "assistant", content: `piece ${sent + 1} ` });
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  if (open) {
    send({}, "stop");
    response.end("data: [DONE]\n\n");
  }
  console.log(new Date().toISOString(), model, `sent ${sent}`, open ? "complete" : "closed by the client");
}).listen(8787, "127.0.0.1", () => console.log("fake model on 8787"));
