# 00 — Overview: GroupElf

> A holiday assistant that lives in your iMessage group chat. Voice notes, links and messy messages become a live, shared board: wishlists, price drops, Secret Santa, who-owes-whom, and events.

## 1. Hackathon facts (Build Break by Convex)
| Item | Value |
|---|---|
| Event | Build Break — https://buildbreak.sh (5 weeks, Dec 14 2026 → Jan 15 2027) |
| Required | Convex + **at least one** partner, **public GitHub repo**, **live URL** |
| Recommended | `hackathon.md` at repo root, written by the official Build Break skill |
| Judging | Judges **and agents** read the repo to confirm real partner usage (imports, SDK calls, config — not README mentions) |
| Submissions | One per person/team per week; same app can be re-entered in later weeks; weekly winners can still win the Grand Prize |
| Week deadlines | Weeks 1–4 close **Sunday 23:59 PT** = **Monday 14:59 ICT (Bangkok)**. Week 5 / final: **Fri Jan 15 2027 17:00 PT** = **Sat Jan 16 08:00 ICT** |
| Winners | Fri Jan 22 2027 |
| Team | Max 2 people |
| Prize pool | $20,000+ (updated Dec 19) |
| **New-app rule** | The app must be **new — started on or after Dec 14 2026**. First commit must be ≥ Dec 14; do not copy code from RentStar/RunwayMind |
| **Weekly-win rule** | A weekly winner **can still win the Grand Prize** but **cannot win another weekly prize with the same app** |
| Free credits for everyone | **Daytona** and **Anchor Browser** (~1,000 browser tasks). Other partner credits go to winners only |
| Judges | WorkOS, Firecrawl, Daytona, Treg, Photon, Composio, Mastra, AssemblyAI, Revyl, Supermemory, Entire, Sentry, Convex, **Instabox, Hedra, Anchor Browser**, plus Leo (@leodev) |

**Strategy:** ship a solid MVP for one week, then re-enter each following week with one or two new partner features matched to that week's prize **until GroupElf wins a week**. After a weekly win, GroupElf only competes for the **Grand Prize** (keep polishing it); for more weekly prizes, ship a small *second* app. Every partner judge who sees their product doing real work is a potential vote.

**Calendar (decided Dec 19):** RentStar (Stellar) is due Sun Dec 20 22:00 and Week 1 closes Mon Dec 21 14:59 ICT, so **Week 1 is skipped**. GroupElf starts **Mon Dec 21** and enters **Week 2 (deadline Mon Dec 28 14:59 ICT)**. Do not create the repo or any app code before Dec 21 work starts (specs only).

## 2. Problem
December group chats (family, friends, roommates, trips) are chaos: wishlists lost in 400 messages, "who paid for the turkey?", nobody remembers sizes, Secret Santa needs a separate app, and price drops are missed. People already *live* in the group chat — they won't install another app.

## 3. Solution
GroupElf is a member of the group chat (via **Photon** iMessage). It listens, understands, and keeps a **real-time shared board** (Convex) in sync.

| User does (in chat) | GroupElf does |
|---|---|
| 🎙️ Voice note: "Mom wants the blue scarf, size M, under 50" | Transcribes (AssemblyAI) → adds wishlist item for Mom → replies with a short confirm |
| 🔗 Pastes a product link | Scrapes title/price/stock (Firecrawl) → attaches to an item → starts a price watch |
| "I paid 1,200,000 for the turkey" | Records an expense split among the group → updates balances |
| "@elf who owes who?" | Replies with the minimal settle-up list (deterministic code) |
| "@elf secret santa, budget 500k" | Draws a valid assignment and tells each person privately |
| "Dinner at grandma's 24th 7pm" | Creates an event (later: Google Calendar via Composio) |
| "Linh is allergic to wool" | Remembers it (Supermemory) and warns when someone adds a wool gift for Linh |

## 4. Partner usage (must be real code — judges verify)
| Partner | Role | Priority |
|---|---|---|
| **Convex** | DB, real-time board, HTTP webhook, scheduler, crons, file storage | MUST |
| **Photon** (`spectrum-ts`) | iMessage in/out — the core of the product | MUST |
| **Mastra** (`@mastra/core`) | Agent: intent routing + tool calling | MUST |
| **AssemblyAI** (`assemblyai`) | Voice note transcription | MUST |
| **Firecrawl** (`@mendable/firecrawl-js`) | Product page scraping + price watch | MUST |
| **Sentry** (`@sentry/*`) | Error capture in web + agent | SHOULD (cheap) |
| **Supermemory** (`supermemory`) | Per-person memory: sizes, likes, allergies | SHOULD (Week 2) |
| **WorkOS** (AuthKit) | Login for the web board / group admin | SHOULD (Week 2–3) |
| **Anchor Browser** (`anchorbrowser`) | Fallback price check for stores Firecrawl can't read (JS-heavy or bot-protected pages); free credits for every builder | SHOULD (cheap, Week 2) |
| **Composio** (`@composio/core`) | Google Calendar events, Gmail reminders | COULD (Week 3) |
| **Hedra** (v3 API, `omnihuman-15`) | "Talking elf" video for each private Secret Santa reveal | COULD (wow feature) |
| **Revyl** | AI mobile/web testing of the board in CI | COULD (Week 4) |
| **Entire** | Capture coding-agent sessions in repo | COULD (build tooling) |
| **Treg** (AI model gateway) | Festive "Family Wrapped" card + gift-idea images | SHOULD (Week 2) |
| Daytona, Instabox | Cloud sandboxes; only build tooling (e.g. run evals/CI) unless a weekly prize targets them | LATER |
| Photon voice line | "@elf call grandma" — voice call collects a wishlist (08 §4 A8) | COULD (Week 3–4) |

## 5. Scope
### MUST (Week-1 MVP, submission fails without these)
- Photon iMessage receive + reply in **one group** and DMs.
- Convex schema, HTTP webhook (or bridge worker), idempotent message ingest, audit log.
- Mastra agent with tools: `addWishlistItem`, `addExpense`, `getBalances`, `addEvent`, `attachLink`, `startSecretSanta`.
- AssemblyAI transcription of voice notes.
- Firecrawl scrape on link paste + cron price watch + "price dropped" message.
- Deterministic engines: money parsing, split, settle-up, Secret Santa derangement (unit-tested).
- Web board (read-only via share link): Wishlists, Expenses & Balances, Events, Activity feed — real-time.
- Deployed live URL, public repo, `hackathon.md`, 90-second demo video.

- **"Try it now" web chat** on the landing page using the same pipeline (channel `web`), so judges can test without an iPhone (see 08 §4 A1).
- **Public demo board `/g/demo`** reset hourly + 27 s hero video (08 §4 A2).
- **Numbers + proof pack**: published eval score, settle-up property-test result, latency; `docs/validation.md`, `docs/proof/run-trace.json`, screenshots, SVG diagram, `docs/qa.md` (08 §4 A3–A4).

### SHOULD
- Trust & safety: welcome notice, `@elf stop`, `@elf forget me`, hashed phone ids, quiet hours (08 §4 A5).
- **Treg** "Family Wrapped" card + gift-idea images; **gift ideas** tool using memory + live prices (08 §4 A6–A7).
- Sentry in web + Convex actions. Supermemory facts + gift warnings. WorkOS login for admin actions (rename group, currency, remove item).
- Claimed-gift hiding: an item someone has claimed is hidden from the recipient's view.
- Vietnamese + English understanding.

### COULD
- Composio Google Calendar sync. Revyl tests. Daily digest message. Trip-planner mode for January.

### OUT of scope
Real payments/money movement, Android/SMS/WhatsApp (unless Photon supports it trivially), native mobile app, multi-tenant billing.

## 6. Non-functional rules
- **Money is integers** in minor units (`amountMinor: number` holding an integer; VND minor = 1, USD minor = cents). LLM never computes numbers — it extracts text; code parses and computes.
- **Idempotency:** every inbound message is keyed by its Photon message id; replays do nothing.
- **Privacy:** phone numbers/emails never appear on the board, in logs shown to users, or in `hackathon.md`. Board shows display names only. Secret Santa assignments are never readable by any public query.
- **Latency:** text reply < 6 s p50; voice reply < 15 s p50.
- **Demo reliability:** `npm run demo:seed` resets a demo group in < 1 minute.
- **No secrets in git.** `.env.local` ignored; secrets set with `npx convex env set`.

## 7. Judging story (pitch in 3 lines)
1. Everyone has a chaotic holiday group chat. 2. GroupElf joins it — no new app — and turns voice notes, links and messages into a live shared board. 3. Built on Convex real-time + Photon + Mastra + AssemblyAI + Firecrawl (+ Supermemory, WorkOS, Sentry), every partner doing real work.
