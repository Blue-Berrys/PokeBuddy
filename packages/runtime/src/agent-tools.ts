import type { AgentTool } from "@agentherd/herder-loop";
import { type ActionLog, type PipelineOptions, runTool } from "@pokebuddy/tools";

/** Model services do not allow dots in tool names. */
export const modelName = (tool: string): string => tool.replaceAll(".", "_");

/** The catalog as the loop sees it. `logFor` ties an action to the model's call. */
export function agentTools(
  options: Omit<PipelineOptions, "log">,
  logFor: (toolCallId: string) => ActionLog,
): AgentTool[] {
  return [...options.catalog.entries().values()].map(({ declaration }) => ({
    name: modelName(declaration.name),
    label: declaration.name,
    description: declaration.description,
    parameters: declaration.input,
    execute: async (toolCallId: string, input: unknown) => {
      const { state, text } = await runTool({ ...options, log: logFor(toolCallId) }, declaration.name, input);
      return {
        content: [{ type: "text" as const, text: `${state}: ${text}` }],
        details: { state },
        isError: state !== "done",
      };
    },
  }));
}
