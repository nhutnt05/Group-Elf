import { describe, expect, test, vi } from "vitest";
import {
  avoidTerms,
  conflicts,
  findIdeas,
  findIdeasInShops,
  ideasText,
  interleave,
  likeTerms,
  MAX_SCRAPES,
  productScore,
  readListing,
  searchQueries,
  SHOP_SEARCH,
} from "../../convex/../convex/lib/gifts";
import type { ScrapeResult } from "../../convex/../convex/lib/product";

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
    expect(searchQueries({ hint: "headphones", likes: ["music", "books"], locale: "en", budgetText: "$40" })).toEqual([
      "headphones gift under $40",
      "music gift under $40",
    ]);
    expect(searchQueries({ likes: ["đọc sách"], locale: "vi", budgetText: "dưới 500k" })).toEqual(["đọc sách giá dưới 500k"]);
    expect(searchQueries({ likes: [], locale: "en" })).toEqual(["gift"]);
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

  test("sites that can't be priced (Shopee, Facebook…) are never scraped", async () => {
    const scrape = vi.fn(async () => page("Ok", 10));
    await findIdeas({
      hits: [{ url: "https://shopee.vn/x" }, { url: "https://s.shopee.vn/abc" }, { url: "https://www.facebook.com/p" }, { url: "not a url" }],
      avoid: [],
      scrape,
      browser: scrape,
    });
    expect(scrape).not.toHaveBeenCalled();
  });

  test("a search title that already names an allergy is never scraped", async () => {
    const scrape = vi.fn(async () => page("Ok", 10));
    await findIdeas({ hits: [{ url: "https://shop.test/a", title: "Wool scarf" }], avoid: ["wool"], scrape, browser: scrape });
    expect(scrape).not.toHaveBeenCalled();
  });
});

describe("productScore (shapes seen live 2026-12-20)", () => {
  test("skips home pages, Google redirects and articles; prefers product pages", () => {
    expect(productScore("https://quatructuyen.vn/")).toBe(0);
    expect(productScore("https://www.google.com/goto?url=abc")).toBe(0);
    expect(productScore("https://lifestyle.zingnews.vn/23-mon-qua-danh-cho-nguoi-dam-me-am-nhac-post1384925.html")).toBe(0);
    expect(productScore("https://goodwillks.org/vi/newsroom/holiday-gift-guide-readers-edition/")).toBe(0);
    const product = productScore("https://hdradio.vn/dan-nghe-nhac-yamaha-gt66.html?srsltid=x");
    const listing = productScore("https://quatangthuonghieu.vn/qua-tang-cong-nghe/");
    expect(product).toBeGreaterThan(listing);
    expect(listing).toBeGreaterThan(0);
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

describe("shop search pages (Tiki shape seen live 2026-12-20)", () => {
  const raw = {
    products: [
      { title: "Tai nghe Bluetooth Shokz", price: "6.490.000 ₫", url: "https://tiki.vn/tai-nghe-shokz-p1.html" },
      { title: "Tai Nghe Bluetooth Hoco EQ2", price: "359.000 ₫", url: "/tai-nghe-hoco-eq2-p2.html", imageUrl: "https://salt.tikicdn.com/a.jpg" },
      { title: "Phishing", price: "10.000 ₫", url: "https://evil.test/tiki.vn" },
      { title: "Khăn len cổ lọ", price: "150.000 ₫", url: "https://tiki.vn/khan-len-p3.html" },
      { title: "No price", price: "Liên hệ", url: "https://tiki.vn/x-p4.html" },
    ],
  };

  test("readListing: prices via lib/money, relative links resolved, other hosts dropped", () => {
    const items = readListing(raw, "tiki.vn", "VND", 0, "firecrawl");
    expect(items.map((i) => [i.title, i.priceMinor, i.url])).toEqual([
      ["Tai nghe Bluetooth Shokz", 6_490_000, "https://tiki.vn/tai-nghe-shokz-p1.html"],
      ["Tai Nghe Bluetooth Hoco EQ2", 359_000, "https://tiki.vn/tai-nghe-hoco-eq2-p2.html"],
      ["Khăn len cổ lọ", 150_000, "https://tiki.vn/khan-len-p3.html"],
      ["No price", undefined, "https://tiki.vn/x-p4.html"],
    ]);
    expect(readListing(null, "tiki.vn", "VND", 0, "firecrawl")).toEqual([]);
    expect(SHOP_SEARCH.VND.url("đọc sách")).toBe("https://tiki.vn/search?q=%C4%91%E1%BB%8Dc%20s%C3%A1ch");
    expect(SHOP_SEARCH.USD.url("books")).toBe("https://www.ebay.com/sch/i.html?_nkw=books%20gift&LH_BIN=1&LH_ItemCondition=1000");
    // No "gift gift"; the budget becomes eBay's max price filter (whole dollars).
    expect(SHOP_SEARCH.USD.url("gift")).toBe("https://www.ebay.com/sch/i.html?_nkw=gift&LH_BIN=1&LH_ItemCondition=1000");
    expect(SHOP_SEARCH.USD.url("gift", 4000)).toBe("https://www.ebay.com/sch/i.html?_nkw=gift&LH_BIN=1&LH_ItemCondition=1000&_udhi=40");
    expect(SHOP_SEARCH.USD.url("jazz", 2599)).toContain("_nkw=jazz%20gift&LH_BIN=1&LH_ItemCondition=1000&_udhi=25");
    expect(SHOP_SEARCH.USD.url("jazz", 50)).not.toContain("_udhi");
    expect(readListing({ products: [{ title: "Vinyl", price: "$19.99", url: "https://www.ebay.com/itm/1" }] }, "ebay.com", "USD", 2, "firecrawl")[0]).toMatchObject({ priceMinor: 1_999 });
  });

  test("interleave mixes the searches", () => {
    expect(interleave<number | string>([[1, 2, 3], ["a"], [10, 20]])).toEqual([1, "a", 10, 2, 20, 3]);
  });

  test("findIdeasInShops: budget, allergy, mix of searches; Anchor only when Firecrawl fails", async () => {
    const books = { products: [{ title: "Sách Nhà giả kim", price: "89.000 ₫", url: "https://tiki.vn/nha-gia-kim.html" }] };
    const read = vi.fn(async (url: string) =>
      url.includes("sach")
        ? ({ ok: false, reason: "timeout", configured: true } as const)
        : { ok: true as const, source: "firecrawl" as const, items: readListing(raw, "tiki.vn", "VND", 0, "firecrawl") },
    );
    const readWithBrowser = vi.fn(async () => ({ ok: true as const, source: "anchor" as const, items: readListing(books, "tiki.vn", "VND", 0, "anchor") }));
    const { ideas, configured } = await findIdeasInShops({
      urls: ["https://tiki.vn/search?q=tai+nghe", "https://tiki.vn/search?q=sach"],
      budgetMinor: 500_000,
      avoid: ["len"],
      read,
      readWithBrowser,
    });
    expect(configured).toBe(true);
    expect(readWithBrowser).toHaveBeenCalledTimes(1);
    expect(ideas.map((i) => [i.title, i.priceMinor, i.source])).toEqual([
      // interleaved: Shokz (over budget) is skipped, then the first book, then Hoco
      ["Sách Nhà giả kim", 89_000, "anchor"],
      ["Tai Nghe Bluetooth Hoco EQ2", 359_000, "firecrawl"],
    ]);
  });

  test("no keys → not configured", async () => {
    const off = async () => ({ ok: false as const, reason: "not set", configured: false });
    expect((await findIdeasInShops({ urls: ["https://tiki.vn/search?q=x"], avoid: [], read: off, readWithBrowser: off })).configured).toBe(false);
  });
});
