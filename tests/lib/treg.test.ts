import { describe, expect, test } from "vitest";
import { WRAPPED_PROMPT, pollId, readTask, wrappedBody } from "../../convex/../convex/lib/treg";

describe("treg helpers", () => {
  test("the picture prompt asks for no text or numbers", () => {
    expect(WRAPPED_PROMPT).toMatch(/no text/);
    expect(WRAPPED_PROMPT).toMatch(/no numbers/);
    expect(wrappedBody().input).toMatchObject({ num_outputs: 1, output_format: "webp" });
  });

  test("Replicate prediction states", () => {
    expect(readTask({ id: "p1", status: "starting", output: null })).toEqual({ state: "pending" });
    expect(readTask({ id: "p1", status: "processing" })).toEqual({ state: "pending" });
    expect(readTask({ status: "succeeded", output: ["https://x.test/a.webp"] })).toEqual({ state: "done", imageUrl: "https://x.test/a.webp" });
    expect(readTask({ status: "succeeded", output: "https://x.test/b.webp" })).toEqual({ state: "done", imageUrl: "https://x.test/b.webp" });
    expect(readTask({ status: "failed", error: "NSFW" })).toEqual({ state: "failed", reason: "treg: failed (NSFW)" });
    expect(readTask({ status: "canceled" }).state).toBe("failed");
    expect(readTask({ status: "succeeded", output: [] }).state).toBe("failed");
  });

  test("wrapped shapes and treg refusals", () => {
    expect(readTask({ result: { status: "succeeded", output: ["https://x.test/c.webp"] } })).toEqual({
      state: "done",
      imageUrl: "https://x.test/c.webp",
    });
    expect(readTask({ error: "route_max_cost", message: "Too expensive" })).toEqual({ state: "failed", reason: "treg: Too expensive" });
    expect(readTask(null).state).toBe("failed");
    expect(readTask({ status: "succeeded", output: ["javascript:alert(1)"] }).state).toBe("failed");
  });

  test("GET /tasks answer (shape seen live 2026-12-20): prediction as a JSON string in response.body", () => {
    const prediction = { id: "pred1", status: "succeeded", output: ["https://outputs.test/x.webp"], error: null };
    const task = (status: string, body: unknown) => ({
      call_id: "call1",
      endpoint_id: "replicate.image-gen.flux-schnell",
      state: status,
      status,
      response: { source: "poll", http_status: 200, content_type: "application/json; charset=utf-8", body: JSON.stringify(body) },
    });
    expect(readTask(task("succeeded", prediction))).toEqual({ state: "done", imageUrl: "https://outputs.test/x.webp" });
    expect(readTask(task("processing", { ...prediction, status: "processing", output: null }))).toEqual({ state: "pending" });
    expect(readTask(task("failed", { ...prediction, status: "failed", output: null })).state).toBe("failed");
    expect(readTask({ status: "succeeded", response: { body: "not json" } }).state).toBe("failed");
    expect(readTask({ status: "processing", response: { body: "" } })).toEqual({ state: "pending" });
  });

  test("poll id: Treg call id header first, else the prediction id", () => {
    expect(pollId("call_1", { id: "p1" })).toBe("call_1");
    expect(pollId(null, { id: "p1" })).toBe("p1");
    expect(pollId(null, {})).toBeUndefined();
  });
});
