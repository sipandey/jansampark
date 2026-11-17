# Progress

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
