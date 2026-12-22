"use node";
// The GroupElf agent (docs/03 §1.1). Mastra docs:
// https://mastra.ai/docs/agents/overview.md — `new Agent({ id, name, instructions, model, tools })`,
// model is a "provider/model" string; tools via `createTool({ id, description, inputSchema, execute })`.
// Installed @mastra/core 1.91: `execute(inputData, context)`; `generate(prompt, { maxSteps })`
// (5 steps when unset); `response.toolCalls[i].payload.{toolName,args}`.
// The agent is registered on a Mastra instance and read back with
// `getAgentById` (https://mastra.ai/reference/core/mastra-class.md): that is how
// Mastra gives an agent the instance's shared services. One instance per agent
// run: a Convex action keeps no state between calls, so the logger and the
// background workers are off (`logger: false`, `workers: false`).
import { Mastra } from "@mastra/core";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import type { ToolResult } from "../activity";
import { SYSTEM_PROMPT } from "./prompts";
import { TOOL_NAMES, TOOL_SPECS, type ToolName } from "./toolSpecs";

export type Executors = { [N in ToolName]: (args: Record<string, unknown>) => Promise<ToolResult> };

const resultSchema = z.object({ ok: z.boolean(), message: z.string() });

export const AGENT_ID = "groupelf";

export function buildAgent(model: string, executors: Executors): Agent {
  const tools = Object.fromEntries(
    TOOL_NAMES.map((name) => [
      name,
      createTool({
        id: name,
        description: TOOL_SPECS[name].description,
        inputSchema: TOOL_SPECS[name].inputSchema,
        outputSchema: resultSchema,
        execute: async (input) => await executors[name](input as Record<string, unknown>),
      }),
    ]),
  );
  const groupElf = new Agent({ id: AGENT_ID, name: "GroupElf", instructions: SYSTEM_PROMPT, model, tools });
  const mastra = new Mastra({ agents: { groupElf }, logger: false, workers: false });
  return mastra.getAgentById(AGENT_ID);
}

/** Tool-call loop budget: one action + one reply, with room for one retry. */
export const MAX_STEPS = 4;
