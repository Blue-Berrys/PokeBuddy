/** What a tool says about itself (docs/spec/03-tools.md). Kotlin reads the same JSON. */
export interface ToolDeclaration {
  name: string;
  version: number;
  /** Its name for the owner. */
  title: string;
  description: string;
  /** JSON Schema of the input. */
  input: object;
  effect: "read" | "write";
  confirm: "ask" | "allow" | "always";
  permissions: string[];
  platforms: string[];
  retry: "safe" | "never";
}

/** The owner's choice for a tool. Kotlin keeps it and has the last word. */
export type ToolMode = "off" | "ask" | "allow";

export interface ToolCall {
  id: string;
  tool: string;
  input: unknown;
}

export type Prepared = { ok: true } | { ok: false; reason: string };

export interface ToolOutcome {
  ok: boolean;
  text: string;
}

/** Lists tools and runs them. `prepare` covers permission and confirmation. */
export interface ToolSource {
  list(): ToolDeclaration[];
  prepare(call: ToolCall): Promise<Prepared>;
  /** Throws only when nobody knows whether the action happened. */
  run(call: ToolCall): Promise<ToolOutcome>;
}
