import type { AgentTool } from "@agentherd/herder-loop";
import { type PipelineOptions, runTool } from "@herdpocket/tools";

/** The catalog as the loop sees it. Model services do not allow dots in tool names. */
export function agentTools(options: PipelineOptions): AgentTool[] {
  return [...options.catalog.entries().values()].map(({ declaration }) => ({
    name: declaration.name.replaceAll(".", "_"),
    label: declaration.name,
    description: declaration.description,
    parameters: declaration.input,
    execute: async (_id: string, input: unknown) => {
      const { state, text } = await runTool(options, declaration.name, input);
      return {
        content: [{ type: "text" as const, text: `${state}: ${text}` }],
        details: { state },
        isError: state !== "done",
      };
    },
  }));
}
