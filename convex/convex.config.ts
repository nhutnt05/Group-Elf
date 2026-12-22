import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";

// Environment variables the app reads (names in .env.example, values via
// `npx convex env set`). Optional until each feature is switched on, so a
// deploy never fails just because a partner key is not set yet.
const app = defineApp({
  env: {
    // Photon / Spectrum (docs/03 §2). spectrum-ts also reads the first two
    // from process.env inside Node actions.
    SPECTRUM_PROJECT_ID: v.optional(v.string()),
    SPECTRUM_PROJECT_SECRET: v.optional(v.string()),
    SPECTRUM_WEBHOOK_SECRET: v.optional(v.string()),
    // Privacy: HMAC key for sender ids and the key behind sealed DM targets.
    // The webhook answers 500 until it is set.
    SENDER_HASH_SECRET: v.optional(v.string()),
    // Public URL of the web board, for the "<url>/g/<shareToken>" link.
    PUBLIC_APP_URL: v.optional(v.string()),
    // Mastra model id "provider/model" (docs/03 §1.1). The provider's key
    // (e.g. OPENAI_API_KEY) is read by Mastra from process.env itself.
    // Read in agent.data.begin (default runtime): on dev, Node actions kept a
    // stale value after `npx convex env set AGENT_MODEL …`.
    AGENT_MODEL: v.optional(v.string()),
    // Direct provider key for "anthropic/…" models (Mastra reads it itself);
    // not needed when AGENT_MODEL goes through the Mastra gateway ("mastra/…").
    ANTHROPIC_API_KEY: v.optional(v.string()),
    // Optional Anthropic-format relay (Mastra reads <PROVIDER>_BASE_URL itself),
    // e.g. https://api.llmsrelay.com/v1 — then ANTHROPIC_API_KEY is the relay key.
    ANTHROPIC_BASE_URL: v.optional(v.string()),
    // AssemblyAI (docs/03 §3): voice notes → transcript.
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    // Firecrawl (docs/03 §4): product links → price. Anchor Browser (§9a) is
    // the fallback for pages Firecrawl can't price.
    FIRECRAWL_API_KEY: v.optional(v.string()),
    ANCHORBROWSER_API_KEY: v.optional(v.string()),
    // Sentry for Node actions (docs/03 §8): errors only, ids only. Off when unset.
    SENTRY_DSN: v.optional(v.string()),
    SENTRY_ENVIRONMENT: v.optional(v.string()), // "production" on the prod deployment
    // Treg model gateway (docs/03 §9c): "Family Wrapped" card image. Header
    // X-Treg-Token; the docs call the variable TREG_TOKEN.
    TREG_TOKEN: v.optional(v.string()),
    // Supermemory (docs/03 §5): facts about members (sizes, allergies, likes)
    // for wish warnings and gift ideas. Off until set; the local `memories`
    // table works without it.
    SUPERMEMORY_API_KEY: v.optional(v.string()),
  },
});

// @convex-dev/rate-limiter: the public "Try it now" chat and Wrapped cards.
app.use(rateLimiter);

export default app;
