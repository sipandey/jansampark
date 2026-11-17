# Jansampark — instructions for the coding agent

You are building **Jansampark**, Phase 1 of an AI digital office for Indian public representatives
(MLAs, MPs, councillors). Each morning it prepares ready-to-share social posts for the moments that
matter in the representative's area, lets them approve in one tap (in an installable web app or on
WhatsApp), and keeps a full history.

This file is your entry point. Read it fully, then read the docs in the order below before writing code.

## Read order

| # | File | What it gives you |
|---|------|-------------------|
| 1 | `docs/01-product.md` | Users, scope, journeys, requirements (FR/CH/AI/AC ids) |
| 2 | `docs/02-architecture.md` | Stack, repo layout, modules, jobs, env vars, deployment |
| 3 | `docs/03-data-model.md` | Full Postgres schema, RLS, storage buckets |
| 4 | `docs/04-api.md` | Every route handler, request/response shapes |
| 5 | `docs/05-whatsapp.md` | WhatsApp Cloud API adapter, conversation state machine |
| 6 | `docs/06-ai-gemini.md` | Gemini tasks, prompts, JSON schemas, budgets |
| 7 | `docs/07-poster-rendering.md` | Template format, Sharp renderer, Devanagari rules |
| 8 | `docs/08-pwa.md` | Owner app screens, install, push, share sheet |
| 9 | `docs/09-calendar.md` | Occasion data model, seed format, verification rules |
| 10 | `docs/10-build-plan.md` | Milestones M0–M9 with tasks and acceptance tests |
| 11 | `docs/11-testing.md` | Test strategy, fixtures, mocks, CI |
| 12 | `docs/12-decisions.md` | Decision log (why things are the way they are) |

`docs/progress.md` does not exist yet. Create it in M0 and keep it current (see "Working agreement").

## Stack (fixed — do not swap without a decision entry)

- Next.js (App Router) + TypeScript (strict) on Vercel Pro. pnpm.
- Supabase: Auth, Postgres (with RLS), Storage. Local dev via Supabase CLI.
- Google Gemini via the official `@google/genai` SDK. Model IDs come from env, never hard-coded.
- WhatsApp Cloud API (Meta Graph API) over plain `fetch`. Graph version from env (`v26.0` at time of writing).
- Sharp for poster rendering, with bundled Devanagari fonts.
- `web-push` for Web Push (VAPID). Zod for every external input. Vitest + Playwright.
- UI: Tailwind CSS + shadcn/ui components. Large touch targets, Hindi-first copy.

## Commands (create these in M0)

```bash
pnpm dev            # Next.js dev server
pnpm db:start       # supabase start (local Postgres, Auth, Storage)
pnpm db:reset       # reset + apply migrations + seed
pnpm db:types       # regenerate src/lib/db/types.ts from local schema
pnpm test           # vitest (unit + integration, no network)
pnpm test:e2e       # playwright (mobile emulation)
pnpm lint && pnpm typecheck
pnpm templates:sync # upserts assets/templates/*.json into the templates table
pnpm render:samples # renders every template x format x language into ./out/samples for visual review
pnpm wa:simulate <fixture>  # posts a WhatsApp webhook fixture to the local webhook route
```

## Working agreement

1. **Work milestone by milestone** from `docs/10-build-plan.md`. Do not start a milestone until the
   previous one's acceptance checks pass. At the end of each milestone, update `docs/progress.md`
   (done, deviations, open questions, next) and commit.
2. **Requirement ids are the contract.** Reference FR/CH/AI/AC ids in commit messages, test names and
   code comments where a rule is enforced (for example `// FR6: caption-only edits never re-render`).
3. **Decisions:** if you must deviate from these docs, append an entry to `docs/12-decisions.md`
   (context, decision, consequences) before coding it.
4. **No paid calls in tests.** Gemini and WhatsApp are always mocked in `pnpm test`. Live calls only in
   scripts under `scripts/live/` that the human runs deliberately.
5. **Secrets:** never commit secrets, never log tokens, phone numbers in full, or photo URLs. Read
   config only through `src/lib/config.ts` (Zod-validated env).
6. **Idempotency everywhere:** every job, webhook and generation step uses a unique key so retries
   are safe. Paid AI calls check the budget first (see `docs/06-ai-gemini.md`).
7. **Ask the human** (stop and write the question in `docs/progress.md`) when you need: secrets or
   tokens, Meta dashboard actions (webhook URL, template submission), verified calendar dates, font
   or artwork licensing, or anything that sends real messages beyond the allowlisted test numbers.

## Hard rules (product guardrails — never break)

- Never alter a real person's face, never clone a voice, never generate an image of a real person.
  AI image generation is only for backgrounds and decoration, and only via the admin asset script.
- Nothing is shared or published without an explicit approval event on the **exact revision**.
- Only photos with `status = 'approved'` may appear in posters.
- An occasion with `status != 'verified'` never produces drafts (FR2, AC4).
- Caption-only edits never call an image model and never re-render the poster (FR6, AC2).
- No campaign advocacy, voter targeting or profiling features. Do not add fields that classify
  citizens or voters by religion, caste or community.
- Profile isolation is enforced in the database (RLS) and again in route handlers.

## Definition of done (every milestone)

- `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; new logic has tests.
- Migrations apply cleanly on `pnpm db:reset`; `pnpm db:types` committed.
- Acceptance checks for the milestone in `docs/10-build-plan.md` pass and are noted in `docs/progress.md`.
- No TODOs without an owner in `docs/progress.md`.
