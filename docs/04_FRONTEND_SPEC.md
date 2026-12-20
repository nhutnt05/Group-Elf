# 04 — Web Board Spec

Stack: Vite + React + TypeScript + Tailwind + `convex/react`. Mobile-first (people open the link from iMessage). Deploy: Vercel (or Convex static hosting).

## 1. Routes
| Route | Who | Content |
|---|---|---|
| `/` | Public | Landing: hero "Your group chat, organized ✨" + **one-line pitch with a measured number**; primary button **"▶ Watch the 27 s demo"** (muted autoplay `<video>` with captions, poster image); **"Try it now"** split view: fake group chat (3 demo members, text + hold-to-record voice) on the left, live `/g/demo` board on the right; "Add GroupElf to your iMessage group" steps; privacy summary; partner logos row with "how we use it" tooltips. A persistent **"Watch demo"** button in the header on every page |
| `/g/:shareToken` | Anyone with link | The board (tabs below) |
| `/g/:shareToken?me=:memberId` | Member | Same board, surprise-protected for that member ("I am…" picker stored in localStorage, try/catch) |
| `/santa/:revealToken` | One person | "You are Secret Santa for **Emma** 🎁 · budget $50.00" + snow animation |
| `/g/demo` | Public | The demo group board (reset hourly by cron; banner "Demo — resets every hour") |
| `/admin/:shareToken` | WorkOS-authenticated admin | Rename group, currency, remove items/expenses, memories list, connect Calendar (Composio) |

## 2. Board layout (`/g/:shareToken`)
- **Header:** group name, member avatars (initials), live dot "synced", "I am…" picker.
- **Tabs:** 🎁 Wishlists · 💸 Money · 📅 Events · 🧠 Memory (SHOULD) · ⚡ Activity.
- **Wishlists:** one column/card per member; item card = image, title, notes, budget, current price + sparkline (priceSnapshots), stock badge, "📉 −18%" chip on drop, status pill (open/claimed/bought), source badge (🎙️ voice / 🔗 link / 💬 text). Button "I'll get this" → `wishlist.claimFromBoard` (requires me= set).
- **Money:** total spent, per-person net bar (green owed / red owes), settle-up list "Minh → Lan 340,000₫", expense list with undo (admin).
- **Events:** upcoming timeline; "Add to calendar" (.ics download; Composio sync badge if connected).
- **Activity:** real-time feed; new items slide in with a subtle highlight (this is the demo "wow": phone sends → board animates).

## 3. Design
- Light and festive (Dec 2026 redesign): warm canvas `#FFF8EE`, white surfaces, ink `#17130F` text, thin `#EADCC6` borders and soft shadows; holly `#E11D48` primary buttons; the product's own motifs carry the look (iMessage bubbles, hanging gift tags for the measured numbers), spruce `#0E3B2E` headings on a mint privacy panel, pine `#15803D`, iMessage blue `#0A84FF` in the try-it chat. Fonts: Fredoka (display, weight 600) + Inter (body), via Google Fonts in `index.html`. Light theme is forced (`forcedTheme="light"`); the Wrapped card keeps its own dark overlay.
- Snow particle layer is **off by default**, toggle in header (respect `prefers-reduced-motion`).
- Empty states with one-line instructions ("Say *@elf Mom wants…* in your chat").
- Numbers formatted with `Intl.NumberFormat` per group currency/locale. Never float math in UI except display.

## 4. Components
`BoardHeader`, `MemberPicker`, `WishlistColumn`, `ItemCard`, `PriceSparkline`, `BalanceBars`, `SettleUpList`, `ExpenseTable`, `EventTimeline`, `ActivityFeed`, `MemoryPanel`, `SnowToggle`, `SyncedDot`, `EmptyState`.

## 5. Acceptance
- Board reflects a new chat action in < 2 s after the mutation commits.
- Lighthouse mobile ≥ 90 performance/accessibility on `/g/demo`.
- No phone numbers, emails, or Santa assignments in any network response (check in DevTools).
- Works on iPhone Safari width 375 px.

## 6. Implementation notes (Day 4 / P4.1)
- Routing: a 30-line `src/lib/router.ts` (no router dependency) for `/`, `/g/:shareToken`, `/santa/:revealToken`. `?me=` and localStorage `groupelf:me:<token>` hold the "I am…" choice (localStorage wrapped in try/catch).
- Board: `src/pages/BoardPage.tsx` + `src/board/*` (BoardHeader, MemberPicker, WishlistColumn, ItemCard, PriceSparkline, BalanceBars, SettleUpList, ExpenseTable, EventTimeline, ActivityFeed, SnowToggle/SnowLayer, SyncedDot, EmptyState). Wish cards are paper gift tags on a red string (the one decorative idea); everything else stays plain on navy.
- New rows (wishes, expenses, events, activity) slide in with a gold glow only when they arrive after the first load; `motion-safe` everywhere, snow off by default and disabled under reduced motion. The Activity tab shows a count of rows that arrived while you were on another tab.
- Simulated prices show a "Simulated price drop" pill on the card; the sparkline caption names the sources (firecrawl / anchor / simulated).
- Not built yet: 🧠 Memory tab (needs Supermemory, SHOULD), landing video + "Try it now" chat (P4.3), `/admin` (WorkOS), Composio sync badge, expense undo button (admin only; the chat "@elf undo" works).
- `tsconfig.app.json` includes `convex/` (tests excluded) because the app imports `convex/_generated/api` and `convex/lib/money.ts`.

## 8. Implementation notes (Day 4 / P4.3)
- Landing (`src/pages/Landing.tsx`): one-line pitch with a measured number ("settle-up checked on 10,000 random families", `scripts/settle-proof.ts`; the unit test runs 1,000), primary **"▶ Watch the 27 s demo"** button and a "Try it now" link.
- `WatchDemo` (`src/components/WatchDemo.tsx`): Radix dialog with an autoplay `<video>` (narrated, sound on since the user opened it) + captions track. Files live in `public/demo/`: `groupelf-demo.mp4` (H.264), `groupelf-demo.webm` (VP9 fallback), `groupelf-demo.vtt` captions, `groupelf-demo.jpg` poster. If both sources fail the dialog says the video lands soon. The landing page also shows the same video inline (`DemoVideo`). The video is a screen recording of the real app (dev backend, waits sped up) with a synthesized voice-over (Edge neural TTS) and the synthesized voice note itself; frames are held where a narration line is longer than its step. A header "Watch demo" button is on the landing page, every board and the Santa page.
- "Try it now" (`src/try/TryChat.tsx`): pick one of 3 demo people, type or **hold the mic** (pointer or Space/Enter held; `useRecorder`, MediaRecorder webm/opus or mp4, 30 s max, < 0.6 s dropped). Starter lines fill the input. A visible note says the demo is public and erased hourly. The live board sits beside it (`BoardPage embedded`: no page chrome, "I am…" kept out of the URL); stacked on mobile.
- Family Wrapped card shows under the board header when one exists.

## 7. Implementation notes (Day 4 / P4.2)
- `src/main.tsx` imports `./instrument` (Sentry, only when `VITE_SENTRY_DSN` is set) before anything else and wraps the app in `Sentry.ErrorBoundary` with `CrashNotice` as fallback.
- Hosting: Vercel. `vercel.json` sets the build to `npx convex deploy --cmd 'npm run build'` (deploys Convex prod and injects `VITE_CONVEX_URL`), output `dist`, and rewrites every path to `index.html` so `/g/...` and `/santa/...` load on refresh.

### Landing page as built (Dec 2026)
Hero (headline, chat-to-tag animation played once, still under reduced motion) · measured numbers as hanging tags · "What it does": six features from the agent's tools, each with an example message that fills the live chat input when tapped (not sent; `src/try/tryEvent.ts`) · live chat + embedded `/g/demo` board · inline demo video · three start steps · privacy · partners. Step 1 shows the iMessage line from `VITE_ELF_LINE`; when unset the page says GroupElf is in early access and points to the live chat.
