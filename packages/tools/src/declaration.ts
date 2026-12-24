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
  /** Android's names. On an iPhone the Swift module asks for what it needs. */
  permissions: string[];
  /** "android" and "ios". */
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

/** Something the app can draw in the chat, such as a tracker. The page ignores a kind it does not know. */
export interface Shown {
  kind: string;
  id: string;
}

export interface ToolOutcome {
  ok: boolean;
  text: string;
  /** What the owner sees in the chat below the result. The model does not get it. */
  shows?: Shown;
}

/** Lists tools and runs them. `prepare` covers permission and confirmation. */
export interface ToolSource {
  list(): ToolDeclaration[];
  prepare(call: ToolCall): Promise<Prepared>;
  /** Throws only when nobody knows whether the action happened. */
  run(call: ToolCall): Promise<ToolOutcome>;
}
