import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { deferForQuietHours, isQuiet, localClock } from "../../convex/../convex/lib/quietHours";

const HCM = "Asia/Ho_Chi_Minh"; // UTC+7, no DST
const at = (iso: string) => new Date(iso).getTime();

describe("localClock", () => {
  test("reads the group's local time, 0–23", () => {
    expect(localClock(at("2026-12-19T16:30:15Z"), HCM)).toEqual({ hour: 23, minute: 30, second: 15 });
    expect(localClock(at("2026-12-19T17:00:00Z"), HCM)).toEqual({ hour: 0, minute: 0, second: 0 });
  });
});

describe("isQuiet", () => {
  test("window across midnight (22→8)", () => {
    expect(isQuiet(22, 22, 8)).toBe(true);
    expect(isQuiet(3, 22, 8)).toBe(true);
    expect(isQuiet(8, 22, 8)).toBe(false);
    expect(isQuiet(21, 22, 8)).toBe(false);
  });

  test("window inside one day (13→15)", () => {
    expect(isQuiet(13, 13, 15)).toBe(true);
    expect(isQuiet(15, 13, 15)).toBe(false);
    expect(isQuiet(12, 13, 15)).toBe(false);
  });

  test("start = end means no quiet hours", () => {
    expect(isQuiet(5, 5, 5)).toBe(false);
  });
});

describe("deferForQuietHours", () => {
  test("23:00 ICT waits until 08:00 the next day", () => {
    expect(deferForQuietHours(at("2026-12-19T16:00:00Z"), HCM, 22, 8)).toBe(at("2026-12-20T01:00:00Z"));
  });

  test("03:17:42.5 ICT waits until 08:00 the same day", () => {
    expect(deferForQuietHours(at("2026-12-19T20:17:42.500Z"), HCM, 22, 8)).toBe(at("2026-12-20T01:00:00Z"));
  });

  test("outside quiet hours sends now", () => {
    const noon = at("2026-12-19T05:00:00Z"); // 12:00 ICT
    expect(deferForQuietHours(noon, HCM, 22, 8)).toBe(noon);
  });

  test("never earlier than now, never more than a day later, and lands outside the window (property)", () => {
    void fc.assert(
      fc.property(
        fc.integer({ min: at("2026-01-01T00:00:00Z"), max: at("2027-12-31T00:00:00Z") }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 23 }),
        (now, start, end) => {
          const when = deferForQuietHours(now, HCM, start, end);
          expect(when).toBeGreaterThanOrEqual(now);
          expect(when - now).toBeLessThanOrEqual(24 * 3600_000);
          expect(isQuiet(localClock(when, HCM).hour, start, end)).toBe(false);
        },
      ),
    );
  });
});
