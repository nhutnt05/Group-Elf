import { describe, expect, test, vi } from "vitest";
import { avoidTerms, conflicts, findIdeas, ideasText, likeTerms, MAX_SCRAPES, searchQueries } from "./gifts";
import type { ScrapeResult } from "./product";

const page = (title: string, priceMinor?: number, extra: { inStock?: boolean } = {}): ScrapeResult => ({
  ok: true,
  source: "firecrawl",
  product: { title, priceMinor, ...extra },
});
const browserPage = (title: string, priceMinor: number): ScrapeResult => ({ ok: true, source: "anchor", product: { title, priceMinor } });

describe("facts", () => {
  test("avoid terms from allergies and dislikes, EN and VI", () => {
    expect(avoidTerms(["dị ứng len (allergic to wool)"])).toEqual(["len", "wool"]);
    expect(avoidTerms(["doesn't like perfume or candles"])).toEqual(["perfume", "candles"]);
    expect(avoidTerms(["không thích đồ ngọt", "ghét màu hồng"])).toEqual(["ngọt", "màu hồng"]);
    expect(avoidTerms(["likes jazz"])).toEqual([]);
  });

  test("like terms, but not 'không thích' / 'doesn't like'", () => {
    expect(likeTerms(["thích nghe nhạc và đọc sách (likes music and books)"])).toEqual(["nghe nhạc", "đọc sách", "music", "books"]);
    expect(likeTerms(["không thích đồ ngọt", "doesn't like perfume", "dislikes candles"])).toEqual([]);
    expect(likeTerms(["loves board games"])).toEqual(["board games"]);
  });

  test("conflicts: whole words, accents ignored", () => {
    expect(conflicts("Khăn len đỏ cao cấp", ["len"])).toBe(true);
    expect(conflicts("Merino WOOL scarf", ["wool"])).toBe(true);
    expect(conflicts("Blender mini", ["len"])).toBe(false);
    expect(conflicts("Woolly-free cotton socks", ["wool"])).toBe(false);
    expect(conflicts("Kẹo ngọt", ["ngot"])).toBe(true);
  });
});

describe("searchQueries", () => {
  test("hint first, then likes, at most 2; generic when nothing is known", () => {
    expect(searchQueries({ hint: "headphones", likes: ["music", "books"], locale: "en" })).toEqual(["buy headphones gift", "buy music gift"]);
    expect(searchQueries({ likes: ["đọc sách"], locale: "vi" })).toEqual(["mua đọc sách quà tặng giá tốt"]);
    expect(searchQueries({ likes: [], locale: "en" })).toEqual(["buy gift gift"]);
  });
});

describe("findIdeas", () => {
  const hits = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://shop.test/p${i}`, title: `Product ${i}` }));

  test("3 priced ideas within budget; over-budget, unpriced, out-of-stock and allergy items dropped", async () => {
    const pages: Record<string, ScrapeResult> = {
      "https://shop.test/p0": page("Khăn len đỏ", 300_000), // allergy
      "https://shop.test/p1": page("Tai nghe Bluetooth", 450_000),
      "https://shop.test/p2": page("Loa mini", 900_000), // over budget
      "https://shop.test/p3": page("Sách Nhà giả kim", 89_000),
      "https://shop.test/p4": page("Bút ký", 120_000, { inStock: false }),
      "https://shop.test/p5": page("Sổ tay da", 199_000),
    };
    const browser = vi.fn();
    const ideas = await findIdeas({ hits: hits(6), budgetMinor: 500_000, avoid: ["len"], scrape: async (u) => pages[u], browser });
    expect(ideas.map((i) => [i.title, i.priceMinor])).toEqual([
      ["Tai nghe Bluetooth", 450_000],
      ["Sách Nhà giả kim", 89_000],
      ["Sổ tay da", 199_000],
    ]);
    expect(browser).not.toHaveBeenCalled();
  });

  test("Anchor fallback for pages Firecrawl couldn't price, max 2", async () => {
    const scrape = vi.fn(async (u: string) => (u.endsWith("p0") ? page("Đèn ngủ", 150_000) : page("No price here")));
    const browser = vi.fn(async (u: string) => browserPage(`Browser ${u.slice(-2)}`, 200_000));
    const ideas = await findIdeas({ hits: hits(5), budgetMinor: 500_000, avoid: [], scrape, browser });
    expect(browser).toHaveBeenCalledTimes(2);
    expect(ideas.map((i) => i.source)).toEqual(["firecrawl", "anchor", "anchor"]);
  });

  test("no budget → any price; dedupes URLs and titles; reads at most MAX_SCRAPES pages", async () => {
    const scrape = vi.fn(async () => page("Same thing", 1_000_000));
    const many = [...hits(10), { url: "https://shop.test/p0?ref=x" }];
    const ideas = await findIdeas({ hits: many, avoid: [], scrape, browser: async () => page("x") });
    expect(scrape).toHaveBeenCalledTimes(MAX_SCRAPES);
    expect(ideas).toHaveLength(1);
  });

  test("a search title that already names an allergy is never scraped", async () => {
    const scrape = vi.fn(async () => page("Ok", 10));
    await findIdeas({ hits: [{ url: "https://shop.test/a", title: "Wool scarf" }], avoid: ["wool"], scrape, browser: scrape });
    expect(scrape).not.toHaveBeenCalled();
  });
});

describe("ideasText", () => {
  test("numbered, prices formatted by code, how to add", () => {
    const text = ideasText({
      forName: "Linh",
      locale: "vi",
      currency: "VND",
      budgetMinor: 500_000,
      ideas: [
        { title: "Tai nghe", url: "https://www.tiki.vn/tai-nghe", priceMinor: 450_000, source: "firecrawl" },
        { title: "Sách", url: "https://fahasa.com/sach", priceMinor: 89_000, source: "anchor" },
      ],
    });
    expect(text).toContain("cho Linh (≤ 500.000");
    expect(text).toContain("1. Tai nghe — 450.000");
    expect(text).toContain("(tiki.vn)");
    expect(text).toContain("2. Sách — 89.000");
    expect(text).toContain("@elf thêm 2");
  });
});
