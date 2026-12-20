// Rate limits (@convex-dev/rate-limiter). The "Try it now" web chat is public
// and every message can cost an LLM call, so it is limited per browser and
// overall. Wrapped cards cost an image generation (docs/03 §9c caps).
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const WEB_MESSAGES_PER_10_MIN = 20;

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Per browser (key = random client id kept in localStorage).
  webMessage: { kind: "fixed window", rate: WEB_MESSAGES_PER_10_MIN, period: 10 * MINUTE },
  webUpload: { kind: "fixed window", rate: 10, period: 10 * MINUTE },
  // Everyone together: caps the demo's model and AssemblyAI spend.
  webAll: { kind: "fixed window", rate: 300, period: 10 * MINUTE },
  // Per group (key = groupId): 3 cards a day, the demo group 20 an hour.
  wrappedCard: { kind: "fixed window", rate: 3, period: 24 * HOUR },
  wrappedDemo: { kind: "fixed window", rate: 20, period: HOUR },
});
