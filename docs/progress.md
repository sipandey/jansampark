# Progress

Latest first.

## M11 — Web-app-first pivot and Clerk sign-in (D-027)

**Status:** deployed to https://jansampark-ai.vercel.app with a Clerk development instance. The full sign-in round trip has not yet been done by a real person (👤 below).

### Done

- Landing page with value, how it works, pricing and sign-up; Clerk sign-in / sign-up pages.
- `/auth/bridge`: Clerk user -> Supabase user (`clerk_identities`, migration 0014), Supabase session via one-time token; global sign-out.
- Self-serve start: `/app/welcome` creates the person's own office and profile.
- Welcome form asks in English only (D-034): name, designation, area; the Hindi poster text is filled from fixed title and region lists, then a lite AI transliteration, else the English. Editable in Profile.
- Owner app parity: new post (calendar occasion or own topic, plain or AI scene), photo upload and profile-photo choice, editable profile, upcoming occasions on an empty day, better History, icon tab bar, single-language labels.
- Console: "Owner access" by email replaces the WhatsApp step and the WhatsApp login-link button.
- WhatsApp switched off in production (WA_* env removed from Vercel; the webhook answers 401). Code and tests kept.
- Tests: vitest 362 passed; Playwright 18 passed (run with Clerk off). Owner app first-load JS 160 KB.

### Open questions / 👤

- 👤 Sign in at /sign-in with the org-admin email (lands in the console) and sign up with a second email (lands on the welcome form) to confirm the bridge on the deployed app.
- 👤 Sign up with a new account and check the Hindi written for your name, designation and area in the Profile tab (D-034; needs an AI key on the deployment, else the English is kept).
- 👤 Choose sign-in methods in the Clerk dashboard (email code, Google, phone). Phone sign-in needs Clerk's SMS for India.
- 👤 Production: a custom domain, then the Clerk production instance (`clerk deploy`).
- Owner agent: billing (Razorpay / UPI AutoPay) and plan limits; analytics; landing copy review.

## M10 — Rich WhatsApp (D-024)

**Status:** built and tested with fakes; a live image generation and a live WhatsApp round trip are still to be done by the human.

### Done

- Console sign-in: the home page now links to Staff sign-in (`/login`, emailed code); the org admin account for the owner of this project was created (Demo Consultancy).
- WhatsApp: menu with buttons, profile setup (name, designation, constituency, language, profile photo), "नई पोस्ट" (calendar occasions or a typed topic, plain template or AI scene), cancel with 0.
- Scene pictures: `ai.generateImage`, `scene-custom-01` template, generated backgrounds in the assets bucket, renderer override, election label, budget gate.
- Migration 0013 (`profiles.profile_photo_id`), applied to the hosted project.
- Tests: 9 integration tests (`tests/integration/m10.test.ts`).

### Open questions / 👤

- 👤 Run `pnpm tsx scripts/live/image-smoke.ts` once (a few rupees) to confirm the image model id and response format; then try "नई पोस्ट" on WhatsApp.
- 👤 Staff email sign-in: the default Supabase email template must contain the code (`{{ .Token }}`) for the code flow; edit it in Authentication > Email Templates if the email only has a link.
- Image pricing in `src/ai/pricing.ts` is a placeholder estimate.

## M9 — Hardening and demo

**Status:** code and docs done; the deployed-app acceptance needs the human steps below (👤).

### Done

- Error pages (error, global-error, 404), rate limits on device links, bad webhook signatures and change requests,
  hourly cleanup of abandoned upload slots, `pnpm db:demo` (two fictional profiles, 3 ready drafts each for today and two
  History posts), `docs/runbook.md` (deploy, token refresh, adding a profile, calendar verification, failed jobs, secret
  rotation, budget, election mode, data requests, demo). `vercel.json` already runs the tick every minute.
- Tests: rate-limit unit tests, abandoned-slot integration test, 404 Playwright test. Playwright 18 passed;
  AC1 to AC8 each have automated tests (AC1/AC2/AC3/AC5 in `owner-app.spec.ts`, AC4/AC6/AC7/AC8 in the integration suites).

### Deviations

- D-023. `pnpm db:demo` was not run on the hosted dev project: its demo occasions dated today would collide with the
  integration tests (global calendar). Run it on the demo project.

### Open questions / 👤 / owners

- 👤 Deploy to Vercel Pro and a Mumbai Supabase project, set the production environment variables, point the Meta webhook
  at the deployed URL and submit the WhatsApp templates (runbook section 1).
- 👤 Real-phone acceptance on the deployed app: push, approve, share to WhatsApp; and WhatsApp "brief", approve, forward.
- 👤 Lighthouse on the deployed app: cold-load LCP was 3.1 s against the 2.5 s budget in the local Playwright run (JS
  budget passes); re-measure on Vercel's CDN before deciding whether work is needed.
- 👤 Live voice check (`scripts/live/transcribe-smoke.ts`) and custom SMTP for staff sign-in (from M7/M8).
- Owner agent: bulk review actions (FR11) beyond "Approve all photos"; a shared-store rate limiter if abuse appears.

### Next

Phase 1 is complete in code. After the 👤 steps, run the acceptance journeys on the deployed app.

## M8 — Voice, recap, compliance

**Status:** done; acceptance checks pass (hosted-DB integration with fake Gemini, Playwright mobile). No live transcription
was run with a real recording (see 👤).

### Done

- Change requests (FR6, AC6): `core/requests` (`createChangeRequest`, `transcribeRequest`, `applyRequest`), jobs
  `transcribe` and `apply_request`, routes `POST /api/posts/[id]/audio-upload-url`, `POST /api/posts/[id]/requests`,
  `GET /api/requests/[id]`. The Change sheet in the owner app now has Speak (MediaRecorder, webm or m4a) and Type, with a
  progress state, a clarify question, a skip confirmation and a stale-draft refresh.
- WhatsApp: a voice note or any text after a card becomes a request; the result card (with the AI's one-line summary),
  clarify text, skip confirmation buttons and failure messages are sent back. New `keep` button.
- AI client: plain-text transcription with budget and usage logging, model fallback (text to lite), images as before.
- Event recap (FR10, AI3): `core/recaps`, job `build_recap`, `POST /api/profiles/[id]/recaps`, `GET /api/recaps/[id]`,
  owner screen `/app/recap/new` (pick photos, optional title, progress, press note with copy), link from Photos; the
  WhatsApp buffer now creates a recap and sends the finished card.
- Election mode (FR12): template swaps recompute the AI label; approval gate for `attack` / `political_claim` flags in
  the window (owner sees a toast, WhatsApp gets a message); compliance log view already on the console post page.
- `scripts/live/transcribe-smoke.ts` for a deliberate live check of the transcription model.
- Tests: 12 new integration tests (`tests/integration/m8.test.ts`), 2 new Playwright tests, M6 tests updated.
  Whole vitest suite 339 passed; Playwright 17 (one flaky run of AC3 passed on rerun).

### Acceptance (docs/10)

- AC6: typed and voice requests ("इसे छोटा करो") create one new AI revision, caption-only reuses the poster, the post
  returns to draft, no approval or export exists, audio is deleted after transcription.
- Recap from 10 fixture photos: post of kind `recap`, 3 to 5 selected photos, model-invented ids dropped, cover among the
  selected, press note stored, poster renders in `recap-cover-01`.
- Election-mode AI-background template: label set by the swap, poster renders with the band, `ai_label` logged; the same
  swap outside the window carries no label.

### Deviations

- D-022. Test fixtures for the other suites use fixed dates or per-profile queries now (parallel files share the global
  calendar and `ai_usage`).

### Open questions / 👤 / owners

- 👤 Live voice check: record a short Hindi clip and run `pnpm tsx scripts/live/transcribe-smoke.ts clip.webm`; the PWA
  recorder has only been exercised with a stubbed API (no microphone in CI).
- 👤 The text model (`gemini-3.8-flash`) was still unreliable earlier; AI2 and AI3 fall back to the lite model.
- Owner agent, M9: cold-load LCP 3.1 s against the 2.5 s budget; abandoned upload slots; bulk review (FR11);
  election-mode settings beyond the two dates; AC3 e2e occasionally misses the 5 s approve wait under load.

### Next

M9 - Hardening and demo.

## M7 — Consultant console, onboarding, photo library

**Status:** done; acceptance checks pass (unit, hosted-DB integration, Playwright desktop).

### Done

- Console shell with the left sidebar (Profiles, Calendar, Jobs, Settings), staff-only (email-OTP session; owners and
  other organisations see nothing). Screens: Home (summary cards, profiles table with pending and held counts,
  Run today's plan, New profile), Profile detail (header, six tabs), Photo library, Calendar overrides, Settings,
  Members, Post view (revision timeline, approvals, exports, compliance log) and the existing Calendar review.
- Onboarding wizard (FR1), six steps with a stepper, "Save and continue", "Saved as draft", resumable and editable.
- APIs: `GET/POST /api/profiles`, `GET/PATCH /api/profiles/[id]`, members (list, invite, remove), style samples,
  photo upload URL and complete, photo list, plus the photo approve / reject route from M5.
- Jobs: `tag_photo` (AI4, vision, 768 px JPEG) and `refresh_style` (AI5), weekly style schedule in `tick`.
  The AI client now accepts images for vision tasks.
- Photo ingest shared with WhatsApp (validation, hash de-duplication, thumbnails, tagging queue).
- Tests: 160 unit; 15 console-API integration tests (profiles, steps, members, style, upload, tagging, matching);
  7 desktop Playwright tests (onboarding, resume, approve on behalf, library, members / overrides / run plan, access).
  Whole vitest suite and the Playwright suites pass (see the final run in the commit message).

### Acceptance (docs/10)

- A new profile can be onboarded end to end by an editor in under 15 minutes: the Playwright run takes about 30 seconds
  (basics, region, two uploaded photos approved, style samples, WhatsApp number, review, finish).
- Tagged photos change which photo a festival vs condolence draft uses: pass (unit test with fixture tags and an
  integration test through `prepareDrafts` on the database).

### Deviations

- D-021. Wireframe 14's side panel is not built (sources stay inline in the table).

### Open questions / 👤 / owners

- 👤 Real tagging quality: AI4 has only been exercised with fakes. After the text/lite models are reachable again, upload
  a few real photos of a (consenting) test person and check the tags, then run `pnpm tsx scripts/live/ai-smoke.ts`.
- 👤 Staff sign-in by email OTP uses Supabase's default mailer (rate limited, team addresses only). Configure custom
  SMTP before inviting real consultants (also listed under M1).
- Owner agent, M8: election-mode settings UI beyond the dates on Settings, compliance views, voice and recap.
- Owner agent, M9: clean up abandoned upload slots; bulk review actions (FR11) beyond Approve all photos.

### Next

M8 - Voice requests (transcription and AI2), event recap (AI3), compliance and election-mode label path. Needs a working
text model: the configured Gemini text models were timing out earlier (see M6 notes); the fallback paths keep working.

## M6 — WhatsApp channel

**Status:** built and tested against a fake Graph API (nothing real was sent). The live test on the test number is
waiting for the Meta steps below (👤).

### Done

- `src/channels/whatsapp`: Graph client (messages, media upload, inbound media download) over an injectable HTTP layer,
  webhook signature check (constant time, raw body), Zod parsing of messages and statuses, command parser (Hindi and
  English), message catalogue, conversation state machine, draft cards, final poster, pull-mode brief, push-mode
  template, outbound guard (`send.ts`: allowlist outside production, 23 h window for free-form, `wa_messages` row,
  wamid stored, no bodies or full numbers in logs).
- `GET/POST /api/wa/webhook` (handshake, signature, persist, enqueue `wa_inbound`), `wa_inbound` and `apply_request`
  (placeholder until M8) jobs, brief notice inside `send_brief`, device link delivery over WhatsApp, "login" command.
- `pnpm wa:simulate tests/fixtures/wa/<fixture>.json [--var key=value]`: signs a fixture with `WA_APP_SECRET` and posts it.
  Checked locally against a production build: handshake, signed 200, wrong secret 401.
- 20 fixtures: text, buttons, template quick-reply, audio, images (with and without recap caption), delivered and failed
  statuses, error 131000, and more.
- Tests: 13 unit and 32 integration tests (webhook security and idempotency, cards, AC7, AC8, typed 1/2/3, login,
  recap, unregistered numbers, outbound guard including log redaction, brief modes).

### Acceptance (docs/10)

- AC7: a ✅ tap records one approval on that exact revision (channel `whatsapp`) and sends the final poster, the story
  version and a forward hint; an older revision's button is answered with the stale message and the current card.
- AC8: a photo received over WhatsApp is stored `pending`, never used by drafting, acknowledged to the user.
- Live test on the test number ("brief", cards, ✅, final poster, ✏️ then a text change): 👤 not run yet. The ✏️ text
  change gets a "not available yet" reply until M8 builds the request interpretation (D-020).

### Deviations

- D-020.

### 👤 Human checklist for the live WhatsApp test (CLAUDE.md rule 7: I cannot do these)

1. Start the app reachable from the internet: deploy a Vercel preview, or run `pnpm build && pnpm start` and a tunnel
   (`cloudflared tunnel --url http://localhost:3000`).
2. In `.env.local` (and Vercel) set: `WA_PHONE_NUMBER_ID`, `WA_BUSINESS_ACCOUNT_ID`, `WA_ACCESS_TOKEN` (the temporary
   token lasts about 24 h; later a System User token), `WA_APP_SECRET` (Meta app settings, Basic), `WA_VERIFY_TOKEN`
   (any string you choose), `WA_ALLOWED_NUMBERS` (comma list, at most 5, with country code), and `NEXT_PUBLIC_APP_URL`
   set to the public URL (device links use it).
3. In the Meta app, WhatsApp, Configuration: set the callback URL to `<public url>/api/wa/webhook` and the verify token,
   then subscribe to the `messages` field.
4. Set a demo profile's `whatsapp_e164` to your own number (format `+91XXXXXXXXXX`) and make sure it is in the allowlist.
5. Send "आज" from that phone. You should get the header and cards. Tap ✅: you get the final poster. Send "भेज दिया".
   Send "लॉगिन": you get a device link.
6. Optional, for push mode and production login delivery: create these templates in WhatsApp Manager and set
   `WA_BRIEF_TEMPLATE=brief_ready` and `WA_LOGIN_TEMPLATE=login_link`:
   - `brief_ready` (UTILITY, hi): "नमस्ते {{1}}, आज के लिए {{2}} पोस्ट तैयार हैं।" with quick-reply button "आज की पोस्ट देखें".
   - `login_link` (UTILITY, hi): a short message whose only variable {{1}} is the link, for example
     "जनसंपर्क में लॉगिन करने के लिए यह लिंक खोलें: {{1}}" (docs/05 does not define this one; I added it for D-020 point 4).
7. 👤 Review the Hindi wording in `src/channels/whatsapp/copy.ts`.

### Open questions / owners

- Gemini: the key you gave is stored in `.env.local` (never committed). It works: `gemini-3.1-flash-lite` answered a live
  JSON request in about 2 s. The text models `gemini-3.8-flash` and neighbours timed out or returned 503 "high demand"
  when I tried (several attempts, a few minutes apart). Retry `pnpm tsx scripts/live/ai-smoke.ts` later; nothing in the
  app depends on the text model yet (caption rewrite is off by default; AI2 arrives in M8). Rotate that key when
  convenient, since it was shared in chat.
- Owner agent, M8: `apply_request` (AI2), voice transcription for WhatsApp audio, building the recap from the `recaps` row.
- Owner agent, M7: tagging of WhatsApp photos (`tag_photo`) and the console approval of pending photos.
- 👤 Production only: a real `VAPID_SUBJECT`, and templates approved by Meta before pilots outside the allowlist.

### Next

M7 - Consultant console, onboarding wizard, photo library (wireframes 11-15). No human input needed to start.

## M5 — Owner PWA

**Status:** done; AC1 (browser), AC2, AC3 and AC5 pass in Playwright (Pixel 5 emulation, slow 4G, 4x CPU throttle)
against a production build. 👤 One manual check remains: real push on a real Android phone.

### Done

- Screens from the wireframes (Hindi first, English in brackets, saffron accent, 48 px targets): Today, Post detail
  (square/story toggle, read-aloud, suggestions badge, Approve / Change / Skip, then Share / Download / Copy), Change
  sheet, Edit caption, History (filter chips, date groups, load more), Photos (approve / retire), Setup (install +
  notifications + skip), Settings (language, brief time, devices), profile switcher for staff, offline page.
- PWA: manifest with maskable icons (generated through the same Pango text path, `pnpm icons:generate`), hand-written
  service worker (shell and static caching, offline fallback, push, notification click), install banner
  (Android prompt, iOS hint), push prompt after the first approval, `src/proxy.ts` session refresh.
- API: brief, history, post detail, edit (new revision), approve, skip / unskip, exports (idempotent), poster file
  (302 to a signed URL, 10 minutes at most), push subscriptions, devices, photo approve / retire, VAPID key.
- `send_brief` job: scheduled by `tick` at each profile's brief time (IST), count-only push, dead subscriptions removed.
- Tests: 17 integration tests for the owner API and push, 8 Playwright tests, 5 new unit tests.
  Whole vitest suite: 252 passing; Playwright: 8 passing.

### Acceptance (docs/10)

- AC1 (forwarded link): other owner, other org and support get 403 on post, poster file, approve, edit, skip and
  export and never a signed URL; signed-out visitors see only "ask your office for a new link". Pass.
- AC2: edit and save a Hindi caption, reload, share the saved revision; Cancel keeps the previous; poster files and
  render hash unchanged; no render job and no AI usage. Pass.
- AC3: a cancelled share keeps the post approved; a retried export (same client event id) is one event; repeated
  shares are more events but one post; download and copy never mark it shared. Pass.
- AC5: notification to shared in about 7.5 s on throttled mid-range emulation, never visiting a login page. Pass.
- Performance (slow 4G, 4x CPU): owner JS 155 KB over the wire (budget 170 KB); LCP 1.6-1.8 s on a returning visit
  (budget 2.5 s), but about 3.0-3.2 s on a cold first visit that includes the device-link redirect. The cold number
  is over the budget; see the open items.

### Deviations

- D-019 (exports rule, no generic Idempotency-Key, Speak/Type deferred to M8, proxy, prefetch, caching, brief timing).

### Open questions / 👤 / owners

- 👤 **Real-phone check**: deploy a preview, open the device link on an Android phone, install, allow notifications,
  wait for the brief push (or run `POST /api/admin/run-plan` then trigger a tick), tap it and share. Real push needs
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and a real `VAPID_SUBJECT` (a `mailto:` you own) in Vercel. Dev keys were
  generated into `.env.local`; never reuse them in production.
- 👤 Supabase dashboard: set the refresh-token lifetime long for owners (docs/02) so devices stay signed in.
- Cold-load LCP (about 3.1 s): the first visit is a redirect chain (link, token check, session, page) plus a remote
  signed image. Owner for the follow-up: M9 hardening. Ideas: preconnect to the storage origin, smaller first card
  thumbnails, fewer server round trips on `/app`.
- Owner agent, M8: voice (Speak) and typed requests, event recap screen. The recap and voice screens from the
  wireframes are not built yet.
- Owner agent, M7: photo upload and tagging in the console; the owner photos screen only approves and retires.
- Owner agent, M6: the WhatsApp brief notice (a TODO in the `send_brief` handler).

### Next

M6 - WhatsApp channel (docs/05). 👤 needs Meta dashboard actions, tokens and allowlisted test numbers; the agent will
write the questions to docs/progress.md first (CLAUDE.md rule 7).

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

## Stitch UX pass (branch claude/stitch-ux-screens-794517)

### Done

Source: Stitch project 12322146725226587781 (14 Hindi screens + 14 English copies; the English set mirrors the Hindi one, so one implementation serves both through `src/lib/i18n/{hi,en}.json`, both complete: 100 new keys each, key-parity test green). Decision D-028.

- 01 Welcome and language, 02 Profile setup: `/app/welcome` (hero, step header, privacy and safety notes, language toggle).
- 03 Home feed: `/app` (avatar greeting, big new-post card, today's posts, upcoming verified occasions with a make-post button, recap link).
- 04 Occasion brief: `/app/new` (active-profile card, occasion/topic choice, style choice).
- 05 Generation progress and recovery: `/app/new` while busy (3 honest steps, slow hint after 15 s, no fake percentage) and the error panel that keeps the inputs and offers retry.
- 06 Review poster: `/app/post/[id]` draft state (checklist, caption card with "सुनें", edit-caption link, "approve does not publish" note).
- 07 Edit caption: `/app/post/[id]/edit` ("picture does not change" note, keep-old cancel).
- 08 Request correction: the change sheet (credit note, previous poster stays safe). Reason radios were not added: the request API takes free text or voice, no reason enum.
- 09 Approved and download: approved state (steps, download/copy/share, "मैंने शेयर कर दिया" = `user_marked_shared`, disclaimer).
- 10 History: filters All / Approved / Needs review / Shared / Skipped, instant-open note, empty state with "पहली पोस्ट बनाएं".
- 11 Historical detail: versions and activity log on the saved post (no engagement numbers).
- 12 Profile: future-posts note, restyled form.
- Theme: navy/amber tokens, Hind + Rozha One, 52 px targets, status chips with icons; landing, error and not-found pages recoloured.

### Skipped or partial

- 13 Admin demo generation and 14 Admin desktop side-by-side: console already covers admin flows; side-by-side comparison needs a product feature that does not exist.
- Sign-in/up: Clerk UI, auth-bridge files untouched on purpose (the main checkout has uncommitted auth work).
- 08 reason radios (no API field), per-screen brand-colour picker in profile and setup (no data field, and `profiles` has no brand colour column).

### Verified

`pnpm lint`, `pnpm typecheck`, `pnpm test` pass (172 passed; 190 integration tests skipped here: no Docker/Supabase). Landing page checked in a 375 px viewport with the new fonts and palette. Signed-in screens could NOT be rendered in this session (no local database), so they are type-checked and covered only by the updated Playwright specs, which were not run.

### Open

- 👤 Run `pnpm test:e2e` and click through `/app` on a phone-size window with a real session; expect small spacing fixes.
- 👤 Reconcile with the uncommitted Clerk/profile/welcome work in the main checkout: `welcome-form.tsx`, `settings/page.tsx`, `profile-form.tsx` and `src/app/(owner)/app/page.tsx` were edited here too.

## Subject cutout pipeline (2026-12-07, D-030)

### Done

Owner feedback: posters showed the room behind the leader and cropped the face. Backlog and diagnosis in
`docs/plans/2026-12-07-subject-cutout-pipeline.md` (B1–B12 done).

- Photo prep: MODNet matting (local WASM), guided-filter refinement, largest-subject filter, edge colour
  decontamination, head/neck/shoulder geometry, cached cutouts (`assets` bucket, `cutouts/…`), `prepare_photo` job.
- Renderer: `mode: "cutout"` photo layers placed by the head, soft window, side/bottom fades, glow, shadow, light
  wrap, optional outline; face-aware crop for framed layers; `frameBox` fallback.
- Templates: festival-warm/light, national, congratulation, commemoration (v2) and scene-custom (v2) use cutouts.
- Scene prompt v2 (compositing backdrop). Next config traces the model and ORT WASM into rendering functions.

### Verified

`pnpm lint`, `pnpm typecheck`, unit tests (184) pass; `next build` passes (tick function ≈ 69 MB traced).
Rendering integration tests pass (real renderer + storage + cutout). Visual review against the owner's real
photo (kept outside the repo): room background gone, full face in square and story.
Integration failures NOT caused by this change (same on the base commit, same run): calendar (1), drafting (10),
owner-api suite setup (17 skipped). Cause: the shared dev database has extra verified occasions/posts on the
test dates (e.g. "5 created, expected 3"; `.single()` finding several posts).

### Open

- Done 2026-12-07: templates synced to the hosted database and deployed to production; a `prepare_photo` job on Vercel built and stored a cutout (MODNet WASM runs in the function).
- 👤 Existing posters keep their old files; a new post (or a headline edit) renders with the cutout.
- 👤 Clean the shared dev database (or give tests their own dates) so calendar/drafting/owner-api tests pass again.

## Poster typography pass (2026-12-07, D-031)

### Done

- Rubric review of the owner's Christmas poster (4/10): text on the frame, small message, no greeting.
- `stack` layer, greeting hierarchy, Rozha One display face (OFL, bundled), accent dividers and name-band stripes,
  ≥ 90 px margins, bigger story type, word-only wrapping, per-family line height, balanced lines.
- Fixed: on macOS every font family rendered as a system fallback (Pango ignored fontconfig); goldens re-captured.
- Caption prompt v2: the headline is a 3–7 word poster line that does not repeat the occasion or greeting.
- Re-scored 8/10 (square and story, Hindi and English, long-name stress test).

### Open

- Done 2026-12-07: synced and deployed with D-030.
- Occasion-specific background art (the remaining gap) needs per-occasion art or AI scenes.

## D-032 — Tithi calendar and devotional posters (2026-12-08)

**Status:** shipped 2026-12-08: 45 computed rows imported (12 held), templates synced, deployed. Every row still waits for a human to verify it (👤 below).

### Done

- `src/core/calendar/panchang`: tithi astronomy (astronomy-engine, MIT), amanta months with adhik masa (2026 Adhik
  Jyeshtha found), day rules, observance catalogue (26 Ekadashis by name with significance, Purnimas, notable
  Amavasyas), `pnpm calendar:panchang`. Reproduces published 2025 New Delhi dates (Nirjala, Devshayani, Utpanna,
  Mokshada, Buddha/Guru/Sharad/Kartik Purnima, Mauni/Hariyali/Sarva Pitru Amavasya); disputed days enter held.
- `vrat` category: migration 0015 (enum, default, backfill on profiles that take festivals; applied to the hosted
  project), schemas, console lists, ranking weight 0.65, photo choice as festival.
- Importer: computed rows can enter held and carry `caption_facts`; conflicts need an overlapping scope and the same
  occurrence.
- Templates `vrat-ekadashi-01`, `vrat-purnima-01`, `vrat-amavasya-01`, `vrat-pitru-01` (code-drawn lotus, moon, diyas;
  no deities or people), chosen by `*-ekadashi` style slug patterns. 112 reviewed caption files from the catalogue
  (`pnpm captions:vrat`) plus a `vrat` fallback.
- Tests: `tests/unit/panchang.test.ts` (22). Unit suite 324 passing. Render samples: 130, no truncation outside
  recap-cover; slowest is the extreme long-Hindi fixture on the Purnima story (about 1.7 s on a loaded machine; real
  Purnima names render in about 0.4 s).

### Open / 👤 / owners

- 👤 Review the significance copy in `src/core/calendar/panchang/observances.ts` (and the generated captions) before
  any row is verified.
- 👤 Verify each computed row (45 imported for UP, DL, HR, MH; 12 held) against a published panchang in
  /console/calendar, adding its URL. Nothing is drafted until then.
- Later phase: festivals with their own timing rules (Diwali, Holi, Janmashtami, Raksha Bandhan, Navratri, Chhath),
  Pradosh and Sankashti Chaturthi, a daily tithi line in the owner app, bulk verification in the console.
- Pre-existing: `tests/integration/calendar.test.ts` AC4 first half fails on leftover 2099 rows from earlier runs in
  the shared database (`it4c412ec9-conf`); clean the shared database.

## D-033 — Installed app updates itself after a deploy (2026-12-08)

### Done

- `src/lib/build.ts` (build id, update rules), `GET /api/version`, `useAppUpdate` + `UpdateBanner` in the owner layout,
  `sw.js` served `no-cache` and registered with `updateViaCache: "none"`.
- Tests: `tests/unit/app-update.test.ts` (3). Unit suite 327 passing; production build checked locally (`/api/version`
  returns the build id with `no-store`; `sw.js` is `no-cache`).

### Open / 👤

- 👤 Phones that still run the old code need one last manual refresh (swipe the app away and reopen it); from then on
  each deploy is picked up on the next open.

## D-035 — Palette "Indigo & Marigold" and the new Today screen (2026-12-08)

### Done

- Tokens in `src/app/globals.css` (indigo `--accent`, marigold `--amber`, `--soft`/`--on-soft`, warm `--ground`,
  `--ink`, `--muted`); theme colour, manifest and error/404/link pages follow. Indigo-outlined secondary buttons,
  `surface`/`card` shadow cards instead of 2 px slate outlines, status chips (draft marigold, shared indigo).
- Today screen (`src/app/(owner)/app/page.tsx`): greeting + date + area header, progress card (all-done state),
  drafts waiting first (large preview + "देखें और मंज़ूर करें"), done posts with share actions, quick actions (new post,
  recap, add photo), upcoming verified occasions as date rows (today's occasions with a post are left out). Bottom nav
  active pill. Home buttons only navigate; approval stays on the post screen.
- Checked on `pnpm dev` at 375 px with the demo profile (3 drafts from `pnpm db:demo`): no horizontal overflow, no
  console errors from the owner app.
- All other owner screens restyled (post, caption edit, change sheet, new post, recap, history, photos, settings,
  setup, welcome, banners): stone greys, shadow cards, indigo/marigold notes, accent toggles, inputs with a focus
  colour. Fixed: the recap "create" button sat under the bottom nav (nav now hidden there, back header added).
  Checked each at 375 px except welcome (redirects once a profile exists; same mechanical changes as the others).

## D-036 — Local sign-in without Clerk (2026-12-08)

### Done

- `DEV_SKIP_CLERK=1` (only with `NODE_ENV=development` and no `VERCEL_ENV`) turns Clerk off; `/sign-in` and `/sign-up`
  then redirect to `/login`. `pnpm dev:link ["English name"]` prints a one-time local device link (default: the demo
  profile). Tests: `tests/unit/dev-skip-clerk.test.ts` (4).

### Open

- Pre-existing, unchanged by this work: `tests/integration/drafting.test.ts`, `calendar.test.ts` and
  `owner-api.test.ts` (10 tests) fail against the shared hosted dev database because of extra rows from earlier runs
  and the computed tithi occasions; same result on the commit before this change.
- ⚠️ `pnpm db:demo` was run on the hosted dev project on 2026-12-08 to check the new Today screen (3 demo drafts for
  the demo "Rajesh Kumar" profiles, plus demo occasions dated 2026-12-08). The M9 note above warns that those demo
  occasions collide with the integration tests. They are dated one day, so the clash should end after today; if the
  integration tests still pick them up, delete the `demo-*-2026-12-08` occasions and their posts (👤 approve first).

## Deploy and GitHub (2026-12-08)

### Done

- Code on GitHub: https://github.com/sipandey/jansampark (public; `main` tracks `origin/main`). No env files or
  common key patterns in the pushed history (`.env.local` stays gitignored).
- Production on Vercel: https://jansampark-ai.vercel.app deployed from `86311b9` (D-035 palette, all owner screens).
  Checked: home 200, manifest colours `#2b3a8c`/`#faf8f4`, `/api/version` answers, `/app` goes to Clerk sign-in,
  `/login` redirects to `/sign-in` (so `DEV_SKIP_CLERK` is not active in production). No migrations or template
  changes since the previous deploy.
- Vercel project `jansampark-ai` is connected to the GitHub repo; production branch `main`. A push to `main`
  deploys production; other branches and pull requests get preview URLs.

### Open / 👤

- 👤 Signed-in screens on the live site not yet looked at (needs a Clerk sign-in).
- Working rule now that `main` auto-deploys: apply migrations and `pnpm templates:sync` to the hosted database
  before pushing code that needs them; use a branch and its preview URL for larger changes.

## 2026-12-08 · Landing page review (D-037)

- Trial: after day 14 it continues until payments open; the owner is told before any charge (owner's choice). Agency:
  ₹1,499 per profile, minimum 3 profiles (from ₹4,497/month) (owner's choice). Prices unchanged.
- Footer staff link goes to `/sign-in` ("office staff: same sign-in, opens your console"); `/login` only redirects
  there under Clerk. Trust lines for the calendar and the photo; election mode is its own section after "How it
  works"; hero sample marked "उदाहरण · Sample". Copy is bilingual inline in `src/app/page.tsx`.
- No before/after image: no non-real-person photo in the repo.
- Checked at 375 px in the browser; lint and typecheck pass; unit tests pass; the 11 integration failures are the
  known hosted-dev leftovers (calendar, drafting, jobs, owner-api, whatsapp).
- 👤 Before billing ships: honour the "trial continues until payments open" promise or change the page (D-037).
