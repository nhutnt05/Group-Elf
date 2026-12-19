import { expect, test } from "vitest";
import { scrubUrl } from "./scrub";

test("scrubUrl removes share/reveal tokens and the ?me= member id", () => {
  expect(scrubUrl("https://app.test/g/abcDEF123_-xyz?me=k17abc")).toBe("https://app.test/g/:shareToken");
  expect(scrubUrl("/santa/tok-en_123#x")).toBe("/santa/:revealToken");
  expect(scrubUrl("https://app.test/")).toBe("https://app.test/");
});
