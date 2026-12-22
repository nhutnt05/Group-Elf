import { describe, expect, test } from "vitest";
import { INTENT_THRESHOLD, intentScore, shouldRespond } from "../../convex/../convex/lib/respond";

const text = (t: string) => ({ kind: "text" as const, text: t, urls: [] });

describe("shouldRespond (docs/01 §3 step 4)", () => {
  test("mention, voice note and link always get an answer", () => {
    expect(shouldRespond(text("@elf hi"))).toEqual({ respond: true, reason: "mention" });
    expect(shouldRespond({ kind: "audio", urls: [] })).toEqual({ respond: true, reason: "voice" });
    expect(shouldRespond(text("look https://tiki.vn/x"))).toEqual({ respond: true, reason: "link" });
    expect(shouldRespond({ kind: "text", text: "this one", urls: ["https://shopee.vn/a"] })).toEqual({ respond: true, reason: "link" });
  });

  test.each([
    "Tao trả 1tr2 tiền gà tây",
    "Dad paid 120 dollars for the turkey",
    "Mẹ muốn cái khăn len đỏ, tầm 500k",
    "Mom wants the blue scarf for Christmas, a gift",
    "Christmas dinner at grandma's on Dec 24 at 7pm",
    "tiệc Noel tối 24/12 lúc 7 giờ",
    "who owes who?",
    "ai nợ ai bao nhiêu",
  ])("clear intent without a mention: %s", (t) => {
    expect(intentScore(t)).toBeGreaterThanOrEqual(INTENT_THRESHOLD);
    expect(shouldRespond(text(t))).toEqual({ respond: true, reason: "intent" });
  });

  test.each(["lol that's so funny", "haha buồn cười quá", "mọi người ăn cơm chưa", "good morning everyone ☀️", "it cost like 50k lol", "undo that"])(
    "chatter stays silent: %s",
    (t) => {
      expect(shouldRespond(text(t))).toEqual({ respond: false, reason: "chatter" });
    },
  );

  test("empty messages and images without text are ignored", () => {
    expect(shouldRespond(text("   "))).toEqual({ respond: false, reason: "empty" });
    expect(shouldRespond({ kind: "image", urls: [] })).toEqual({ respond: false, reason: "empty" });
  });
});

describe("intentScore details", () => {
  test("claiming a gift counts; undo alone needs a mention; an amount alone is weak", () => {
    expect(intentScore("I'll get Mom's gift")).toBe(0.75);
    expect(intentScore("để tao mua quà cho mẹ")).toBe(0.75);
    expect(intentScore("undo that")).toBe(0.5);
    expect(intentScore("Mom paid 500k, undo the last one")).toBe(0.9);
    expect(intentScore("only 50k")).toBe(0.4);
  });
});
