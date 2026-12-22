import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import type { MemoryView } from "./page.ts";
import type { Store } from "./store.ts";

/** How much of the memory goes into every prompt. The rest is found with memory.search. */
const PROMPT_CHARACTERS = 4_000;

const line = ({ id, text }: MemoryView): string => `- [${id}] ${text.replace(/\s+/g, " ")}`;

/** The newest memories, for the system prompt. */
export function promptMemories(store: Store): string {
  const lines: string[] = [];
  let size = 0;
  for (const memory of store.memories()) {
    const next = line(memory);
    size += next.length;
    if (size > PROMPT_CHARACTERS) {
      lines.push("There are more. Use memory_search to find them.");
      break;
    }
    lines.push(next);
  }
  return lines.join("\n");
}

/** Memory tools. They run in Node; the safety gate still decides whether to ask the owner. */
export class MemorySource implements ToolSource {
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
    const input = call.input as { id?: string; text?: string; query?: string };
    if (call.tool !== "memory.remove") return this.ask(call, input.text ?? input.query ?? "");
    const memory = this.store.memory(input.id ?? "");
    if (memory === undefined) return { ok: false, reason: "There is no memory with this id" };
    return this.ask(call, `忘记这条记忆？\n${memory.text}`);
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const input = call.input as { id: string; text: string; query: string };
    switch (call.tool) {
      case "memory.write":
        return { ok: true, text: `Remembered as ${this.store.addMemory(input.text)}` };
      case "memory.remove":
        this.store.deleteMemory(input.id);
        return { ok: true, text: "Forgotten" };
      case "memory.search": {
        const words = input.query.toLowerCase().split(/\s+/).filter(Boolean);
        const found = this.store.memories().filter(({ text }) => words.some((word) => text.toLowerCase().includes(word)));
        return { ok: true, text: found.slice(0, 20).map(line).join("\n") || "Nothing found" };
      }
      default:
        return { ok: false, text: "Unknown memory tool" };
    }
  }
}
