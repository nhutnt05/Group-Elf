import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { MAX_REPLY_CHARS, extractUrls, mentionsElf, parseCommand, truncateReply } from "../../convex/../convex/lib/text";

describe("extractUrls", () => {
  test("finds links and drops trailing punctuation", () => {
    expect(extractUrls("look https://shop.vn/scarf?id=1, and http://a.b/c!")).toEqual([
      "https://shop.vn/scarf?id=1",
      "http://a.b/c",
    ]);
  });

  test("adds https:// to www links and de-duplicates", () => {
    expect(extractUrls("www.tiki.vn/x and www.tiki.vn/x.")).toEqual(["https://www.tiki.vn/x"]);
  });

  test("keeps balanced parentheses, drops an outer one", () => {
    expect(extractUrls("(see https://en.wikipedia.org/wiki/Foo_(bar))")).toEqual([
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    ]);
  });

  test("drops a closing parenthesis that was never opened", () => {
    expect(extractUrls("(https://a.vn/x)")).toEqual(["https://a.vn/x"]);
  });

  test("no links → empty", () => {
    expect(extractUrls("I paid 1tr2 for the turkey")).toEqual([]);
    expect(extractUrls("https://")).toEqual([]);
  });
});

describe("mentionsElf", () => {
  test.each(["@elf who owes who?", "Elf, add this", "hey ELF", "groupelf help", "@GroupElf", "yêu tinh ơi", "Yêu Tinh!"])(
    "yes: %s",
    (msg) => expect(mentionsElf(msg)).toBe(true),
  );

  test.each(["myself", "on the shelf", "elves are cute", "selfie", "lol that's so funny", "elfish"])("no: %s", (msg) =>
    expect(mentionsElf(msg)).toBe(false),
  );

  test("decomposed Vietnamese text still matches", () => {
    expect(mentionsElf("yêu tinh".normalize("NFD"))).toBe(true);
  });
});

describe("truncateReply", () => {
  test("short text is kept (trimmed)", () => {
    expect(truncateReply("  hi  ")).toBe("hi");
  });

  test("long text is cut to 280 chars ending with …", () => {
    const out = truncateReply("a ".repeat(400));
    expect(Array.from(out).length).toBeLessThanOrEqual(MAX_REPLY_CHARS);
    expect(out.endsWith("…")).toBe(true);
  });

  test("never splits an emoji", () => {
    const out = truncateReply("🎁".repeat(300), 10);
    expect(out).toBe(`${"🎁".repeat(9)}…`);
  });

  test("property: result is at most max code points", () => {
    void fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 600 }), fc.integer({ min: 2, max: 300 }), (s, max) => {
        return Array.from(truncateReply(s, max)).length <= max;
      }),
    );
  });
});

describe("parseCommand (docs/02 §4.1)", () => {
  const group = { requireMention: true };
  const dm = { requireMention: false };

  test.each([
    ["@elf stop", "stop"],
    ["@Elf dừng", "stop"],
    ["@elf dung!", "stop"],
    ["elf, ngừng", "stop"],
    ["@elf start", "start"],
    ["@elf bật", "start"],
    ["@elf tiếp tục", "start"],
    ["@elf forget me", "forget"],
    ["@elf xoá tôi", "forget"],
    ["@elf xóa tôi", "forget"],
    ["@elf quen toi", "forget"],
    ["@elf privacy?", "privacy"],
    ["@groupelf quyền riêng tư", "privacy"],
    ["forget me @elf", "forget"],
    ["yêu tinh dừng", "stop"],
  ] as const)("group: %s → %s", (text, cmd) => {
    expect(parseCommand(text, group)).toBe(cmd);
  });

  test("decomposed Vietnamese (NFD) still matches", () => {
    expect(parseCommand("@elf xoá tôi".normalize("NFD"), group)).toBe("forget");
  });

  test("in a group the mention is required", () => {
    expect(parseCommand("stop", group)).toBeNull();
    expect(parseCommand("dừng", group)).toBeNull();
  });

  test("only whole-message commands count", () => {
    expect(parseCommand("@elf don't stop the music", group)).toBeNull();
    expect(parseCommand("@elf stop adding scarves", group)).toBeNull();
    expect(parseCommand("@elf add a scarf", group)).toBeNull();
    expect(parseCommand("@elf", group)).toBeNull();
    expect(parseCommand("selfstop", group)).toBeNull();
  });

  test("in a DM the mention is optional", () => {
    expect(parseCommand("stop", dm)).toBe("stop");
    expect(parseCommand("Forget me.", dm)).toBe("forget");
    expect(parseCommand("@elf privacy", dm)).toBe("privacy");
    expect(parseCommand("hello", dm)).toBeNull();
  });
});
