# Progress

Latest first.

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
