"use node";
// agent.process (docs/01 §3 step 4, docs/03 §1): context → should we answer?
// → Mastra agent with tools → reply (≤ 280 chars) via the outbox → agentRuns.
// Scheduled by messages.ingest for every stored group message.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { fail, ok, type ToolResult } from "../activity";
import { transcribeStoredAudio, transcribeVoiceNote } from "../adapters/assemblyai";
import { scrapeListingWithBrowser, scrapeProductWithBrowser } from "../adapters/anchor";
import { scrapeListing, scrapeProduct, searchShops } from "../adapters/firecrawl";
import { setTyping } from "../adapters/photon";
import { captureError } from "../adapters/sentry";
import { recallRemote, rememberRemote } from "../adapters/supermemory";
import { cleanFact, mergeFacts, warningNote, wishWarnings } from "../lib/facts";
import { avoidTerms, findIdeas, findIdeasInShops, type Idea, likeTerms, SHOP_SEARCH, searchQueries, SKIP_DOMAINS } from "../lib/gifts";
import { agentErrorNotice, voiceFallback } from "../lib/notices";
import { describeProduct, isHttpUrl, type ScrapeResult, toCheckRecord } from "../lib/product";
import { shouldRespond } from "../lib/respond";
import { mentionsElf, truncateReply } from "../lib/text";
import { buildAgent, type Executors, MAX_STEPS } from "./mastra";
import { buildPrompt } from "./prompts";
import { quotedFrom } from "./toolSpecs";

type Call = { name: string; args: string; ok: boolean };

type GiftWho = { currency: string; minorDigits: number; locale: "en" | "vi"; budgetMinor?: number; avoid: string[]; likes: string[] };

/** Anchor fallback budget inside one chat reply (gift ideas). */
const BROWSER_FALLBACK_MS = 25_000;

async function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)));
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Shop URLs and outcomes only (never message text): enough to see why a search found nothing.
const logOutcome = (tag: string, url: string, outcome: string) => console.log(`[gifts] ${tag} ${url.slice(0, 120)} → ${outcome}`);

/**
 * suggestGifts search (docs/03 §1.3). A wired shop (VND: Tiki) → its own
 * search pages; otherwise web search → product pages. Prices come only from
 * scraped pages, parsed by lib/money.
 */
async function giftIdeas(who: GiftWho, hint: string | undefined, budgetText: string | undefined): Promise<Idea[] | "off"> {
  const shop = SHOP_SEARCH[who.currency];
  if (shop) {
    const topics = searchQueries({ hint, likes: who.likes, locale: who.locale }).map((q) => q.replace(/ gift$/, ""));
    const { ideas, configured } = await findIdeasInShops({
      urls: topics.map((q) => shop.url(q, who.budgetMinor)),
      budgetMinor: who.budgetMinor,
      avoid: who.avoid,
      read: async (url) => {
        const r = await scrapeListing(url, shop.host, who.currency, who.minorDigits);
        logOutcome("firecrawl", url, r.ok ? `${r.items.length} products` : r.reason.slice(0, 80));
        return r;
      },
      readWithBrowser: async (url) => {
        // Capped: a slow or out-of-credit Anchor must not keep the family waiting a minute.
        const r = await withTimeout(scrapeListingWithBrowser(url, shop.host, who.currency, who.minorDigits), BROWSER_FALLBACK_MS, {
          ok: false as const,
          reason: "browser fallback timed out",
          configured: true,
        });
        logOutcome("anchor", url, r.ok ? `${r.items.length} products` : r.reason.slice(0, 80));
        return r;
      },
    });
    return configured ? ideas : "off";
  }
  const country = who.currency === "USD" ? "US" : undefined;
  const searches = await Promise.all(
    searchQueries({ hint, likes: who.likes, locale: who.locale, budgetText }).map((q) =>
      searchShops(q, { limit: 8, country, excludeDomains: SKIP_DOMAINS }),
    ),
  );
  for (const s of searches) if (!s.ok) console.warn(`[gifts] search failed: ${s.reason}`);
  if (searches.some((s) => !s.ok && !s.configured)) return "off";
  const hits = searches.flatMap((s) => (s.ok ? s.hits : []));
  console.log(`[gifts] ${hits.length} search hits`);
  const logged = (tag: string, fn: (url: string) => Promise<ScrapeResult>) => async (url: string) => {
    const r = await fn(url);
    logOutcome(tag, url, r.ok ? `price ${r.product.priceMinor ?? "none"}` : r.reason.slice(0, 80));
    return r;
  };
  return await findIdeas({
    hits,
    budgetMinor: who.budgetMinor,
    avoid: who.avoid,
    scrape: logged("firecrawl", (url) => scrapeProduct(url, who.currency, who.minorDigits)),
    browser: logged("anchor", (url) => scrapeProductWithBrowser(url, who.currency, who.minorDigits)),
  });
}

export const run = internalAction({
  args: { messageId: v.id("messages") },
  returns: v.null(),
  handler: async (ctx, { messageId }) => {
    const c = await ctx.runMutation(internal.agent.data.begin, { messageId });
    if (!c) return null;

    const started = Date.now();
    let text = c.text;
    const voice = c.kind === "audio";

    // Voice note → AssemblyAI (docs/03 §3). 30 s budget; on failure one
    // fallback reply ("can you type it?") and no agent run.
    if (voice && !text) {
      const heard = c.audioStorageId
        ? await transcribeStoredAudio(ctx, messageId, c.audioStorageId)
        : c.attachment
          ? await transcribeVoiceNote(ctx, messageId, c.attachment)
          : ({ ok: false, reason: "voice note without attachment id" } as const);
      if (!heard.ok) {
        console.warn(`[voice] ${heard.reason}`);
        await captureError(new Error(heard.reason), { where: "voice.transcribe", messageId });
        await ctx.runMutation(internal.agentRuns.insert, {
          messageId,
          input: "[voice note]",
          toolCalls: [],
          reply: voiceFallback(c.group.locale),
          model: "assemblyai",
          latencyMs: Date.now() - started,
          error: heard.reason,
        });
        await ctx.runMutation(internal.agent.data.finish, { messageId, status: "failed", reply: voiceFallback(c.group.locale) });
        return null;
      }
      text = heard.text;
    }
    if (!shouldRespond({ kind: c.kind, text, urls: c.urls }).respond) {
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "ignored" });
      return null;
    }

    // "@elf …" in an iMessage group: show "typing…" while the agent works
    // (docs/03 §2). Only when addressed: unaddressed messages may get no reply.
    const typingIn = c.typingSpaceId && mentionsElf(text) ? c.typingSpaceId : undefined;
    if (typingIn) await setTyping(typingIn, true);

    // A product link (docs/03 §4): read the page first so the agent can name
    // the item, and the new wish starts with a price. Firecrawl's 6 h cache
    // keeps a re-posted link cheap.
    const link = c.urls.find(isHttpUrl);
    let scrape: ScrapeResult | undefined;
    if (link) {
      scrape = await scrapeProduct(link, c.group.currency, c.group.minorDigits);
      if (!scrape.ok) console.warn(`[price] link scrape failed: ${scrape.reason}`);
    }
    const product = scrape?.ok
      ? describeProduct(scrape.product, c.group.currency, c.group.locale)
      : scrape?.configured
        ? "could not be read"
        : undefined;

    const model = c.model;
    const calls: Call[] = [];
    const base = { groupId: c.groupId, speakerId: c.speakerId, sourceMessageId: c.messageId };

    // Every tool goes through here, so the audit log sees exactly what ran.
    const record =
      (name: string, fn: (a: Record<string, unknown>) => Promise<ToolResult>) =>
      async (a: Record<string, unknown>): Promise<ToolResult> => {
        let result: ToolResult;
        try {
          result = await fn(a);
        } catch (err) {
          result = fail(`Tool error: ${err instanceof Error ? err.message : String(err)}`);
        }
        calls.push({ name, args: JSON.stringify(a).slice(0, 1000), ok: result.ok });
        if (!result.ok) console.warn(`[agent] ${name} failed: ${result.message.slice(0, 200)}`);
        return result;
      };
    const str = (x: unknown) => (typeof x === "string" ? x : undefined);
    // Money guard: an amount the model passes must be in the person's words.
    const quoted = (amount: string | undefined) => amount === undefined || quotedFrom(amount, text);

    // A successful draw is announced by code (santa.createRound); the model's
    // own words are dropped so they can never hint at who got whom.
    let santaDrawn = false;
    // Gift ideas are sent by code too (prices from scraped pages only).
    let codeReplied = false;
    // What we know about a member: local facts + what Supermemory recalls for `query`.
    const knownFacts = async (aboutMember: string, query: string) => {
      const local = await ctx.runQuery(internal.memories.factsFor, { groupId: c.groupId, speakerId: c.speakerId, aboutMember });
      if (!local.ok) return local;
      const remote = await recallRemote(c.groupId, local.memberId, query);
      return { ...local, facts: mergeFacts(local.facts, remote) };
    };

    const executors: Executors = {
      addWishlistItem: record("addWishlistItem", async (a) => {
        if (!quoted(str(a.budgetText))) return fail("That budget isn't in the message. Ask for the budget.");
        const url = str(a.url) ?? link;
        const scraped = url && url === link && scrape ? scrape : undefined;
        const forMember = str(a.forMember) ?? "";
        const title = str(a.title) ?? "";
        const notes = str(a.notes);
        // Allergy / size warnings (docs/03 §5): facts are read while the wish is saved.
        const [added, known] = await Promise.all([
          ctx.runMutation(internal.wishlist.add, {
            ...base,
            forMember,
            title,
            notes,
            budgetText: str(a.budgetText),
            url,
            scrape: scraped ? toCheckRecord(scraped) : undefined,
          }),
          knownFacts(forMember, `allergies, sizes, dislikes; ${title} ${notes ?? ""}`).catch(() => null),
        ]);
        if (!added.ok || !known?.ok) return added;
        return { ...added, message: added.message + warningNote(wishWarnings({ forName: known.name, title, notes, facts: known.facts })) };
      }),
      claimItem: record("claimItem", async (a) =>
        await ctx.runMutation(internal.wishlist.claim, { ...base, itemTitle: str(a.itemTitle) ?? "", forMember: str(a.forMember) ?? "" }),
      ),
      addExpense: record("addExpense", async (a) =>
        quoted(str(a.amountText) ?? "")
          ? await ctx.runMutation(internal.expenses.add, {
              ...base,
              amountText: str(a.amountText) ?? "",
              description: str(a.description) ?? "",
              paidBy: str(a.paidBy),
              splitAmong: Array.isArray(a.splitAmong) ? a.splitAmong.filter((x): x is string => typeof x === "string") : undefined,
            })
          : fail("That amount isn't in the message. Ask how much."),
      ),
      getWishlist: record("getWishlist", async (a) =>
        await ctx.runQuery(internal.wishlist.forAgent, { groupId: c.groupId, speakerId: c.speakerId, forMember: str(a.forMember) ?? "" }),
      ),
      getBalances: record("getBalances", async () => await ctx.runQuery(internal.expenses.balancesForAgent, { groupId: c.groupId })),
      undoLastExpense: record("undoLastExpense", async () => await ctx.runMutation(internal.expenses.undoLast, base)),
      addEvent: record("addEvent", async (a) =>
        await ctx.runMutation(internal.events.add, {
          ...base,
          title: str(a.title) ?? "",
          whenText: str(a.whenText) ?? "",
          location: str(a.location),
        }),
      ),
      startSecretSanta: record("startSecretSanta", async (a) => {
        if (!quoted(str(a.budgetText))) return fail("That budget isn't in the message. Ask for the budget.");
        const names = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is string => typeof n === "string") : undefined);
        const result = await ctx.runMutation(internal.santa.createRound, {
          ...base,
          budgetText: str(a.budgetText),
          participants: names(a.participants),
          exclude: Array.isArray(a.exclude) ? a.exclude.map(names).filter((p): p is string[] => !!p) : undefined,
          redraw: a.redraw === true,
        });
        if (result.ok) santaDrawn = true;
        return result;
      }),
      suggestGifts: record("suggestGifts", async (a) => {
        if (!quoted(str(a.budgetText))) return fail("That budget isn't in the message. Ask for the budget.");
        const who = await ctx.runQuery(internal.gifts.context, {
          groupId: c.groupId,
          speakerId: c.speakerId,
          forMember: str(a.forMember) ?? "",
          budgetText: str(a.budgetText),
        });
        if (!who.ok) return fail(who.message);
        // Supermemory adds what it recalls about them to the local facts (docs/03 §5).
        const remote = await recallRemote(c.groupId, who.forMemberId, `likes, hobbies, allergies, dislikes${str(a.hint) ? `; ${str(a.hint)}` : ""}`);
        const facts = mergeFacts(who.facts, remote);
        const ideas = await giftIdeas({ ...who, avoid: avoidTerms(facts), likes: likeTerms(facts) }, str(a.hint), str(a.budgetText));
        if (ideas === "off") return fail("Gift search isn't switched on yet. Say so briefly.");
        if (ideas.length === 0) return fail("No shop page with a readable price fit. Say you couldn't find priced ideas and ask for a different kind of gift or budget.");
        const saved = await ctx.runMutation(internal.gifts.save, {
          groupId: c.groupId,
          forMemberId: who.forMemberId,
          budgetMinor: who.budgetMinor,
          ideas,
          sourceMessageId: c.messageId,
        });
        if (saved.ok) codeReplied = true;
        return saved;
      }),
      addSuggestedGift: record("addSuggestedGift", async (a) => {
        const picked = await ctx.runQuery(internal.gifts.pick, { groupId: c.groupId, n: Number(a.ideaNumber), now: Date.now() });
        if (!picked.ok) return fail(picked.message);
        const { idea } = picked;
        return await ctx.runMutation(internal.wishlist.add, {
          ...base,
          forMember: picked.forName,
          title: idea.title,
          url: idea.url,
          // The price read when the idea was found: the watch starts from it.
          scrape: { ok: true, source: idea.source, title: idea.title, priceMinor: idea.priceMinor, imageUrl: idea.imageUrl },
        });
      }),
      rememberFact: record("rememberFact", async (a) => {
        const saved = await ctx.runMutation(internal.memories.remember, {
          ...base,
          aboutMember: str(a.aboutMember) ?? "",
          fact: str(a.fact) ?? "",
        });
        if (!saved.ok || !saved.memoryId) return { ok: saved.ok, message: saved.message };
        const mirrored = await rememberRemote(c.groupId, saved.memberId, saved.memoryId, cleanFact(str(a.fact) ?? "") ?? "");
        if (mirrored.ok) await ctx.runMutation(internal.memories.setRemoteId, { memoryId: saved.memoryId, supermemoryId: mirrored.id });
        return ok(saved.message);
      }),
      recallFacts: record("recallFacts", async (a) => {
        const topic = str(a.topic);
        const known = await knownFacts(str(a.aboutMember) ?? "", topic ?? "sizes, allergies, diet, likes and dislikes");
        if (!known.ok) return fail(known.message);
        if (known.facts.length === 0) return ok(`Nothing saved about ${known.name} yet. Say so; they can tell me with "@elf remember …".`);
        return ok(`Saved about ${known.name}: ${known.facts.slice(0, 8).join("; ")}.`);
      }),
      wrapItUp: record("wrapItUp", async () => await ctx.runMutation(internal.wrapped.request, base)),
      none: record("none", async () => ok("Nothing to do. Stay silent.")),
    };

    const input = buildPrompt({ ...c, text, voice, product });
    try {
      if (!model) throw new Error("AGENT_MODEL is not set (npx convex env set AGENT_MODEL provider/model)");
      const response = await buildAgent(model, executors).generate(input, { maxSteps: MAX_STEPS });
      const acted = calls.some((call) => call.name !== "none");
      const answer = response.text.trim();
      // Silent only when the model chose "none". A tool result or a follow-up
      // question ("how much was it?") without a tool is sent.
      const silent = calls.length > 0 ? !acted : !answer;
      const reply = !silent && answer && !santaDrawn && !codeReplied ? truncateReply(answer) : undefined;
      await ctx.runMutation(internal.agentRuns.insert, { messageId, input, toolCalls: calls, reply, model, latencyMs: Date.now() - started });
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: reply || acted ? "done" : "ignored", reply });
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      console.error(`[agent] run failed: ${error}`);
      // Model/tool errors can quote the message: Sentry gets the type and ids only.
      await captureError(err, { where: "agent.process", messageId, model: model || "(unset)" }, { keepMessage: false });
      await ctx.runMutation(internal.agentRuns.insert, {
        messageId,
        input,
        toolCalls: calls,
        model: model || "(unset)",
        latencyMs: Date.now() - started,
        error,
      });
      // One short note instead of silence, unless code already answered.
      const reply = santaDrawn || codeReplied ? undefined : agentErrorNotice(c.group.locale, calls.some((x) => x.ok));
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "failed", reply });
    }
    // The reply is already queued in the outbox; it lands a moment later.
    if (typingIn) await setTyping(typingIn, false);
    return null;
  },
});

