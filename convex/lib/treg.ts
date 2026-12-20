// Treg model gateway (docs/03 §9c). Pure helpers; the HTTP call is in
// integrations/treg.ts. Docs read 2026-12-20:
//   https://treg.to/docs: base "https://treg.to"; "Prefix any catalogued endpoint id with `/call/`";
//     "Authenticated requests carry `X-Treg-Token: <token>`"; "You make the real upstream
//     request — the provider's own path, its own parameters, its own response."
//   https://treg.to/skill.md: "Video and image generation is an asynchronous task.";
//     "Result URLs expire. Download promptly"; "send an `Idempotency-Key`".
//   https://treg.to/catalog/platforms/image-gen (replicate.image-gen.flux-schnell):
//     input { prompt, num_outputs, aspect_ratio, output_format }; async
//     {"status":{"path":"status","success":["succeeded"],"failure":["failed","canceled"]},
//      "result":{"path":"output"},"interval":2}; $0.003 per image.
//   https://treg.to/openapi.json: `GET /tasks/{call_id}` "Poll the task once".
// Verified with a live call (2026-12-20): the submit answers 201 with the
// Replicate prediction (`status: "processing"`, `output: null`) and headers
// `x-treg-call-id`, `x-treg-cost-micro: 3000`, `x-treg-async: {"id_from":"id",
// "poll":{"endpoint":"replicate.predictions.get",…},"status":{"path":"status",
// "success":["succeeded"],…},"result":{"path":"output"},"interval":2}`.
// `GET /tasks/<call id>` answers `{call_id, state, status, response: {source,
// http_status, content_type, body}}` where `body` is the prediction as a JSON
// STRING. A team-scoped token needs no `X-Treg-Org`.

export const TREG_BASE = "https://treg.to";
export const WRAPPED_MODEL = "replicate.image-gen.flux-schnell";
export const POLL_EVERY_MS = 2_000; // the catalog's "interval": 2
export const GENERATE_TIMEOUT_MS = 90_000;
export const MAX_COST_USD = "0.02"; // X-Treg-Route-Max-Cost: refuse anything pricier

/** The picture only: cosy and festive, NO text. Real numbers are HTML on top. */
export const WRAPPED_PROMPT =
  "Festive illustrated holiday card background, cozy family living room at night, " +
  "decorated christmas tree, wrapped gifts, warm fairy lights, soft snow outside the window, " +
  "flat illustration, rich deep navy, cream and holly green palette, generous empty space in the upper half, " +
  "no text, no letters, no numbers, no words, no people's faces";

export function wrappedBody(prompt: string = WRAPPED_PROMPT) {
  return { input: { prompt, num_outputs: 1, aspect_ratio: "4:5", output_format: "webp" } };
}

export type TaskState =
  | { state: "done"; imageUrl: string }
  | { state: "pending" }
  | { state: "failed"; reason: string };

const SUCCESS = new Set(["succeeded", "success", "completed", "done"]);
const FAILURE = new Set(["failed", "canceled", "cancelled", "error"]);

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

function firstUrl(x: unknown): string | undefined {
  if (typeof x === "string") return /^https?:\/\//.test(x) ? x : undefined;
  if (Array.isArray(x)) for (const y of x) if (typeof y === "string" && /^https?:\/\//.test(y)) return y;
  if (isObj(x) && typeof x.url === "string") return firstUrl(x.url);
  return undefined;
}

/**
 * Reads a Replicate prediction relayed by Treg (`status`, `output`): the
 * submit answer, or the `GET /tasks` answer with the prediction as a JSON
 * string in `response.body`. Also accepts it under `result` (CLI `--json`).
 */
export function readTask(body: unknown): TaskState {
  if (!isObj(body)) return { state: "failed", reason: "treg: empty answer" };
  // GET /tasks/<call id>: the provider's answer is a JSON string in response.body.
  if (isObj(body.response) && typeof body.response.body === "string") {
    const top = typeof body.status === "string" ? body.status.toLowerCase() : "";
    if (FAILURE.has(top)) return { state: "failed", reason: `treg: ${top}` };
    let inner: unknown;
    try {
      inner = JSON.parse(body.response.body);
    } catch {
      return SUCCESS.has(top) ? { state: "failed", reason: "treg: unreadable task answer" } : { state: "pending" };
    }
    return readTask(inner);
  }
  if (isObj(body.result) && !("status" in body)) return readTask(body.result);
  if (body.error && typeof body.message === "string") return { state: "failed", reason: `treg: ${body.message}`.slice(0, 300) };
  const status = typeof body.status === "string" ? body.status.toLowerCase() : undefined;
  const url = firstUrl(body.output);
  if (status && FAILURE.has(status)) {
    return { state: "failed", reason: `treg: ${status}${typeof body.error === "string" ? ` (${body.error})` : ""}`.slice(0, 300) };
  }
  if (url && (!status || SUCCESS.has(status))) return { state: "done", imageUrl: url };
  if (status && SUCCESS.has(status)) return { state: "failed", reason: "treg: succeeded without an image" };
  return { state: "pending" };
}

/** Which id to poll: Treg's call id header, else the prediction id. */
export function pollId(callIdHeader: string | null, body: unknown): string | undefined {
  if (callIdHeader) return callIdHeader;
  if (isObj(body) && typeof body.id === "string") return body.id;
  return undefined;
}
