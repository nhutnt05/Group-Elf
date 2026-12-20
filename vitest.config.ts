import { defineConfig } from "vitest/config";

// convex-test needs the edge-runtime environment to match the Convex runtime.
// See node_modules/convex/docs/testing/convex-test.mdx.
export default defineConfig({
  test: {
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts", "src/**/*.test.ts"],
    server: { deps: { inline: ["convex-test", "@convex-dev/rate-limiter", "@convex-dev/batch-worker"] } },
  },
});
