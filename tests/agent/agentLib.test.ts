// Pure parts of the agent: prompt, tool contracts, money guard, eval scoring, eval set shape.
import { describe, expect, test } from "vitest";
import data from "../../scripts/eval/evals.json";
import { argMatches, scoreCase } from "../../scripts/eval/evalScore";
import { SYSTEM_PROMPT, buildPrompt } from "../../convex/agent/prompts";
import { TOOL_NAMES, TOOL_SPECS, quotedFrom } from "../../convex/agent/toolSpecs";

describe("buildPrompt (docs/03 §1.2)", () => {
  test("has group, members with aliases, speaker, recent messages, links and the message", () => {
    const p = buildPrompt({
      group: { name: "Nguyen Family", currency: "VND", locale: "vi" },
      members: [
        { displayName: "Linh", aliases: [] },
        { displayName: "Mom", aliases: ["mẹ"] },
      ],
      speaker: "Linh",
      recent: [{ speaker: "Mom", text: "hi" }],
      text: "Tao trả 1tr2",
      urls: ["https://tiki.vn/x"],
    });
    expect(p).toContain("Group: Nguyen Family, currency VND, locale vi");
    expect(p).toContain("Members: Linh; Mom (mẹ)");
    expect(p).toContain("Speaker: Linh");
    expect(p).toContain("- Mom: hi");
    expect(p).toContain("Links in the message: https://tiki.vn/x");
    expect(p).toContain('Message: "Tao trả 1tr2"');
  });

  test("empty context is explicit", () => {
    const p = buildPrompt({ group: { name: "G", currency: "USD", locale: "en" }, members: [], speaker: "A", recent: [], text: "x", urls: [] });
    expect(p).toContain("Members: (none)");
    expect(p).toContain("- (none)");
    expect(p).not.toContain("Links");
  });

  test("system prompt carries the money and reply rules (docs/03 §1.4)", () => {
    expect(SYSTEM_PROMPT).toContain("EXACTLY");
    expect(SYSTEM_PROMPT).toContain("280");
    expect(SYSTEM_PROMPT).toContain("language of the latest message");
  });
});

describe("tool contracts (docs/03 §1.3)", () => {
  test("the P2.2 tools exist and accept strings only for money", () => {
    expect(TOOL_NAMES).toEqual(["addWishlistItem", "claimItem", "getWishlist", "addExpense", "getBalances", "undoLastExpense", "addEvent", "startSecretSanta", "suggestGifts", "addSuggestedGift", "rememberFact", "recallFacts", "wrapItUp", "none"]);
    expect(TOOL_SPECS.addExpense.inputSchema.safeParse({ amountText: "1tr2", description: "gà" }).success).toBe(true);
    expect(TOOL_SPECS.addExpense.inputSchema.safeParse({ amountText: 1200000, description: "gà" }).success).toBe(false);
    expect(TOOL_SPECS.addWishlistItem.inputSchema.safeParse({ forMember: "Mom", title: "scarf", budgetText: 50 }).success).toBe(false);
  });
});

describe("quotedFrom (no money invented)", () => {
  test("the amount must be in the person's words (spaces and case ignored)", () => {
    expect(quotedFrom("1tr2", "Tao trả 1tr2 tiền gà tây")).toBe(true);
    expect(quotedFrom("50 bucks", "under 50  BUCKS")).toBe(true);
    expect(quotedFrom("1.200.000", "Tao trả 1tr2")).toBe(false);
    expect(quotedFrom("$45", "I paid 45")).toBe(false);
    expect(quotedFrom("", "anything")).toBe(false);
  });
});

describe("eval scoring", () => {
  const quoted = (msg: string) => (a: string) => quotedFrom(a, msg);

  test("argMatches is loose on accents, case, articles and self-references", () => {
    expect(argMatches("blue scarf", "the Blue Scarf")).toBe(true);
    expect(argMatches("khăn len đỏ", "khan len do")).toBe(true);
    expect(argMatches("me", "tôi")).toBe(true);
    expect(argMatches("Mom", "Dad")).toBe(false);
    expect(argMatches("Mom", 3)).toBe(false);
    expect(argMatches("Mom", "")).toBe(false);
  });

  test("right tool + args + quoted money", () => {
    const s = scoreCase(
      { tool: "addExpense", args: { amountText: "1tr2", description: "gà tây" } },
      [{ name: "addExpense", args: { amountText: "1tr2", description: "gà tây" } }],
      quoted("Tao trả 1tr2 tiền gà tây"),
    );
    expect(s).toMatchObject({ got: "addExpense", tool: true, args: true, money: true });
  });

  test("invented money fails even when the tool is right", () => {
    const s = scoreCase(
      { tool: "addExpense", args: { amountText: "1tr2" } },
      [{ name: "addExpense", args: { amountText: "1200000" } }],
      quoted("Tao trả 1tr2"),
    );
    expect(s).toMatchObject({ tool: true, args: false, money: false });
  });

  test("none, wrong tool, and an amount that is not a string", () => {
    expect(scoreCase({ tool: "none" }, [{ name: "none", args: { reason: "chat" } }], quoted("lol"))).toMatchObject({ got: "none", tool: true, args: true });
    expect(scoreCase({ tool: "none" }, [], quoted("lol"))).toMatchObject({ got: "none", tool: true });
    expect(scoreCase({ tool: "getBalances" }, [{ name: "none", args: {} }], quoted("x"))).toMatchObject({ tool: false, args: false });
    expect(scoreCase({ tool: "addExpense" }, [{ name: "addExpense", args: { amountText: 5 } }], quoted("5"))).toMatchObject({ money: false });
  });
});

describe("evals.json (docs/03 §1.5)", () => {
  test("44 cases, 22 EN + 22 VI (Santa P4.2, Wrapped P4.3, gifts P4.4, getWishlist P5, facts W5), unique ids, known tools, money args quoted from the message", () => {
    const cases = data.cases;
    expect(cases).toHaveLength(44);
    expect(cases.filter((c) => c.lang === "en")).toHaveLength(22);
    expect(cases.filter((c) => c.lang === "vi")).toHaveLength(22);
    expect(new Set(cases.map((c) => c.id)).size).toBe(44);
    for (const c of cases) {
      expect(TOOL_NAMES).toContain(c.tool);
      const args = (c as { args?: Record<string, string> }).args ?? {};
      for (const k of ["amountText", "budgetText"]) if (args[k]) expect(quotedFrom(args[k], c.text)).toBe(true);
    }
  });
});

describe("argMatches and Vietnamese pronouns", () => {
  test("mẹ is not a self-reference", () => {
    expect(argMatches("mẹ", "tôi")).toBe(false);
    expect(argMatches("em", "tôi")).toBe(true);
  });
});

describe("voice notes in the prompt", () => {
  test("a transcribed voice note is marked as such", () => {
    const p = buildPrompt({ group: { name: "G", currency: "VND", locale: "vi" }, members: [], speaker: "A", recent: [], text: "tao trả 500k", urls: [], voice: true });
    expect(p).toContain('Message (voice note, transcribed');
    expect(p).toContain('"tao trả 500k"');
  });
});

describe("buildPrompt — product links (P3.2)", () => {
  test("adds the scraped product line after the links", () => {
    const p = buildPrompt({
      group: { name: "G", currency: "VND", locale: "vi" }, members: [], speaker: "A", recent: [],
      text: "cho mẹ nè https://shop.test/x", urls: ["https://shop.test/x"], product: '"Khăn len", price 500.000 ₫, in stock',
    });
    expect(p).toContain('Links in the message: https://shop.test/x\nProduct page of the first link: "Khăn len", price 500.000 ₫, in stock');
  });
  test("system prompt asks who a link is for", () => {
    expect(SYSTEM_PROMPT).toContain("Who is this for?");
  });
});
