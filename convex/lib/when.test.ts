import { describe, expect, test } from "vitest";
import { parseWhen, tzOffsetMinutes } from "./when";

const HCM = "Asia/Ho_Chi_Minh";
const NOW = new Date("2026-12-19T05:00:00Z").getTime(); // Sat 19 Dec 2026, 12:00 ICT
const at = (iso: string) => new Date(iso).getTime();

describe("tzOffsetMinutes", () => {
  test("ICT is +7h; UTC is 0; New York in winter is −5h", () => {
    expect(tzOffsetMinutes(NOW, HCM)).toBe(420);
    expect(tzOffsetMinutes(NOW, "UTC")).toBe(0);
    expect(tzOffsetMinutes(NOW, "America/New_York")).toBe(-300);
  });
});

describe("parseWhen (English, group timezone)", () => {
  test("a date and time", () => {
    expect(parseWhen("Dec 24 7pm", NOW, HCM)).toMatchObject({ ok: true, startsAt: at("2026-12-24T12:00:00Z") });
  });

  test("weekdays and relative days go forward", () => {
    expect(parseWhen("next Saturday 8am", NOW, HCM)).toMatchObject({ ok: true, startsAt: at("2026-12-26T01:00:00Z") });
    expect(parseWhen("tomorrow 6pm", NOW, HCM)).toMatchObject({ ok: true, startsAt: at("2026-12-20T11:00:00Z") });
    expect(parseWhen("Saturday at 6pm", NOW, HCM)).toMatchObject({ ok: true, startsAt: at("2026-12-19T11:00:00Z") });
  });

  test("a time without a day is ambiguous; nonsense is none", () => {
    expect(parseWhen("at 7pm", NOW, HCM)).toEqual({ ok: false, reason: "ambiguous" });
    expect(parseWhen("sometime soon", NOW, HCM)).toEqual({ ok: false, reason: "none" });
  });

  test("earlier today is in the past", () => {
    expect(parseWhen("today 8am", NOW, HCM)).toEqual({ ok: false, reason: "past" });
  });
});
