import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import schema from "../convex/schema";
import { modules } from "./test.setup";

describe("GET /health", () => {
  test("returns ok and a timestamp", async () => {
    const t = convexTest(schema, modules);
    const res = await t.fetch("/health", { method: "GET" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; time: number };
    expect(body.ok).toBe(true);
    expect(typeof body.time).toBe("number");
  });
});

describe("schema", () => {
  test("a group row round-trips with the spec defaults", async () => {
    const t = convexTest(schema, modules);
    const group = await t.run(async (ctx) => {
      const id = await ctx.db.insert("groups", {
        photonSpaceId: "space-test",
        name: "Test family",
        currency: "VND",
        minorDigits: 0,
        shareToken: "a".repeat(24),
        locale: "vi",
        channel: "imessage",
        timezone: "Asia/Ho_Chi_Minh",
        paused: false,
        quietStartHour: 22,
        quietEndHour: 8,
        isDemo: false,
        createdAt: 0,
      });
      return await ctx.db.get("groups", id);
    });
    expect(group?.shareToken).toHaveLength(24);
  });

  // Smoke check that fast-check is wired; real property tests land with convex/lib (P1.3).
  test("fast-check runs", () => {
    // fc.assert is synchronous for a sync property.
    void fc.assert(fc.property(fc.integer(), (n) => n + 0 === n));
  });
});
