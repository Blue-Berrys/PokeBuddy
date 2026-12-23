import type { ToolCatalog } from "./catalog.ts";
import type { Shown, ToolCall, ToolDeclaration } from "./declaration.ts";

export type ActionEnd = "done" | "failed" | "unsure";

export interface ActionLog {
  start(call: ToolCall): void;
  end(id: string, state: ActionEnd, text: string): void;
}

export interface PipelineResult {
  state: ActionEnd | "refused";
  text: string;
  /** Only for "done". */
  shows?: Shown;
}

export interface PipelineOptions {
  catalog: ToolCatalog;
  log: ActionLog;
  /** The problem with the input, or undefined. */
  validate(declaration: ToolDeclaration, input: unknown): string | undefined;
}

/** The one way to run a tool: check, prepare, record, run, record. */
export async function runTool(
  options: PipelineOptions,
  tool: string,
  input: unknown,
): Promise<PipelineResult> {
  const entry = options.catalog.entries().get(tool);
  if (entry === undefined) return { state: "refused", text: `Unknown tool ${tool}` };
  const problem = options.validate(entry.declaration, input);
  if (problem !== undefined) return { state: "refused", text: problem };

  const call: ToolCall = { id: crypto.randomUUID(), tool, input };
  const prepared = await entry.source.prepare(call);
  if (!prepared.ok) return { state: "refused", text: prepared.reason };

  options.log.start(call);
  let result: { state: ActionEnd; text: string; shows?: Shown };
  try {
    const { ok, text, shows } = await entry.source.run(call);
    result = { state: ok ? "done" : "failed", text, ...(ok && shows !== undefined ? { shows } : {}) };
  } catch (error) {
    result = { state: "unsure", text: error instanceof Error ? error.message : String(error) };
  }
  options.log.end(call.id, result.state, result.text);
  return result;
}
