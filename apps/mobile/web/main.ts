import { type PluginListenerHandle, registerPlugin } from "@capacitor/core";

interface Report {
  name: string;
  ok: boolean;
  detail: string;
}

interface RuntimePlugin {
  send(options: { command: { name: string; holdMs?: number } }): Promise<void>;
  addListener(event: "event", listener: (report: Report) => void): Promise<PluginListenerHandle>;
}

const runtime = registerPlugin<RuntimePlugin>("Runtime");
const buttons = document.querySelector("#buttons") as HTMLElement;
const log = document.querySelector("#log") as HTMLElement;

const commands = [
  { label: "node", name: "node" },
  { label: "sqlite", name: "sqlite" },
  { label: "loop", name: "loop" },
  { label: "stream", name: "stream" },
  { label: "abort", name: "abort" },
  { label: "alarm", name: "alarm" },
  { label: "alarm-hold", name: "alarm", holdMs: 20_000 },
  { label: "actions", name: "actions" },
  { label: "background", name: "background" },
];
for (const { label, ...command } of commands) {
  const button = document.createElement("button");
  button.textContent = label;
  button.onclick = () => runtime.send({ command });
  buttons.append(button);
}

await runtime.addListener("event", ({ name, ok, detail }) => {
  const row = document.createElement("li");
  row.textContent = `${ok ? "OK" : "FAIL"} ${name}: ${detail}`;
  log.prepend(row);
});
