import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@herdpocket/tools";

/** The C++ binding (apps/mobile/android/app/src/main/cpp/host.cpp). Messages are JSON text. */
interface Binding {
  send(message: string): void;
  onMessage(listener: (message: string) => void): void;
}

interface Reply {
  ok: boolean;
  text: string;
}

export interface Command {
  name: string;
  holdMs?: number;
}

/** Node's side of the connection to Kotlin. */
export class Host {
  private readonly binding: Binding;
  private readonly waiting = new Map<string, (reply: Reply) => void>();

  constructor(onCommand: (command: Command) => void) {
    const linked = process as unknown as { _linkedBinding(name: string): Binding };
    this.binding = linked._linkedBinding("herdpocket_host");
    this.binding.onMessage((text) => {
      const message = JSON.parse(text);
      if (message.type === "command") onCommand(message.command);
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

  async prepare(call: ToolCall): Promise<Prepared> {
    const reply = await this.host.request({ type: "prepare", ...call });
    return reply.ok ? { ok: true } : { ok: false, reason: reply.text };
  }

  run(call: ToolCall): Promise<ToolOutcome> {
    return this.host.request({ type: "run", id: call.id });
  }
}
