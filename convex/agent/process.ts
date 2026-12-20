"use node";
// agent.process (docs/01 §3 step 4, docs/03 §1): context → should we answer?
// → Mastra agent with tools → reply (≤ 280 chars) via the outbox → agentRuns.
// Scheduled by messages.ingest for every stored group message.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction } from "../_generated/server";
import { fail, ok, type ToolResult } from "../activity";
import { transcribeStoredAudio, transcribeVoiceNote } from "../integrations/assemblyai";
import { scrapeProductWithBrowser } from "../integrations/anchor";
import { scrapeProduct, searchShops } from "../integrations/firecrawl";
import { findIdeas, searchQueries } from "../lib/gifts";
import { captureError } from "../integrations/sentry";
import { VOICE_FALLBACK } from "../lib/notices";
import { describeProduct, isHttpUrl, type ScrapeResult, toCheckRecord } from "../lib/product";
import { shouldRespond } from "../lib/respond";
import { truncateReply } from "../lib/text";
import { buildAgent, type Executors, MAX_STEPS } from "./mastra";
import { buildPrompt } from "./prompts";
import { quotedFrom } from "./toolSpecs";

type Call = { name: string; args: string; ok: boolean };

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
          reply: VOICE_FALLBACK,
          model: "assemblyai",
          latencyMs: Date.now() - started,
          error: heard.reason,
        });
        await ctx.runMutation(internal.agent.data.finish, { messageId, status: "failed", reply: VOICE_FALLBACK });
        return null;
      }
      text = heard.text;
    }
    if (!shouldRespond({ kind: c.kind, text, urls: c.urls }).respond) {
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "ignored" });
      return null;
    }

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

    const model = env.AGENT_MODEL ?? "";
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
    const executors: Executors = {
      addWishlistItem: record("addWishlistItem", async (a) => {
        if (!quoted(str(a.budgetText))) return fail("That budget isn't in the message. Ask for the budget.");
        const url = str(a.url) ?? link;
        const scraped = url && url === link && scrape ? scrape : undefined;
        return await ctx.runMutation(internal.wishlist.add, {
          ...base,
          forMember: str(a.forMember) ?? "",
          title: str(a.title) ?? "",
          notes: str(a.notes),
          budgetText: str(a.budgetText),
          url,
          scrape: scraped ? toCheckRecord(scraped) : undefined,
        });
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
        const country = who.currency === "VND" ? "VN" : who.currency === "USD" ? "US" : undefined;
        const searches = await Promise.all(
          searchQueries({ hint: str(a.hint), likes: who.likes, locale: who.locale }).map((q) => searchShops(q, { limit: 5, country })),
        );
        const down = searches.find((s) => !s.ok && !s.configured);
        if (down) return fail("Gift search isn't switched on yet. Say so briefly.");
        const ideas = await findIdeas({
          hits: searches.flatMap((s) => (s.ok ? s.hits : [])),
          budgetMinor: who.budgetMinor,
          avoid: who.avoid,
          scrape: (url) => scrapeProduct(url, who.currency, who.minorDigits),
          browser: (url) => scrapeProductWithBrowser(url, who.currency, who.minorDigits),
        });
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
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "failed" });
    }
    return null;
  },
});

