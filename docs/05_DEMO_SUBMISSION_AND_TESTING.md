# 05 — Testing, Demo & Submission

## 1. Test layers
| Layer | Tool | Must pass before |
|---|---|---|
| Pure libs (money, settle, santa, priceRule, text) | vitest + fast-check | every commit |
| Convex functions | `convex-test` + vitest | every commit |
| Agent evals (30 EN/VI messages) | `npm run eval` (real model, small) | Day 3 end, Day 5 |
| E2E manual | real iPhone + group chat | Day 4, Day 5 rehearsal |
| Board UI | Playwright smoke (optional: Revyl flow) | Day 5 |

CI (GitHub Actions): `npm ci && npm run typecheck && npm test` + gitleaks secret scan.

## 2. Demo video (≤ 90 s, split screen: phone left, board right)
| Time | Scene |
|---|---|
| 0–8 s | Hook: a messy family chat scrolling. "Every December, the group chat breaks." |
| 8–15 s | Add GroupElf to the chat. Board opens from the link the bot posts. |
| 15–30 s | 🎙️ Voice note "Mom wants the blue scarf, size M, under 50". Board: item slides in with 🎙️ badge. Bot replies. |
| 30–42 s | Paste product link → card gets image, price, stock. |
| 42–55 s | "I paid 1tr2 for the turkey" + "Minh paid 400k for wine" → "@elf who owes who?" → settle-up reply + Money tab animates. |
| 55–68 s | "@elf secret santa budget 500k" → each phone gets a private reveal; group sees only "🎅 Drawn!". |
| 68–80 s | Price drop alert arrives (`demo.forcePriceCheck`, labelled simulated) → 📉 chip on board. |
| 80–90 s | Partner logos with one line each + "No new app. Just your group chat." |

Record with real phones; keep a backup recording made the day before.

## 3. Submission checklist (verify each with a link or command output)
- [ ] Public GitHub repo, README with: problem, demo GIF, architecture diagram, **Partner usage table with exact file paths**, run guide, env var names, privacy notes.
- [ ] Landing has "Try it now" web chat + "Watch the 27 s demo" as the primary button; `/g/demo` works logged out (08 §4 A1–A2).
- [ ] One-line pitch contains a measured number; proof pack present: `docs/validation.md`, `docs/proof/run-trace.json`, `docs/qa.md`, `docs/diagrams/*.svg`, `docs/screenshots/` (08 §4 A3–A4).
- [ ] `hackathon.md` at root via Build Break skill (`/buildbreak check` → all `ready`).
- [ ] Live URL works in incognito: landing + `/g/<demo shareToken>`.
- [ ] Demo video public (YouTube unlisted/X), linked in README.
- [ ] Submitted on buildbreak.sh before **Monday 14:59 ICT** (Sunday 23:59 PT). Target: Sunday 20:00 ICT.
- [ ] Tagged release `v0.N-weekN`.
- [ ] Post on X tagging @convex_dev @waynesutton and partner accounts used (with the video).

## 4. Weekly re-entry plan
Rule: a weekly winner can still win the Grand Prize but **cannot win another weekly prize with the same app**. So GroupElf re-enters each week only **until it wins one**; after that it competes only for the Grand Prize.

| Week (deadline ICT) | Add | Partner judges reached |
|---|---|---|
| Week 2 (Mon Dec 28 14:59) | MVP: Convex, Photon, Mastra, AssemblyAI, Firecrawl, Sentry, + Anchor Browser fallback | 7 |
| Week 3 (Mon Jan 4 14:59) | Supermemory facts + allergy warnings, WorkOS admin, Hedra talking-elf Santa reveal | +3 |
| Week 4 (Mon Jan 11 14:59) | Composio Calendar + Gmail digest, "Trip mode" for January | +1 |
| Week 5 / final (Sat Jan 16 08:00) | Revyl test flows in CI, Entire session capture, final polish for Grand Prize | +2 |

If GroupElf wins a week early: keep adding to it for the Grand Prize, and (optional) build a small second app for the remaining weekly prizes, aimed at that week's prize partners.

Each week: re-read that week's prize on buildbreak.sh on Monday after 00:00 ICT (it unlocks Monday 9:00 AM PT = Tuesday 00:00 ICT) and adjust the plan toward it.
