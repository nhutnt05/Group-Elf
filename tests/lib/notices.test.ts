import { describe, expect, test } from "vitest";
import { agentErrorNotice, boardLink, privacyNotice, welcomeNotice } from "../../convex/../convex/lib/notices";

describe("notices", () => {
  test("boardLink joins without a double slash", () => {
    expect(boardLink("https://elf.app/", "tok")).toBe("https://elf.app/g/tok");
    expect(boardLink("https://elf.app", "tok")).toBe("https://elf.app/g/tok");
  });

  test("welcome carries the board link and the commands (docs/02 §4.1)", () => {
    const text = welcomeNotice("https://elf.app/g/tok");
    expect(text).toContain("https://elf.app/g/tok");
    expect(text).toContain("@elf stop");
    expect(text).toContain("@elf forget me");
    expect(text).not.toMatch(/dừng|Chào/); // English groups get English only
    const vi = welcomeNotice("https://elf.app/g/tok", "vi");
    expect(vi).toContain("https://elf.app/g/tok");
    expect(vi).toContain("@elf dừng");
  });

  test("model failure: retry only when nothing was saved, in the group's language", () => {
    expect(agentErrorNotice("en")).toContain("try again");
    expect(agentErrorNotice("en", true)).toContain("Saved to the board");
    expect(agentErrorNotice("en", true)).not.toContain("try again");
    expect(agentErrorNotice("vi")).toContain("thử lại");
  });

  test("privacy notice has the link only when given", () => {
    expect(privacyNotice("https://elf.app/g/tok")).toContain("https://elf.app/g/tok");
    expect(privacyNotice()).not.toContain("http");
  });
});
