import type { Prepared, Shown, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { Store } from "./store.ts";

/** Lets the Herder put a piece of the app into the chat. It names what to show; the app draws it (ADR 0014). */
export class UiSource implements ToolSource {
  private readonly store: Store;
  private readonly declarations: ToolDeclaration[];
  private readonly ask: (call: ToolCall, question: string) => Promise<Prepared>;

  constructor(store: Store, declarations: ToolDeclaration[], ask: (call: ToolCall, question: string) => Promise<Prepared>) {
    this.store = store;
    this.declarations = declarations;
    this.ask = ask;
  }

  list(): ToolDeclaration[] {
    return this.declarations;
  }

  async prepare(call: ToolCall): Promise<Prepared> {
    const { kind, id } = call.input as Shown;
    const tracker = kind === "tracker" ? this.store.trackers().find((candidate) => candidate.id === id) : undefined;
    return tracker === undefined ? { ok: false, reason: `There is no ${kind} with this id` } : this.ask(call, tracker.name);
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const { kind, id } = call.input as Shown;
    return { ok: true, text: "The owner sees it in the chat now", shows: { kind, id } };
  }
}
