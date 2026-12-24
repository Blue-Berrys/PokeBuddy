import type { AgentTool } from "@agentherd/herder-loop";
import { type ActionLog, type PipelineOptions, runTool } from "@pokebuddy/tools";

/** Model services do not allow dots in tool names. */
export const modelName = (tool: string): string => tool.replaceAll(".", "_");

/** The catalog as the loop sees it. `logFor` ties an action to the model's call. */
export function agentTools(
  options: Omit<PipelineOptions, "log">,
  logFor: (toolCallId: string) => ActionLog,
  readOnly = false,
): AgentTool[] {
  const entries = [...options.catalog.entries().values()].filter(({ declaration }) => !readOnly || declaration.effect === "read");
  return entries.map(({ declaration }) => ({
    name: modelName(declaration.name),
    label: declaration.name,
    description: declaration.description,
    parameters: declaration.input,
    execute: async (toolCallId: string, input: unknown) => {
      const { state, text, shows } = await runTool({ ...options, log: logFor(toolCallId) }, declaration.name, input);
      return {
        content: [{ type: "text" as const, text: `${state}: ${text}` }],
        // Saved with the message, but not sent to the model.
        details: { state, ...(shows === undefined ? {} : { shows }) },
        isError: state !== "done",
      };
    },
  }));
}
