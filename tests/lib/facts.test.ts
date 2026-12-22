import { describe, expect, test } from "vitest";
import { cleanFact, memberNamespace, mergeFacts, NAMESPACE_RE, sizesIn, warningNote, wishWarnings } from "../../convex/lib/facts";

describe("memberNamespace (docs/03 §5)", () => {
  test("ids only, valid for Supermemory v5 (≤ 100 chars, [A-Za-z0-9_:-])", () => {
    const ns = memberNamespace("k17c9xq0w2m4h8yvn3g5r6t1ja7d2e4f", "j97b3n5w8x2c4v6m1q9z0p7r5t3y8u2k");
    expect(ns).toBe("group:k17c9xq0w2m4h8yvn3g5r6t1ja7d2e4f:member:j97b3n5w8x2c4v6m1q9z0p7r5t3y8u2k");
    expect(ns.length).toBeLessThanOrEqual(100);
    expect(NAMESPACE_RE.test(ns)).toBe(true);
  });
});

describe("cleanFact / mergeFacts", () => {
  test("one trimmed line, quotes dropped, capped, empty → null", () => {
    expect(cleanFact('  "allergic to\n wool"  ')).toBe("allergic to wool");
    expect(cleanFact("   ")).toBeNull();
    expect(cleanFact("x".repeat(500))).toHaveLength(200);
  });
  test("local first, remote duplicates dropped (case and accents ignored)", () => {
    expect(mergeFacts(["Dị ứng len"], ["dị ứng len", "likes jazz", "Likes jazz."])).toEqual(["Dị ứng len", "likes jazz"]);
  });
});

describe("sizesIn", () => {
  test("letters and numbers, EN and VI", () => {
    expect(sizesIn("wears size M")).toEqual(["M"]);
    expect(sizesIn("mặc size L")).toEqual(["L"]);
    expect(sizesIn("giày cỡ 40, áo size xl")).toEqual(["40", "XL"]);
    expect(sizesIn("số 38.5")).toEqual(["38.5"]);
    expect(sizesIn("a small mug")).toEqual([]);
    expect(sizesIn("summer dress")).toEqual([]);
  });
});

describe("wishWarnings (docs/03 §5)", () => {
  test("an allergy named in the wish", () => {
    expect(wishWarnings({ forName: "Emma", title: "wool sweater", facts: ["allergic to wool", "likes music"] })).toEqual(['Emma: "allergic to wool"']);
    expect(wishWarnings({ forName: "Mẹ", title: "khăn len đỏ", facts: ["dị ứng len"] })).toEqual(['Mẹ: "dị ứng len"']);
  });
  test("a size that differs from the one on file", () => {
    expect(wishWarnings({ forName: "Dad", title: "flannel shirt", notes: "size M", facts: ["wears size L"] })).toEqual(['Dad: "wears size L"']);
    expect(wishWarnings({ forName: "Dad", title: "flannel shirt", notes: "size L", facts: ["wears size L"] })).toEqual([]);
  });
  test("nothing to say: no clash, no size in the wish, no facts", () => {
    expect(wishWarnings({ forName: "Emma", title: "cotton scarf", facts: ["allergic to wool"] })).toEqual([]);
    expect(wishWarnings({ forName: "Dad", title: "flannel shirt", facts: ["wears size L"] })).toEqual([]);
    expect(wishWarnings({ forName: "Dad", title: "anything", facts: [] })).toEqual([]);
  });
  test("warningNote is empty without warnings", () => {
    expect(warningNote([])).toBe("");
    expect(warningNote(['Emma: "allergic to wool"'])).toBe(' Heads-up, mention it: Emma: "allergic to wool".');
  });
});
