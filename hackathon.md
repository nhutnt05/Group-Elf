# Hackathon log

- **Project:** GroupElf
- **Event:** Build Break
- **What it does:** A holiday assistant for iMessage group chats that turns voice notes, links and messages into a live shared board of wishlists, price drops, Secret Santa, expenses and events (planned in `docs/`; the code is still the Convex starter).
- **Live app:** not deployed
- **Repo:** https://github.com/nhutnt05/Group-Elf
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** none
- **Partner stack:** convex
- **Convex features:** schema, tables, queries, mutations, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-19T03:49:00Z
- **Last updated:** 2026-12-19T03:54:16Z

## Partner evidence

- **Convex:** backend for the starter chat, message schema, list query and send mutation (`convex/schema.ts`, `convex/messages.ts`, `src/main.tsx`, `src/Chat/Chat.tsx`)

## Log

### 2026-12-19 - working tree
Started the project as a Convex app from the `react-vite-shadcn` template
(React, Vite, Tailwind, shadcn/ui). The app is still the starter chat: a
`messages` table, a `list` query and a `send` mutation, read live in the UI
with `useQuery` and `useMutation`. No commits yet, so the start time is the
scaffold time on disk. Convex features: schema, query, mutation, realtime
queries (`convex/schema.ts`, `convex/messages.ts`, `src/Chat/Chat.tsx`).
