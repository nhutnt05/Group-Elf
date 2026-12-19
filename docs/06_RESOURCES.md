# 06 — Resources (look up APIs here; never guess)

## Event
- Build Break: https://buildbreak.sh · Markdown: https://buildbreak.sh/index.md · Full context: https://buildbreak.sh/llms-full.txt
- Build Break skill: https://github.com/waynesutton/buildbreak/tree/main/skills/buildbreak

## Partner docs (Docs · agent prompt)
| Partner | Docs | Agent prompt |
|---|---|---|
| Convex | https://docs.convex.dev | https://docs.convex.dev/ai/overview |
| Photon | https://photon.codes/docs | https://photon.codes/docs/skill.md · SDK quickstart: https://photon.codes/docs/spectrum-ts/getting-started.md · Webhook verify: https://photon.codes/docs/webhooks/verifying-signatures.md · Index: https://photon.codes/docs/llms.txt |
| Mastra | https://mastra.ai/docs | https://mastra.ai/docs/develop · Convex storage: https://mastra.ai/reference/storage/convex |
| AssemblyAI | https://www.assemblyai.com/docs | https://www.assemblyai.com/docs/coding-agent-prompts |
| Firecrawl | https://docs.firecrawl.dev | https://docs.firecrawl.dev/ai-onboarding |
| Supermemory | https://supermemory.ai/docs | https://supermemory.ai/docs/agents-and-mcp |
| WorkOS | https://workos.com/docs | https://workos.com/docs/agent.txt |
| Composio | https://docs.composio.dev | https://docs.composio.dev/docs/agent-setup |
| Sentry | https://docs.sentry.io | https://docs.sentry.io/ai/agent-setup/get-started |
| Revyl | https://docs.revyl.com | https://docs.revyl.com/agents/skills |
| Entire | https://docs.entire.com | https://docs.entire.com/learn/skills-overview |
| Daytona | https://www.daytona.io/docs | https://www.daytona.io/docs/en/agent-skills |
| Treg | https://treg.to/docs | https://treg.to/skill.md |
| Anchor Browser | https://docs.anchorbrowser.io | https://docs.anchorbrowser.io/skill.md |
| Hedra | https://www.hedra.com/docs | https://www.hedra.com/docs/llms.txt |
| Instabox | https://instabox.sh/docs | https://instabox.sh/llms.txt |

## Known package signals (from Build Break partners.md)
`convex`, `@convex-dev/*` · `spectrum-ts`, `@photon-ai/imessage-kit` · `@mastra/core`, `@convex-dev/mastra`, `@mastra/convex` · `assemblyai` · `@mendable/firecrawl-js` · `supermemory` · `@workos-inc/authkit-react`, `@convex-dev/workos` · `@composio/core` · `@sentry/*`

## Notes verified on 2026-12-15
- Photon `spectrum-ts`: `Spectrum({ providers: [imessage.config()] })`, iterate `app.messages` as `[space, message]`, reply `space.send(...)`, webhooks via `app.webhook(req, handler)`; env `SPECTRUM_PROJECT_ID`, `SPECTRUM_PROJECT_SECRET`, `SPECTRUM_WEBHOOK_SECRET`. A separate `@spectrum-ts/imessage-local` is macOS-only. Group/attachment details: check Messages/Space reference pages.
- Added Dec 19: Anchor Browser — npm `anchorbrowser`, env `ANCHORBROWSER_API_KEY`, AI task `POST /v1/tools/perform-web-task` (prompt + URL + optional JSON schema), always `DELETE /v1/sessions/{id}`. Hedra — v3 API, async jobs (`GET /v3/jobs/{id}`), model `omnihuman-15` for audio-driven character video, TypeScript SDK. Instabox — cloud Linux microVMs for agents, `@insforge/instabox-sdk`.
- Added Dec 19 (from the Chorus repo's evidence): Treg is a model gateway used with model ids like `replicate.image-gen.flux-schnell` (images) and `google-ai.music-gen.lyria-3-clip` (music); its webhooks used an ed25519 signature verifier. Confirm current API in treg.to/docs. Photon also offers a voice line (SIP), used with LiveKit + AssemblyAI for outbound calls.
- `@convex-dev/mastra` component is alpha; prefer plain `@mastra/core` Agent inside a Convex node action, optionally `@mastra/convex` for storage.
