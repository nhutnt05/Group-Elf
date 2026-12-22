import { describe, expect, test } from "vitest";
import { displayNameFrom, isSelf, normalizeName, resolveMember } from "../../convex/../convex/lib/members";

const MEMBERS = [
  { id: "linh", displayName: "Linh", aliases: [] },
  { id: "mom", displayName: "Mom", aliases: ["mẹ", "Má"] },
  { id: "dad", displayName: "Đức", aliases: ["bố"] },
  { id: "an1", displayName: "An", aliases: [] },
  { id: "an2", displayName: "an", aliases: [] },
];

describe("normalizeName", () => {
  test("drops accents, đ, case, punctuation and extra spaces", () => {
    expect(normalizeName("  Đức  ")).toBe("duc");
    expect(normalizeName("MẸ!")).toBe("me");
    expect(normalizeName("grandma's")).toBe("grandma s");
  });
});

describe("resolveMember", () => {
  test("by display name or alias, accents and case ignored", () => {
    expect(resolveMember("linh", MEMBERS, "x")).toEqual({ kind: "found", id: "linh" });
    expect(resolveMember("Mẹ", MEMBERS, "x")).toEqual({ kind: "found", id: "mom" });
    expect(resolveMember("ma", MEMBERS, "x")).toEqual({ kind: "found", id: "mom" });
    expect(resolveMember("duc", MEMBERS, "x")).toEqual({ kind: "found", id: "dad" });
    expect(resolveMember("Bố", MEMBERS, "x")).toEqual({ kind: "found", id: "dad" });
  });

  test("me / tôi / tao / mình / em → the speaker", () => {
    for (const self of ["me", "I", "tôi", "tao", "mình", "em"]) {
      expect(resolveMember(self, MEMBERS, "linh")).toEqual({ kind: "found", id: "linh" });
      expect(isSelf(self)).toBe(true);
    }
    expect(isSelf("Mom")).toBe(false);
  });

  test("unknown and ambiguous names", () => {
    expect(resolveMember("grandma", MEMBERS, "x")).toEqual({ kind: "none" });
    expect(resolveMember("  ", MEMBERS, "x")).toEqual({ kind: "none" });
    expect(resolveMember("An", MEMBERS, "x")).toEqual({ kind: "ambiguous", ids: ["an1", "an2"] });
  });
});

describe("displayNameFrom", () => {
  test("capitalises and trims", () => {
    expect(displayNameFrom("  grandma  ")).toBe("Grandma");
    expect(displayNameFrom("bà ngoại")).toBe("Bà ngoại");
    expect(displayNameFrom("x".repeat(60))).toHaveLength(40);
  });
});

describe("accents matter for self-references", () => {
  test("mẹ is Mom, not me; Minh is a person, mình is me", () => {
    const members = [
      { id: "mom", displayName: "Mom", aliases: ["mẹ"] },
      { id: "minh", displayName: "Minh", aliases: [] },
    ];
    expect(resolveMember("mẹ", members, "speaker")).toEqual({ kind: "found", id: "mom" });
    expect(resolveMember("Minh", members, "speaker")).toEqual({ kind: "found", id: "minh" });
    expect(resolveMember("mình", members, "speaker")).toEqual({ kind: "found", id: "speaker" });
    expect(resolveMember("Me", members, "speaker")).toEqual({ kind: "found", id: "speaker" });
    expect(isSelf("Tôi!")).toBe(true);
  });
});
