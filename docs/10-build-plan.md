# 10 — Build plan (Phase 1)

Work top to bottom. Each milestone ends with its acceptance checks passing, `docs/progress.md`
updated and a commit. "👤" marks steps that need the human.

## M0 — Bootstrap
- Next.js (App Router, TS strict), pnpm, Tailwind, shadcn/ui, ESLint, Prettier, Vitest, Playwright.
- Supabase CLI project, `supabase/config.toml`, scripts from CLAUDE.md, `src/lib/config.ts` with Zod env.
- `.env.example` (copy from repo root file), `docs/progress.md`, `docs/12-decisions.md` already present.
- Structured logger with redaction; i18n scaffolding with `hi`/`en`.
- GitHub Actions: lint, typecheck, unit tests (no secrets needed).
- **Accept:** `pnpm dev` serves a Hindi placeholder page; CI green; `pnpm db:start` works.

## M1 — Data model, auth, RLS
- Migrations 0001–0007 from `03-data-model.md`; generated types; seed demo org "Demo Consultancy",
  2 fictional profiles (different districts), 1 editor, 1 support user, owner users.
- Staff email OTP sign-in; `requireProfileRole`; `/api/me`.
- Device links: `POST /api/device-links` (WhatsApp send stubbed until M6 — log the link in dev), `/link/[token]`.
- **Accept:** RLS integration tests (other org, other profile, support user, anonymous) pass; AC1 at the
  API level (403 for unauthorised, link expiry/one-time use) passes.

## M2 — Calendar
- Occasions CRUD + verify/hold endpoints, CSV importer, conflict → held, matching function, seed.
- Console `/console/calendar` (held queue, verify).
- **Accept:** unit tests for matching (scope, categories, overrides, D..D+2 window); AC4 first half
  (conflict → held → no drafts). 👤 Provide pilot districts and a verified festival CSV.

## M3 — Rendering
- Fonts, template spec loader + Zod schema, renderer, 8 starter templates, `pnpm render:samples`.
- `pnpm templates:sync` upserts `assets/templates/*.json` into the `templates` table (bump `version` on any spec change; old revisions keep their `template_version`).
- Render service: upload to Storage, set `poster_paths`, `render_inputs_hash`, reuse when hash unchanged.
- **Accept:** contact sheet reviewed (👤 quick visual check), conjunct test passes, < 1.5 s per format locally,
  election label covers ≥ 10% area when flagged.

## M4 — Jobs and drafting
- Jobs table runner, `/api/jobs/tick`, backoff, admin jobs page.
- `daily_plan`, `prepare_drafts` (match → rank (AI1 with fallback) → choose template + caption variant →
  pick photo → create post + revision 1 → enqueue render), compliance check (AI9) on each revision.
- AI client with budget + usage logging; Gemini fakes for tests.
- Template caption files for all seeded occasions and categories in hi + en (👤 review wording).
- **Accept:** AC4 second half (two profiles, correct name/photo/language/date); rerun of `prepare_drafts`
  creates nothing new; over-budget profile still gets template drafts with zero AI calls.

## M5 — Owner PWA
- Screens from `08-pwa.md`, manifest, service worker, install guidance, push subscription + `send_brief` push.
- Approve, direct caption edit (FR6), share sheet with fallback, exports, History, skip/unskip, read-aloud.
- **Accept:** AC2, AC3, AC5 (Playwright, mobile emulation), push received in a real Android Chrome
  (👤 manual check on a phone using a deployed preview).

## M6 — WhatsApp channel
- Client + outbound guard, media upload, webhook (GET handshake + POST with signature check), parser,
  state machine, message catalogue, pull mode, push mode behind `WA_BRIEF_TEMPLATE`.
- Device link delivery over WhatsApp; "login" command.
- `pnpm wa:simulate` + fixtures.
- 👤 Checklist for the human: run tunnel or deploy preview, set webhook URL + verify token in the Meta app,
  subscribe to `messages`, refresh the temporary token, add pilot numbers to the allowlist (max 5),
  optionally submit the `brief_ready` template.
- **Accept:** AC7 and AC8 with fixtures; live test on the test number: "brief" → cards → ✅ → final poster
  arrives; ✏️ → text change → new card.

## M7 — Console, onboarding, photo library
- Onboarding wizard (FR1), members, photos (upload, approve/retire), AI4 tagging job, photo matching,
  style samples + AI5, console views from `08-pwa.md`, approve on behalf.
- **Accept:** a new profile can be onboarded end to end in < 15 min by an editor; tagged photos change
  which photo a festival vs condolence draft uses (unit test with fixture tags).

## M8 — Voice, recap, compliance
- Voice requests in PWA and WhatsApp: upload/download audio → `transcribe` → `apply_request` (AI2) → new
  revision → notify (push / WhatsApp card). Audio deleted after transcription.
- Event recap (FR10, AI3) from PWA upload and WhatsApp "recap" buffer.
- Compliance log views, election mode settings, label rendering path.
- **Accept:** AC6 with fixtures (Hindi transcript "इसे छोटा करो"); recap from 10 fixture photos produces a
  recap post with 3–5 selected photos; election-mode AI-background template renders with label and logs it.

## M9 — Hardening and demo
- E2E suite for AC1–AC8 green; error pages; empty states; retry UX; rate limits on auth and webhook.
- Lighthouse/perf pass on owner routes; JS budget check.
- Demo seed: two fictional profiles with 3 ready drafts each for "today" (computed at seed time) and History.
- Deploy to Vercel Pro + Supabase (Mumbai); cron configured; 👤 set production env vars.
- `docs/runbook.md`: token refresh, adding a profile, verifying calendar, handling failed jobs, rotating secrets.
- **Accept:** full journey on the deployed app with a real phone: push → approve → share to WhatsApp, and
  WhatsApp "brief" → ✅ → forward.

## Out of Phase 1 (do not build; keep seams)
Meta publishing (`publications` table, `channels/meta` folder with a README only), insights, local pulse,
worker kits, billing, regional languages.
