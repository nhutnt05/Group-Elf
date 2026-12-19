"use node";
// Gate G4: does a @mastra/core Agent bundle and run in a Convex Node action?
// Day-1 spike, not product code.
//
// Docs: https://mastra.ai/docs/agents/overview.md
//   "use `import { Agent } from "@mastra/core/agent"`. The constructor takes
//    `{ id, name, instructions, model }`. The `model` property is a string."
//   "tools MUST be defined via `createTool()` with `id`, `description`,
//    `inputSchema` (zod), `execute()`."
//   "`openai/<model>` requires `OPENAI_API_KEY`" (key read from process.env,
//    which in a Convex action is the deployment's environment).
//   "console.log(response.toolCalls.map(call => call.payload.toolName))"
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { v } from "convex/values";
import { z } from "zod";
import { internalAction } from "../_generated/server";

function buildAgent(model: string) {
  // Same contract as the real tool (docs/03 §1.3): the model passes amount
  // TEXT; code parses it later. This spike only echoes what it received.
  const addExpense = createTool({
    id: "addExpense",
    description: "Record money someone paid for the group. Pass the amount exactly as written.",
    inputSchema: z.object({
      amountText: z.string().describe("The amount as the user wrote it, e.g. 1tr2, 500k, $45"),
      description: z.string().describe("What it was for"),
    }),
    outputSchema: z.object({ saved: z.boolean() }),
    execute: async () => ({ saved: true }),
  });

  return new Agent({
    id: "groupelf-spike",
    name: "GroupElf spike",
    instructions:
      "You are GroupElf in a family group chat. When someone says they paid for something, call addExpense. Reply in one short sentence.",
    model,
    tools: { addExpense },
  });
}

// Bundling-only check: no model call, no API key needed. Works on the
// anonymous local backend.
export const ping = internalAction({
  args: {},
  returns: v.object({ constructed: v.boolean(), agentName: v.string() }),
  handler: async () => {
    const agent = buildAgent("openai/gpt-6-luna");
    return { constructed: true, agentName: agent.name };
  },
});

// Full check: one real model call with a tool. Needs the provider key for
// `model` set with `npx convex env set`.
export const run = internalAction({
  args: { text: v.string(), model: v.string() },
  returns: v.object({
    reply: v.string(),
    toolCalls: v.array(v.object({ name: v.string(), args: v.string() })),
    ms: v.number(),
  }),
  handler: async (_ctx, { text, model }) => {
    const started = Date.now();
    const response = await buildAgent(model).generate(text);
    return {
      reply: response.text,
      toolCalls: response.toolCalls.map((call) => ({
        name: call.payload.toolName,
        args: JSON.stringify(call.payload.args),
      })),
      ms: Date.now() - started,
    };
  },
});
