# 08 — Win plan: what the Week 1 gallery teaches us (read Dec 19 2026)

Source: https://buildbreak.sh/gallery (17 Week-1 entries) + a read of the strongest competitor's repo (Chorus).

## 1. What the field looks like
| Entry | One-liner | Partners | Why it's strong / weak |
|---|---|---|---|
| **Chorus** | AI calls everyone who loves someone, collects one memory each with consent, makes a chaptered film | Convex, WorkOS, Treg, Photon, Mastra, AssemblyAI, Supermemory, Sentry (8) | **Main rival.** Emotional consumer story, Photon voice line + AssemblyAI live calls, public no-signup `/demo` with a 27 s film, proof docs (`docs/validation.md`, `docs/proof/run-trace.json`), SVG architecture diagrams, consent hardening, demo script + judge Q&A |
| Mandate Live | Spend firewall for AI agents | Convex, Firecrawl, Sentry | **Hard number in the pitch:** "unguarded loses $984, guarded loses $0" |
| Quorum | 10 AI labs read a blind person's photo; speaks only if 8 agree | Convex, Sentry | **Benchmark in the pitch:** "120 VizWiz questions: one lab 9–22 wrong answers, Quorum 1" |
| Branch | 3D life simulator | Convex, WorkOS, Firecrawl, Mastra, Supermemory, Sentry (6) | Visual wow (3D) + many partners |
| Spell Duel | Live 1v1 wizard duel judged by AI | Convex, WorkOS, Mastra, Supermemory, Entire, Sentry (6) | Fun, multiplayer, memory "roasts" |
| Snowglobe Village | Shared 3D snow-globe town | Convex, Mastra, Sentry | Holiday theme + real-time multiplayer |
| **Kolo Circle** | Group savings circle with realtime ledger | Convex, Sentry | **Overlaps our expense split** — we must look clearly different (chat-native, no app) |
| Driftwatch, DropRadar, Canary, FixProof, kubik, BreakRoom, Making Of | Dev tools | 2–5 | Crowded dev-tool space |
| ShipLog, gift-box configurator | Simple CRUD + Sentry | 2 | Low bar |

## 2. Patterns of the strongest entries
1. **A number in the one-liner** (Mandate, Quorum). Judges remember numbers.
2. **Zero-setup public demo** — judges try it in 30 s without signing up (Chorus `/demo`, playable hero video).
3. **Proof pack in the repo** — validation record, run traces, screenshots, diagrams, honest limitations.
4. **Deep partner use with file evidence** — 6–8 partners, each in a real code path, listed in `hackathon.md` with files.
5. **Trust & safety designed in** — consent, opt-out, redaction (Chorus spends many commits on this).
6. **Emotional or playful consumer story** beats another dev tool.

## 3. GroupElf's biggest risk
**Judges cannot join your iMessage group.** If the only way to try GroupElf is "text this number from an iPhone", most judges will only watch the video. Chorus solved the same problem with a public `/demo`.

## 4. What to add (ranked by win impact ÷ effort)
| # | Add | Why | Priority |
|---|---|---|---|
| A1 | **"Try it now" web chat on the landing page** — a fake group chat with 3 demo members; messages go through the **same** ingest → agent → board pipeline (a `web` channel next to `imessage`), board updates live beside it. Voice: record in browser → AssemblyAI. | Every judge can test in 30 s, no iPhone, no signup | **MUST** |
| A2 | **Public demo board** `/g/demo` reset every hour by cron + **27 s hero video** above the fold | Same as Chorus `/demo` | **MUST** |
| A3 | **Numbers in the pitch** — run and publish: agent eval (e.g. "29/30 EN+VI messages → right action, 0 invented amounts"), settle-up ("10,000 random property tests, 0 đồng lost; 12 transfers reduced to 4"), voice latency p50 | Mandate/Quorum pattern | **MUST** |
| A4 | **Proof pack**: `docs/validation.md` (what was tested live, with dates), `docs/proof/run-trace.json` (one real message → tool calls → reply, redacted), screenshots desktop/mobile, SVG architecture diagram, `docs/qa.md` judge Q&A, honest limitations | Judges + judge agents read repos | **MUST** |
| A5 | **Trust & safety**: welcome message explains what GroupElf stores; `@elf stop` (bot goes silent in that chat), `@elf forget me` (deletes your data + Supermemory facts), phone ids stored hashed, quiet hours 22:00–08:00 for price alerts | Matches the bar Chorus set; families care | **SHOULD → MUST if cheap** |
| A6 | **Treg** (AI model gateway): generate a festive **"Family Wrapped" card** image (gifts claimed, money settled, events) and a gift-idea image when someone asks "@elf ideas for dad under 500k" | +1 partner judge with a visible, shareable output | SHOULD |
| A7 | **Gift ideas**: "@elf ideas for Linh under 500k" → uses Supermemory facts (likes/allergies) + Firecrawl/Anchor search of a shop → 3 suggestions with real prices | Makes memory feel magical; ties 3 partners together | SHOULD |
| A8 | **"Call Grandma"** — "@elf call grandma and ask what she wants" → Photon voice line + AssemblyAI live speech → wishlist items appear on the board. Includes family members who don't text | Big emotional demo moment; same tech Chorus proved works | COULD (Week 3–4) |
| A9 | **Hedra talking-elf Santa reveal** (already in 03 §9b) | Wow moment | COULD |
| A10 | Snow-globe / festive visual polish on the board (no 3D needed) | Visual bar is high | COULD |

## 5. Differentiation lines (use in README + video)
- vs Kolo Circle: "No app to install — GroupElf lives inside the chat you already have; the board is a bonus."
- vs Chorus: "Chorus makes one film once; GroupElf runs your family's whole season, every day."
- vs dev tools: "Built for your mom, not your CI."

## 6. Target partner count (all real code)
Week 2 entry: Convex, Photon, Mastra, AssemblyAI, Firecrawl, Anchor Browser, Sentry, **Treg** = 8.
Later: Supermemory, WorkOS, Hedra, Composio, Revyl/Entire = up to 13.
Rule stays: never add a partner just for the badge — each must do something a judge can see in the demo or the proof pack.
