# Judge Q&A

Short, honest answers. Numbers come from `docs/validation.md`.

**1. Can I try it without an iPhone?**
Yes. The landing page has a "Try it now" chat with a pretend family (Emma, Leo, Mom).
Your messages and hold-to-record voice notes go through the same Convex pipeline as
iMessage (`convex/webChat.ts` → `messages.ingestGroupMessage` → `agent.process`), and the
live board beside it updates. The demo is public, rate-limited, and resets every hour.

**2. Could the AI get the money wrong?**
The model never produces a number. It passes the amount as the words you typed
("$45", "1tr2"); `convex/lib/money.ts` parses them into integer cents or đồng, and the
tool refuses an amount that isn't in the message. Splits and settle-up are plain code:
10,000 random groups, 0 minor units lost (`scripts/settle-proof.ts`). In the agent eval
(38 English and Vietnamese messages, Haiku 5.5): 38 of 38 picked the right action and 0
amounts were invented.

**3. What do you store about my family?**
Display names, the group's messages and voice notes (the agent reads the latest one and a
few recent ones when it answers), wishlist items, expenses, events and a few notes (sizes,
allergies; mirrored to Supermemory when its key is set). Phone numbers and
iMessage sender ids are never stored: only an HMAC hash (`senderHash`), which never
leaves internal functions. The public board shows display names only. "@elf stop" pauses
the bot; "@elf forget me" deletes your wishes, notes and message text (your expenses stay
as "Former member" so everyone's balances still add up). Both run in code before any AI.

**4. Does the bot spam the group chat?**
No. It answers when addressed ("@elf"), for a voice note, a link, or a clear action
("I paid $20 for…"); everything else is ignored by a keyword check, with no model call
(`convex/lib/respond.ts`). Proactive messages such as price drops wait for the end of
quiet hours (22:00–08:00, group time zone).

**5. How does Secret Santa stay secret?**
The draw is a derangement computed in code. The group only hears that names were drawn.
Each person DMs "santa" and gets a private reveal link with an unguessable token; the
assignments are only readable through `santa.reveal(revealToken)`.

**6. Are the gift-idea prices real?**
Yes. Firecrawl reads a shop's search page (eBay for USD, Tiki for VND) with a JSON schema;
prices are parsed by the same money code and filtered against the budget and known
facts ("allergic to wool"). The model's own reply is discarded, so it cannot invent a
product or a price. Anchor Browser is the fallback when Firecrawl fails (its account is
out of credits right now).

**7. Which partners are in real code paths?**
Convex (everything, plus the rate-limiter component), Photon `spectrum-ts`
(`convex/webhooks/photon.ts`, `convex/outboxSend.ts`), Mastra
(`convex/agent/mastra.ts`), AssemblyAI (`convex/adapters/assemblyai.ts`), Firecrawl
(`convex/adapters/firecrawl.ts`), Anchor Browser (`convex/adapters/anchor.ts`),
Treg (`convex/adapters/treg.ts`), Sentry (`convex/adapters/sentry.ts`, `src/instrument.ts`), Supermemory
(`convex/adapters/supermemory.ts`, called from `convex/agent/process.ts`; off until its key is set).
WorkOS and Composio are planned and not wired.

**8. What doesn't work yet?**
A message from a real iMessage group has not been seen end to end yet (webhook signature
checks are tested with signed test deliveries; the live Photon round trip is pending).
Reply latency was measured on the dev deployment (text p50 2.8 s, voice p50 5.8 s), not on
production, which is not deployed. The agent runs on Haiku 5.5 because the gateway budget
could not cover Opus 5.5. Details in `docs/validation.md` §5.
