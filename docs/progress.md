# Progress

Latest first.

## M4 — Jobs and drafting

**Status:** done; acceptance checks pass (unit + hosted-DB integration, fake Gemini only).

### Done
- Jobs: `claim_jobs` (FOR UPDATE SKIP LOCKED, stale-lock reclaim), idempotent `enqueueJob`, runner with backoff
  1 m / 5 m / 25 m / 2 h and failure after 5 attempts, per-job timeout, IST scheduling (`daily_plan` from 03:30 IST),
  `GET /api/jobs/tick` (CRON_SECRET, constant-time compare, `maxDuration` 300), `vercel.json` cron, handlers for
  `daily_plan`, `prepare_drafts`, `render_revision`, `compliance_check`.
- Admin: `GET /api/admin/jobs`, `POST /api/admin/jobs/[id]/retry`, `POST /api/admin/run-plan`, page `/admin/jobs`.
- AI: `src/ai` client (budget before every paid call, Zod-validated JSON with one retry, 429/5xx retry, usage
  logging, IST month window), real `@google/genai` transport, tasks AI1 rank / AI9 compliance / caption rewrite,
  Gemini fake + fixtures (ok, invalid JSON, rate limited). No image model is ever called at runtime.
- Drafting (`src/core/drafting`): `prepareDrafts` (match, rank with fallback, template, caption variant, photo,
  post + revision 1, render and compliance jobs, election label, revival of calendar-skipped posts),
  `createRevision` (FR6: caption-only reuses poster files and enqueues no render), `approveRevision` (CH4: one path
  for all channels), `buildBrief`, `runComplianceCheck`.
- 44 reviewed caption files (16 seeded occasions + 6 categories, hi and en, 3 variants each).
- Migrations 0010-0012 applied: job claiming, `can_approve_as`, key-prefix claiming, `set null` on profile delete
  for `ai_usage` and `wa_messages`. Templates now have `kinds`; `recap-cover-01` is v2 (recap only) and was synced.
- Tests: 64 new unit tests and 49 new integration tests (AI client 8, jobs 16, drafting 25).

### Acceptance (docs/10)
- AC4 second half (two profiles, correct name, photo, language, date): pass.
- Rerun of `prepare_drafts` creates nothing and makes no AI call: pass.
- Over-budget profile still gets template drafts with zero AI calls: pass.
- Also covered: FR4, FR6 / AC2 (caption-only reuse), CH4 (one approval row from two channels), stale approval,
  IST boundary, budget fallback.

### Deviations
- D-018 (AI exclusions are per run, extra fallback weight, brief cap per date, and more).

### Open questions / 👤 / owners
- 👤 **Review the caption wording** in `assets/templates/captions/` (hi and en). Regenerate with
  `pnpm captions:generate` after editing `scripts/gen-captions.py`.
- 👤 **Verify AI pricing and model ids**: `src/ai/pricing.ts` rates are placeholders (`verifiedOn: null`, set high),
  and the model ids in `.env.example` follow docs/02. Then run `pnpm tsx scripts/live/ai-smoke.ts` with a real
  `GEMINI_API_KEY` in `.env.local` (a human runs this; tests never call Gemini).
- 👤 Vercel: set `CRON_SECRET` (the cron route refuses to run without it) and `GEMINI_API_KEY`.
- Owner agent, M5/M7: election-mode rule that `attack` / `political_claim` flags require an editor to approve is
  not enforced yet (flags are recorded and visible only). Also the owner-facing routes for approve, edit, skip and
  export (`recordExport`) arrive with the PWA in M5; the core services they call exist and are tested.
- Photo tags are empty until M8 (AI4), so photo choice currently uses quality and least-recent use.

### Next
M5 - Owner PWA (docs/08): screens from the wireframes, share sheet, push. 👤 needs VAPID keys.

## M3 — Rendering

**Status:** done except the visual check below (👤).

### Done
- `src/core/rendering`: fonts + fontconfig isolation, Zod template spec/loader (canvas bounds, font faces,
  duplicate roles), Pango text auto-fit with truncation, deterministic `renderPoster` (photo crop/mask/border,
  rect, nameplate, logo, label), `render_inputs_hash`, render service, `templates:sync` planner.
- Fonts in `assets/fonts` with OFL licences; 8 starter templates (square + story) in `assets/templates`
  with code-drawn SVG backgrounds; `pnpm templates:generate` regenerates them.
- `pnpm render:samples` renders 80 samples (template x format x hi/en x short/long, plus AI-label cases) into
  `out/samples` with a contact sheet `out/samples/index.html`.
- `pnpm templates:sync` ran against the hosted project: 8 templates inserted; a second run reports unchanged.
- `renderRevision`: uploads PNG+JPEG per format to `posters/{profileId}/{revisionId}/`, reuses by hash, and
  reuses the parent's files for caption-only edits (FR6); refuses any photo that is not approved or belongs
  to another profile.
- Migration 0009 (applied): deferred FKs so a profile with revisions can be deleted. Found by the render tests.
- Tests: 21 unit (specs, determinism, shaping goldens, fit, label, hash, sync planning) + 8 integration.

### Acceptance (docs/10)
- Conjunct test (क्षत्रिय, श्रद्धांजलि, द्वितीय): pass (shaping differs from ZWNJ-split, golden hashes match).
- < 1.5 s per format: pass (about 100-250 ms warm, 70 ms cold font setup).
- Election label covers >= 10% of the area when flagged: pass (all 8 templates, both formats, pixel-checked).
- Contact sheet reviewed: 👤 pending your quick look (see below).

### Deviations
- D-017.

### Open questions / 👤
- 👤 **Open `out/samples/index.html`** (after `pnpm render:samples`) and check the templates look acceptable,
  especially Devanagari text. The sample photos are abstract silhouettes, not people.
- 👤 Template artwork is code-drawn placeholder quality. Replace backgrounds with designer artwork when ready
  (bump the template `version`, then `pnpm templates:sync`).
- 👤 The recap and local-event samples use a synthetic stage scene; real event photos will look different.

### Next
M4 - Jobs and drafting (docs/06 and docs/10). Needs `GEMINI_API_KEY` only for live scripts; tests use mocks.
Remember from D-016: `prepare_drafts` must revive posts skipped because their occasion was held.

## M2 — Calendar

**Status:** done; acceptance checks pass (unit + hosted-DB integration).

### Done
- Core (`src/core/calendar`): pure matching (`match.ts`: D..D+2 window, same-day-only condolence/
  congratulation, category + state/region scope, include/exclude overrides, audit fields), status machine
  (`status.ts`), CSV parser/validator (`csv.ts`), idempotent import planner with conflict → held (`import.ts`),
  DB service (`service.ts`), `findCandidates` for M4, fixed-date national observances (`national.ts`).
- API: `GET/POST /api/occasions`, `PATCH /api/occasions/[id]`, `POST .../verify|hold|retire`,
  `GET/PUT /api/profiles/[id]/occasion-overrides`.
- Console: `/console/calendar` (held queue, upcoming, verify/hold/retire, add source). Basic table; the full
  console layout and the side panel from the wireframes come in M7.
- Importer: `pnpm calendar:import <file.csv> [--dry-run]` and `--national <year>` (drafts, no source URL).
- Migration 0008 (applied to the hosted project): held needs a reason, verified is stamped, posts guard blocks
  drafts for unverified occasions. Demo seed now adds 5 pilot-candidate regions and 32 fixed-date national
  observances (2026 and 2027) as `verified`, demo only.
- `src/lib/clock.ts`: injectable clock and IST date helpers (boundary-tested).
- Tests: 14 new unit tests for matching, status, CSV, import, IST dates plus 13 integration tests (API roles,
  conflict import → both held → nothing matches, DB guard, overrides, two-district matching).

### Acceptance (docs/10)
- Matching unit tests (scope, categories, overrides, D..D+2): pass.
- AC4 first half (conflict → held → no drafts): pass, at the matcher and the database level.

### Deviations
- D-016 (extra guards, global calendar, skipped drafts must be revived in M4).

### Open questions / 👤
- 👤 **Provide the pilot districts and a verified festival CSV** (format in docs/09). Lunar festival dates are
  deliberately not seeded (D-008). Until then only the 16 fixed national days exist.
- 👤 The 5 seeded regions are placeholders; confirm them or give official LGD codes.
- 👤 The demo national observances are marked verified without a source URL. Real data should be imported as
  drafts (`pnpm calendar:import --national 2027`) and verified by a human with a source link.

### Next
M3 — Rendering (Sharp + Devanagari fonts). 👤 needs font files (Noto Sans Devanagari, Mukta, Noto Sans; OFL)
and template artwork decisions, see docs/07-poster-rendering.md.

## M1 — Data model, auth, RLS

**Status:** done; acceptance checks pass against the hosted dev project (D-013).

### Done
- Migrations `20261117000001`–`07` (core, calendar, content, channels, ops, rls, storage) applied to the
  hosted project with `pnpm db:push` (see D-014 for naming). `src/lib/db/types.ts` generated with
  `pnpm db:types` (works over the direct DB connection, no Docker or access token).
- RLS on every table; anon has no privileges; server-only tables (`jobs`, `ai_usage`, `wa_*`,
  `device_links`, `publications`) have no client access; support users see no profile content or storage.
- DB-level guards for hard rules (approval on the exact current revision, immutable revisions); see D-014.
- 4 private storage buckets with size/MIME limits and path-prefix policies.
- Auth: `requireUser` / `requireProfileRole` (bearer JWT or cookie session), `/api/me`, staff email-OTP
  `/login`, `POST /api/device-links`, `GET /link/[token]` (D-015).
- Demo seed (`pnpm db:seed`): "Demo Consultancy", Rajesh Kumar (Lucknow) and Sunita Devi (Pune), org admin,
  editor, support, 2 owner users. Fictional data only.
- Tests: 33 integration tests (RLS matrix incl. other-org editor, other-profile owner, support, anonymous;
  approvals; storage; AC1 at API level: 403s, link expiry, one-time use, preview bots) plus 8 unit tests.
  Integration tests create and delete their own org/users and skip when `.env.local` is absent (CI has no
  secrets, so CI runs only the unit tests until a staging project exists).

### Acceptance (docs/10)
- RLS integration tests (other org, other profile, support, anonymous): pass.
- AC1 at API level (403 for unauthorised, link expiry, one-time use): pass.

### Deviations
- D-014 (migration names, seed script, extra triggers), D-015 (preview bots, token handling).
- `/login` redirects to `/` after sign-in; `/app` and `/console` pages arrive in M5/M7, so a successful
  device link currently lands on a 404 at `/app`.

### Open questions / 👤
- 👤 In the Supabase dashboard (Authentication → Sign In / Providers) turn **off "Allow new users to sign
  up"**. The app only signs in existing users (`shouldCreateUser: false`), but this closes the open door.
- 👤 Email OTP delivery: staff OTP uses Supabase's default mailer (team-member addresses only, rate
  limited). A custom SMTP provider is needed before real staff onboarding.
- 👤 Rotate the DB password and secret key that were shared in chat, once convenient.
- 👤 Integration tests write to the hosted dev project. Decide on a separate staging project before pilot data.

### Next
M2 — Calendar (occasion seed format and verification rules; needs the human-verified date CSV, see
docs/09-calendar.md).

## M0 — Bootstrap

**Status:** done except `pnpm db:start` verification (blocked, see 👤 below).

### Done
- Next.js 16 (App Router, TS strict), pnpm, Tailwind 4, shadcn/ui config (`components.json`, `cn` helper;
  add components with `pnpm dlx shadcn add <name>` as screens need them), ESLint, Prettier, Vitest,
  Playwright (Pixel 7 emulation).
- `pnpm dev` serves a Hindi placeholder page (`src/app/page.tsx`); `pnpm build` succeeds.
- `src/lib/config.ts`: Zod-validated env, lazy `getConfig()`, error names variables only (never values).
- `src/lib/log.ts`: structured JSON logger; redacts secrets, photo URLs and phone numbers (last 4 only).
- `src/lib/i18n`: `hi`/`en` dictionaries, default `hi`, parity test.
- `supabase/config.toml` (project_id `jansampark-ai`), `.env.example` from docs/02 (the README mentions a
  repo-root `.env.example`; none existed, so it was created from the architecture doc).
- CI: `.github/workflows/ci.yml` runs lint, typecheck, unit tests with no secrets.
- Command stubs: `templates:sync`, `render:samples`, `wa:simulate` exit with "not implemented yet" until
  their milestones.
- Tests: 8 unit tests (config, log redaction, i18n); Playwright home spec written.

### Deviations
- D-011 (TypeScript 6.x pin), D-012 (supabase as dev dependency, build-script allowlist). See docs/12.
- Installed pnpm globally with `npm i -g pnpm` (it was not on the machine).

### Open questions / 👤 needs the human
- Docker not installed: per D-013, dev uses the hosted Supabase project (reachable; auth health 200 with the
  publishable key in `.env.local`). `pnpm db:start` stays unverified.
- Supabase hosted project: secret key and DB password are in `.env.local` (gitignored). Verified: REST with the
  secret key returns 200; direct Postgres connection works (`supabase migration list --db-url`, no migrations
  yet). Migrations will be pushed with `--db-url`; no access token needed. Type generation may still need
  `SUPABASE_ACCESS_TOKEN` or Docker (checked in M1).
- 👤 CI has not run on GitHub (no remote yet). Add a remote and push to confirm "CI green".
- 👤 Playwright browsers not installed locally; run `pnpm exec playwright install chromium` before
  `pnpm test:e2e`.
- 👤 UI wireframes were provided for the owner app (10 screens) and consultant console (5 screens).
  They are kept for M5 (owner PWA) and M7 (console); no screens built in M0.

### Next
M1 — Data model, auth, RLS (needs Docker/local Supabase).
