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
  },
});

export default app;
