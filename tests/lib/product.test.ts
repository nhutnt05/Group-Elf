import { describe, expect, test, vi } from "vitest";
import {
  describeProduct,
  isHttpUrl,
  normalizeProduct,
  parseJsonResult,
  type ScrapeResult,
  scrapeWithFallback,
  toCheckRecord,
} from "../../convex/../convex/lib/product";

describe("normalizeProduct", () => {
  test("parses the price text with money.ts (VND)", () => {
    expect(
      normalizeProduct(
        { title: " Khăn len đỏ ", price: "1.290.000₫", currency: "VND", inStock: true, imageUrl: "https://cdn.x/a.jpg" },
        "VND",
        0,
      ),
    ).toEqual({ title: "Khăn len đỏ", priceMinor: 1_290_000, inStock: true, imageUrl: "https://cdn.x/a.jpg" });
  });

  test("USD cents", () => {
    expect(normalizeProduct({ title: "Lego", price: "$45.99" }, "USD", 2).priceMinor).toBe(4599);
  });

  test("a price in another currency is dropped, never converted", () => {
    expect(normalizeProduct({ title: "Lego", price: "45.99", currency: "usd" }, "VND", 0)).toEqual({ title: "Lego" });
    expect(normalizeProduct({ title: "Lego", price: "$45.99" }, "VND", 0).priceMinor).toBeUndefined();
  });

  test("unreadable prices, ranges and junk fields are left out", () => {
    expect(normalizeProduct({ price: "from 100k to 200k" }, "VND", 0)).toEqual({});
    expect(normalizeProduct({ price: "100.000₫ - 200.000₫" }, "VND", 0)).toEqual({});
    expect(normalizeProduct({ title: 42, inStock: "yes", imageUrl: "javascript:alert(1)" }, "VND", 0)).toEqual({});
    expect(normalizeProduct({ imageUrl: "not a url" }, "VND", 0)).toEqual({});
  });

  test("non-objects give an empty product", () => {
    expect(normalizeProduct(null, "VND", 0)).toEqual({});
    expect(normalizeProduct("x", "VND", 0)).toEqual({});
    expect(normalizeProduct([1], "VND", 0)).toEqual({});
  });

  test("long titles are cut", () => {
    expect(normalizeProduct({ title: "a".repeat(500) }, "VND", 0).title).toHaveLength(200);
  });
});

test("isHttpUrl", () => {
  expect(isHttpUrl("https://tiki.vn/x")).toBe(true);
  expect(isHttpUrl("http://a.b")).toBe(true);
  expect(isHttpUrl("ftp://a.b")).toBe(false);
  expect(isHttpUrl("tiki.vn/x")).toBe(false);
});

test("parseJsonResult takes an object or a JSON string", () => {
  expect(parseJsonResult({ a: 1 })).toEqual({ a: 1 });
  expect(parseJsonResult('{"a":1}')).toEqual({ a: 1 });
  expect(parseJsonResult("not json")).toBeUndefined();
});

test("describeProduct formats numbers in code", () => {
  expect(describeProduct({ title: 'Say "hi"', priceMinor: 500_000, inStock: false }, "VND", "vi")).toBe(
    `"Say 'hi'", price ${new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(500_000)}, out of stock`,
  );
  expect(describeProduct({}, "USD", "en")).toBe("(no name found), price unknown");
  expect(describeProduct({ title: "x", inStock: true }, "USD", "en")).toBe('"x", price unknown, in stock');
});

test("toCheckRecord", () => {
  expect(toCheckRecord({ ok: true, source: "anchor", product: { priceMinor: 5 } })).toEqual({ ok: true, source: "anchor", priceMinor: 5 });
  expect(toCheckRecord({ ok: false, source: "firecrawl", reason: "x", configured: false })).toEqual({ ok: false, reason: "x", configured: false });
});

describe("scrapeWithFallback (mocked scrapers)", () => {
  const priced = (source: "firecrawl" | "anchor", priceMinor = 100): ScrapeResult => ({ ok: true, source, product: { title: "T", priceMinor } });
  const noPrice = (source: "firecrawl" | "anchor"): ScrapeResult => ({ ok: true, source, product: { title: "T" } });
  const down = (source: "firecrawl" | "anchor", configured = true): ScrapeResult => ({ ok: false, source, reason: `${source} down`, configured });
  const mocks = (fc: ScrapeResult, an: ScrapeResult) => ({ firecrawl: vi.fn(async () => fc), anchor: vi.fn(async () => an) });

  test("Firecrawl price → Anchor is never called", async () => {
    const m = mocks(priced("firecrawl"), priced("anchor"));
    const out = await scrapeWithFallback("u", m);
    expect(out).toMatchObject({ result: { source: "firecrawl" }, firecrawlMiss: false, firecrawlHit: true });
    expect(m.anchor).not.toHaveBeenCalled();
  });

  test("Firecrawl without a price → Anchor fallback", async () => {
    const m = mocks(noPrice("firecrawl"), priced("anchor", 90));
    const out = await scrapeWithFallback("u", m);
    expect(out).toMatchObject({ result: { ok: true, source: "anchor", product: { priceMinor: 90 } }, firecrawlMiss: true, firecrawlHit: false });
  });

  test("Firecrawl error → Anchor fallback, counts as a miss", async () => {
    const out = await scrapeWithFallback("u", mocks(down("firecrawl"), priced("anchor")));
    expect(out).toMatchObject({ result: { source: "anchor" }, firecrawlMiss: true });
  });

  test("Firecrawl key not set is not a miss", async () => {
    const out = await scrapeWithFallback("u", mocks(down("firecrawl", false), priced("anchor")));
    expect(out.firecrawlMiss).toBe(false);
  });

  test("needsBrowser goes straight to Anchor", async () => {
    const m = mocks(priced("firecrawl"), noPrice("anchor"));
    const out = await scrapeWithFallback("u", m, { needsBrowser: true });
    expect(m.firecrawl).not.toHaveBeenCalled();
    expect(out).toMatchObject({ result: { source: "anchor", ok: true }, firecrawlMiss: false, firecrawlHit: false });
  });

  test("neither has a price → keep Firecrawl's page data", async () => {
    const out = await scrapeWithFallback("u", mocks(noPrice("firecrawl"), down("anchor")));
    expect(out.result).toMatchObject({ ok: true, source: "firecrawl" });
  });

  test("Firecrawl down, Anchor without a price → Anchor's page data", async () => {
    const out = await scrapeWithFallback("u", mocks(down("firecrawl"), noPrice("anchor")));
    expect(out.result).toMatchObject({ ok: true, source: "anchor" });
  });

  test("both down → one failure, configured if either key is set", async () => {
    const a = await scrapeWithFallback("u", mocks(down("firecrawl", false), down("anchor", true)));
    expect(a.result).toMatchObject({ ok: false, configured: true, reason: "firecrawl: firecrawl down; anchor: anchor down" });
    const b = await scrapeWithFallback("u", mocks(down("firecrawl", false), down("anchor", false)));
    expect(b.result).toMatchObject({ ok: false, configured: false });
  });
});
