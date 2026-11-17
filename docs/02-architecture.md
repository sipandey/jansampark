# 02 — Architecture

## Overview

```
                ┌──────────────── Channels (adapters) ────────────────┐
 Owner phone →  │  PWA (/app)   WhatsApp webhook (/api/wa/webhook)    │  ← Console (/console)
                └──────────────┬──────────────────────────────────────┘
                               ▼
                    Core services (src/core/*)
     calendar · drafting · revisions · approvals · exports · photos · recap · compliance · brief
                               │
          ┌────────────────────┼─────────────────────┐
          ▼                    ▼                     ▼
   Postgres (Supabase)   Storage (private)     Jobs (Postgres table)
   RLS per org/profile   photos/posters/audio  run by Vercel Cron → /api/jobs/tick
                               │
                     External: Gemini, WhatsApp Cloud API, Web Push
```

**Rule:** channels never touch the database directly for business actions. They call core services,
which enforce permissions, idempotency and requirement rules. Approval from any channel goes through
`core/approvals.approveRevision()` (CH4).

## Repo layout

```
src/
  app/
    (owner)/app/...              # Owner PWA screens (see 08-pwa.md)
    (console)/console/...        # Consultant console
    (admin)/admin/...            # Support: calendar review, jobs
    link/[token]/route.ts        # Device link exchange (CH5)
    api/...                      # Route handlers (see 04-api.md)
    manifest.ts                  # PWA manifest
  core/
    calendar/                    # occasion matching, held logic (09-calendar.md)
    drafting/                    # generation runs, post/revision creation
    rendering/                   # Sharp renderer + template loader (07)
    approvals/  exports/  photos/  recap/  compliance/  brief/  style/
  channels/
    whatsapp/                    # client, webhook parser, state machine, messages (05)
    push/                        # web-push sender, subscription mgmt
  ai/
    client.ts                    # Gemini wrapper: budget check, usage logging, retries
    tasks/                       # one file per AI task with prompt + Zod schema (06)
  jobs/
    runner.ts                    # claim + execute jobs
    handlers/                    # one handler per job type
  lib/
    config.ts                    # Zod-validated env
    db/                          # supabase clients (server, service), generated types
    auth/                        # session helpers, role checks
    i18n/                        # hi/en dictionaries
    log.ts                       # structured logger with redaction
assets/
  fonts/                         # Noto Sans Devanagari, Mukta, Noto Sans (OFL) + LICENSE files
  templates/                     # template JSON + background images (07)
supabase/
  migrations/                    # SQL migrations (03)
  seed.sql                       # demo org, 2 fictional profiles, fixed-date occasions
scripts/
  render-samples.ts  wa-simulate.ts
  live/                          # human-run scripts that call real APIs (send test WA, gen backgrounds)
tests/
  unit/  integration/  e2e/  fixtures/{wa,gemini,images}/
```

## Jobs

A single `jobs` table (03-data-model.md) is the queue.

- Vercel Cron calls `GET /api/jobs/tick` every minute (protected by `CRON_SECRET`).
- `tick` claims up to N jobs with `FOR UPDATE SKIP LOCKED` where `run_after <= now()` and
  `status in ('queued','retry')`, executes them within the function's time budget, and exits.
- Every job has a **unique `key`**. Enqueue uses `INSERT ... ON CONFLICT (key) DO NOTHING`.
- Retries: exponential backoff (1m, 5m, 25m, 2h), max 5 attempts, then `failed` (visible in admin).
- Webhooks never do slow work inline: they verify, persist the inbound event, enqueue, return 200.

| Job type | Key pattern | Purpose |
|----------|-------------|---------|
| `daily_plan` | `daily_plan:{date}` | At 03:30 IST: enqueue `prepare_drafts` for each active profile |
| `prepare_drafts` | `prepare:{profileId}:{date}` | Match occasions (today + next 2 days), create drafts |
| `render_revision` | `render:{revisionId}` | Render poster files for a revision |
| `send_brief` | `brief:{profileId}:{date}` | At profile `brief_time`: push + WhatsApp notice |
| `wa_inbound` | `wa_in:{wamid}` | Process an inbound WhatsApp message |
| `wa_send` | `wa_out:{purpose}:{id}` | Send an outbound WhatsApp message |
| `apply_request` | `request:{requestId}` | Interpret and apply a typed/voice change request |
| `transcribe` | `transcribe:{mediaId}` | Speech-to-text for a voice note |
| `tag_photo` | `tag:{photoId}` | AI photo tagging + quality score |
| `build_recap` | `recap:{recapId}` | Event recap selection + caption |
| `refresh_style` | `style:{profileId}:{yyyymm-ww}` | Rebuild style profile weekly or after 10 edits |

Scheduling: `daily_plan` and `send_brief` are enqueued by `tick` itself (it checks the clock in
`Asia/Kolkata` and enqueues idempotently). Store all timestamps in UTC; compute local dates with
`Asia/Kolkata` explicitly (never server local time).

## Configuration (`.env.example` is the source of truth)

| Var | Purpose |
|-----|---------|
| `NEXT_PUBLIC_APP_URL` | Public base URL |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only, used by jobs and webhooks |
| `GEMINI_API_KEY` | Gemini |
| `GEMINI_MODEL_TEXT` | default `gemini-3.8-flash` |
| `GEMINI_MODEL_TEXT_LITE` | default `gemini-3.1-flash-lite` (ranking, tagging) |
| `GEMINI_MODEL_TRANSCRIBE` | default `gemini-3.5-transcribe` |
| `GEMINI_MODEL_IMAGE` | default `gemini-nano-banana-2.1` (admin asset script only) |
| `AI_BUDGET_DEFAULT_PAISE` | per-profile monthly AI budget, default `15000` (₹150) |
| `WA_GRAPH_VERSION` | default `v26.0` |
| `WA_PHONE_NUMBER_ID`, `WA_BUSINESS_ACCOUNT_ID` | From Meta app → WhatsApp → API setup |
| `WA_ACCESS_TOKEN` | Temporary (24 h) in dev; System User token later |
| `WA_APP_SECRET` | Webhook signature verification |
| `WA_VERIFY_TOKEN` | Webhook subscribe handshake |
| `WA_BRIEF_TEMPLATE`, `WA_TEMPLATE_LANG` | e.g. `brief_ready`, `hi`; empty → pull-only mode |
| `WA_ALLOWED_NUMBERS` | Comma list; in dev, outbound only to these (test number allows max 5) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push |
| `CRON_SECRET` | Protects `/api/jobs/tick` |
| `DEVICE_LINK_TTL_MIN` | default `30` |

Model IDs reflect the Gemini model list as of Nov 2026. Verify them against the Gemini models page
at build time and change only the env defaults if needed.

## Auth model (CH5)

- **Staff** (org_admin, editor, approver): Supabase email OTP.
- **Owners** often have no email. The server creates a Supabase user with a synthetic email
  `owner+{profileId}@users.jansampark.invalid` and **never** sends email to it. Sign-in is by
  **device link**: an editor (or the owner via WhatsApp "login") triggers `POST /api/device-links`,
  which stores a hashed one-time token and sends `https://APP/link/{token}` to the owner's
  WhatsApp. `GET /link/{token}` validates (unused, unexpired), then uses
  `supabase.auth.admin.generateLink({ type: 'magiclink', email })` and redirects through
  the magic-link verification so the browser gets a normal Supabase session, then lands on `/app`.
- Configure Supabase refresh-token lifetime long (e.g. 90-day inactivity) for owners. Sessions are
  per device; owners can see and revoke devices in settings.
- Every route handler resolves the user, then checks access with `requireProfileRole(profileId, role)`
  in addition to RLS.

## Deployment

- Vercel project (Pro: commercial use + per-minute cron). Node.js runtime for all routes that use
  Sharp or the service role. Set `maxDuration` for `/api/jobs/tick` (e.g. 300 s) and keep each job
  bounded (< 60 s); split long work into multiple jobs.
- Supabase project in Mumbai region (`ap-south-1`).
- `vercel.json` cron: `{ "path": "/api/jobs/tick", "schedule": "* * * * *" }`.
- Observability: structured JSON logs with request id and job id; redact phone numbers to last 4 digits.

## Cost guardrails
- Every Gemini call goes through `ai/client.ts`, which (1) checks the profile's month-to-date
  `ai_usage` against its budget, (2) records tokens and estimated cost, (3) falls back to a
  template-only path when over budget.
- Image generation is never called by the runtime app. Only `scripts/live/gen-backgrounds.ts`
  (admin) uses it to create template backgrounds, which a human approves.
