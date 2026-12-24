import { randomUUID } from "node:crypto";
import type { Prepared, ToolCall, ToolDeclaration, ToolMode, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { PageCommand, ToolView } from "./page.ts";
import type { WidgetEntry } from "./trackers.ts";
import type { Message } from "./watches.ts";

/** The C++ binding (apps/mobile/android/app/src/main/cpp/host.cpp, apps/mobile/ios/App/PokeBuddy/NodeHost.mm). Messages are JSON text. */
interface Binding {
  send(message: string): void;
  onMessage(listener: (message: string) => void): void;
}

interface Reply {
  ok: boolean;
  text: string;
}

/** The time of a schedule has come, or the owner wants to be reminded of one later. */
export interface ScheduleEvent {
  event: "due" | "snooze";
  /** Only for "snooze". */
  schedule: string;
}

/** Node's side of the connection to Kotlin, or to Swift on an iPhone. */
export class Host {
  private readonly binding: Binding;
  private readonly waiting = new Map<string, (reply: Reply) => void>();

  constructor(
    onCommand: (command: PageCommand) => void,
    onRecord: (entry: WidgetEntry) => Promise<void>,
    onMessage: (message: Message) => Promise<void>,
    onSchedule: (event: ScheduleEvent) => Promise<void>,
  ) {
    const linked = process as unknown as { _linkedBinding(name: string): Binding };
    this.binding = linked._linkedBinding("pokebuddy_host");
    this.binding.onMessage((text) => {
      const message = JSON.parse(text);
      if (message.type === "command") onCommand(message.command);
      if (message.type === "record" || message.type === "message" || message.type === "schedule") {
        const answer = (ok: boolean, text: string) => this.post({ type: "recorded", id: message.id, ok, text });
        const saved = message.type === "record" ? onRecord(message) : message.type === "message" ? onMessage(message) : onSchedule(message);
        saved.then(
          () => answer(true, ""),
          (error: unknown) => answer(false, error instanceof Error ? error.message : String(error)),
        );
      }
      if (message.type === "reply") {
        this.waiting.get(message.id)?.({ ok: message.ok === true, text: String(message.text) });
        this.waiting.delete(message.id);
      }
    });
  }

  post(message: { type: string } & Record<string, unknown>): void {
    this.binding.send(JSON.stringify(message));
  }

  request(message: { type: string; id: string } & Record<string, unknown>): Promise<Reply> {
    return new Promise((resolve) => {
      this.waiting.set(message.id, resolve);
      this.post(message);
    });
  }
}

/** The safety gate decides. Tools that run in Node bring the words for the card. */
export async function askGate(host: Host, call: ToolCall, question?: string): Promise<Prepared> {
  const reply = await host.request({ type: "prepare", ...call, question });
  return reply.ok ? { ok: true } : { ok: false, reason: reply.text };
}

/** What Kotlin knows about a tool. */
interface ToolState {
  declaration: ToolDeclaration;
  mode: ToolMode;
  permission: ToolView["permission"];
  /** True when a Kotlin module runs it. */
  native: boolean;
}

/** Every declared tool with the owner's choice, as Kotlin last reported it. */
export class ToolStates {
  private readonly host: Host;
  private states: ToolState[] = [];

  constructor(host: Host) {
    this.host = host;
  }

  async load(): Promise<void> {
    const reply = await this.host.request({ type: "tools", id: randomUUID() });
    if (!reply.ok) throw new Error(reply.text);
    this.states = JSON.parse(reply.text) as ToolState[];
  }

  declarations(native: boolean): ToolDeclaration[] {
    return this.states.filter((state) => state.native === native).map((state) => state.declaration);
  }

  isOn(tool: string): boolean {
    return this.states.some(({ declaration, mode }) => declaration.name === tool && mode !== "off");
  }

  views(): ToolView[] {
    return this.states.map(({ declaration, mode, permission }) => ({
      name: declaration.name,
      title: declaration.title,
      mode,
      canAllow: declaration.confirm !== "always",
      permission,
    }));
  }
}

/** Phone tools. Kotlin asks the owner in `prepare` and keeps the input that was agreed to. */
export class PhoneSource implements ToolSource {
  private readonly host: Host;
  private readonly declarations: ToolDeclaration[];

  constructor(host: Host, declarations: ToolDeclaration[]) {
    this.host = host;
    this.declarations = declarations;
  }

  list(): ToolDeclaration[] {
    return this.declarations;
  }

  prepare(call: ToolCall): Promise<Prepared> {
    return askGate(this.host, call);
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const { ok, text } = await this.host.request({ type: "run", id: call.id });
    return ok ? { ok, ...(JSON.parse(text) as Omit<ToolOutcome, "ok">) } : { ok, text };
  }
}
