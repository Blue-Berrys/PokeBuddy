import type { Prepared, ToolCall, ToolDeclaration, ToolOutcome, ToolSource } from "@pokebuddy/tools";
import { memoryProblem, sameWords, search } from "./memory-rules.ts";
import type { MemoryKind, MemoryView } from "./page.ts";
import type { Store } from "./store.ts";

/** How much of the memory goes into every prompt. The rest is found with memory.search. */
const PROMPT_CHARACTERS = 4_000;

export const memoryLine = ({ id, kind, text }: MemoryView): string => `- [${id}] (${kind}) ${text.replace(/\s+/g, " ")}`;

/** The newest memories, for the system prompt. */
export function promptMemories(store: Store): string {
  const lines: string[] = [];
  let size = 0;
  for (const memory of store.memories()) {
    const next = memoryLine(memory);
    size += next.length;
    if (size > PROMPT_CHARACTERS) {
      lines.push("There are more. Use memory_search to find them.");
      break;
    }
    lines.push(next);
  }
  return lines.join("\n");
}

interface Input {
  id?: string;
  kind: MemoryKind;
  text: string;
  evidence: string;
  query: string;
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
    const { id, kind, text, evidence, query } = call.input as Input;
    if (call.tool === "memory.search") return this.ask(call, query);
    const memory = id === undefined ? undefined : this.store.memory(id);
    if (id !== undefined && memory === undefined) return { ok: false, reason: "There is no memory with this id" };
    if (call.tool === "memory.remove") return this.ask(call, `忘记这条记忆？\n${memory?.text}`);
    const conversation = this.store.newestConversation();
    const typed = conversation === null ? [] : this.store.wordsAfter(conversation, 0).filter(({ role }) => role === "owner");
    const problem = memoryProblem(memory?.kind ?? kind, text, evidence, typed.map((words) => words.text));
    return problem === undefined ? this.ask(call, text) : { ok: false, reason: problem };
  }

  async run(call: ToolCall): Promise<ToolOutcome> {
    const { id, kind, text, evidence, query } = call.input as Input;
    switch (call.tool) {
      case "memory.write": {
        const same = this.store.memories().find((memory) => memory.id !== id && sameWords(memory.text, text));
        if (same !== undefined) return { ok: true, text: `Already remembered as ${same.id}` };
        const change = id === undefined ? { action: "add" as const, kind, text, evidence } : { action: "replace" as const, id, text, evidence };
        return { ok: true, text: `Remembered as ${this.store.changeMemories([change])[0]}` };
      }
      case "memory.remove":
        this.store.forgetMemory(id ?? "");
        return { ok: true, text: "Forgotten" };
      case "memory.search":
        return { ok: true, text: search(this.store.memories(), query).slice(0, 20).map(memoryLine).join("\n") || "Nothing found" };
      default:
        return { ok: false, text: "Unknown memory tool" };
    }
  }
}
