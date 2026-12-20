"use node";
// Treg (docs/03 §9c): one image from a text prompt, over plain HTTP (Treg has
// no npm SDK; its docs document raw HTTP). See lib/treg.ts for the doc quotes.
import { env } from "../_generated/server";
import {
  GENERATE_TIMEOUT_MS,
  MAX_COST_USD,
  POLL_EVERY_MS,
  TREG_BASE,
  WRAPPED_MODEL,
  pollId,
  readTask,
  wrappedBody,
} from "../lib/treg";

export type ImageResult =
  | { ok: true; bytes: ArrayBuffer; mimeType: string; model: string }
  | { ok: false; reason: string; configured: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function json(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/** Never throws. `idempotencyKey` makes a retried submit reuse the same task. */
export async function generateWrappedImage(idempotencyKey: string): Promise<ImageResult> {
  const token = env.TREG_TOKEN;
  if (!token) return { ok: false, reason: "TREG_TOKEN is not set", configured: false };
  const deadline = Date.now() + GENERATE_TIMEOUT_MS;
  const headers = { "X-Treg-Token": token, "Content-Type": "application/json" };
  try {
    const submit = await fetch(`${TREG_BASE}/call/${WRAPPED_MODEL}`, {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": idempotencyKey, "X-Treg-Route-Max-Cost": MAX_COST_USD },
      body: JSON.stringify(wrappedBody()),
    });
    let body = await json(submit);
    if (!submit.ok) {
      const msg = typeof (body as { message?: unknown })?.message === "string" ? (body as { message: string }).message : "";
      return { ok: false, reason: `treg ${submit.status}${msg ? `: ${msg}` : ""}`.slice(0, 300), configured: true };
    }
    const id = pollId(submit.headers.get("X-Treg-Call-Id"), body);
    let task = readTask(body);
    while (task.state === "pending") {
      if (!id) return { ok: false, reason: "treg: no task id to poll", configured: true };
      if (Date.now() + POLL_EVERY_MS > deadline) return { ok: false, reason: "treg: timed out", configured: true };
      await sleep(POLL_EVERY_MS);
      const poll = await fetch(`${TREG_BASE}/tasks/${encodeURIComponent(id)}`, { headers });
      body = await json(poll);
      task = poll.ok ? readTask(body) : { state: "failed", reason: `treg poll ${poll.status}` };
    }
    if (task.state === "failed") return { ok: false, reason: task.reason, configured: true };

    // "Result URLs expire … treg never stores generated media": copy it now.
    const image = await fetch(task.imageUrl);
    if (!image.ok) return { ok: false, reason: `image download ${image.status}`, configured: true };
    return { ok: true, bytes: await image.arrayBuffer(), mimeType: image.headers.get("content-type") ?? "image/webp", model: WRAPPED_MODEL };
  } catch (err) {
    return { ok: false, reason: (err instanceof Error ? err.message : String(err)).slice(0, 300), configured: true };
  }
}
