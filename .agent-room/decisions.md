# Decisions Log — jansampark-ai

Short, append-only record of architecture/design decisions and why. A
decision belongs here if a future session (or a future you) would otherwise
have to re-derive it from scratch by reading git history.

## Format

```
### YYYY-MM-DD — short title

**Decision:** what was decided.
**Why:** the constraint or trade-off that drove it.
**Rejected:** what else was considered, and why it lost.
```

<!-- Entries go below this line, newest first. -->

### 2026-11-17 — Milestone-sized commits: raise scope limits

**Decision:** `scopeGuidance` raised from 20 files / 500 lines to 60 files / 5,000 lines. Milestone work is tracked in `docs/plans/2026-11-17-jansampark-phase1.md` (the active plan, derived from `docs/10-build-plan.md`).
**Why:** each Jansampark milestone (M0-M9) is committed as one unit with its tests and docs; M0-M2 each exceeded the old limits and needed a manual bypass. Generated types and the lockfile alone are large.
**Rejected:** bypassing per commit (noisy bypass log, trains everyone to bypass); exempting only generated files (the guard has no per-path exemption).

### 2026-11-17 — Live-test helpers live in scripts/live and use demo data only

**Decision:** `scripts/live/prepare-demo-draft.ts` gives the fictional demo profile a WhatsApp number plus one rendered draft for today (synthetic silhouette photo, labelled demo occasion). WhatsApp and Gemini credentials go only into the gitignored `.env.local`; the sender stays behind the allowlist guard, and nothing is sent to a real phone without the human asking.
**Why:** the live WhatsApp test ("आज" returns a card) needs a draft and a registered number, and CLAUDE.md allows live calls only from human-run scripts under `scripts/live/`.
**Rejected:** seeding the draft inside `pnpm db:seed` (would create posts in every environment), or hard-coding the number (it is personal data).

### 2026-11-17 — Vercel Hobby: daily cron, 60 s functions, external pinger for the minute tick

**Decision:** `vercel.json` ticks once a day (Hobby rejects more frequent crons); the tick, request and recap routes use `maxDuration = 60` with a 45 s job budget. Request and recap jobs also run right after the response via `after()`. A minute-level tick (daily plan, briefs at `brief_time`, retries) needs an external pinger calling `/api/jobs/tick` with `CRON_SECRET`.
**Why:** the user asked to deploy on Hobby; the per-minute cron and 300 s limits in docs/02 assume Pro.
**Rejected:** keeping the per-minute cron (deploy fails on Hobby); dropping the tick (briefs and retries would never run).

### 2026-11-17 — WhatsApp inbound jobs run right after the webhook responds

**Decision:** the webhook POST runs `wa_in:` jobs via `after()` once it has answered 200, like request and recap jobs. The tick stays the safety net.
**Why:** on Vercel Hobby the cron is daily, so a queued `wa_inbound` job waited for the next tick and the owner got no reply (found on the first deployed test).
**Rejected:** relying on an external pinger alone (replies would lag up to a minute).

### 2026-11-17 — Scene pictures composite the real photo; the image model never receives it

**Decision:** on-demand AI pictures are generated from a text-only prompt (no people, faces, text) and the leader's approved photo is composited by the renderer. See D-024 in docs/12-decisions.md. The owner asked to send the photo to the model with a "do not alter" instruction; not built.
**Why:** CLAUDE.md hard rule: never alter a real person's face; a prompt cannot guarantee that, compositing can.
**Rejected:** photo-to-model editing (face drift / deepfake risk in election use).

### 2026-11-20 — One AiTransport, three official SDKs, provider chosen by env

**Decision:** Gemini, OpenAI and Claude sit behind `AiTransport` (`src/ai/providers/*`), chosen by `LLM_PROVIDER` with optional per-capability providers for voice and images. See D-026.
**Why:** the owner wants to compare providers without code changes; budgets, validation and fallbacks stay in one place (`AiClient`).
**Rejected:** a third-party multi-provider wrapper (another dependency between us and each API's features, e.g. Claude refusal fallbacks); OpenAI-compatible shims for Claude.

<!-- no-log: routine change, no decision or anti-pattern worth recording -->

### 2026-11-20 — Web-app-first pivot; Clerk in front of Supabase Auth

**Decision:** WhatsApp is hidden from the product (code dormant, off without WA env); the owner web app gets parity (new post, photo upload, profile editing). Sign-in moves to Clerk with a server-side bridge to a Supabase user per Clerk user, so the schema and RLS stay unchanged.
**Why:** Meta's WhatsApp policy risk for political users; the owner chose to focus on the web app and Clerk login.
**Rejected:** Supabase third-party auth with Clerk tokens (every uuid user column and RLS policy would change); deleting the WhatsApp code.

<!-- no-log: routine config change, Stitch MCP added at local scope outside the repo, no decision or anti-pattern worth recording -->
<!-- no-log: ignored .claude/launch.json (local preview config) so it stops tripping the close-the-loop check -->

<!-- no-log: .claude/launch.json is a local preview-server config for the browser pane, no decision or anti-pattern -->

### 2026-11-20 — Owner app adopts the Stitch design system, screens extended without API changes

**Decision:** navy/amber Stitch tokens replace the saffron wireframe tokens; shared `ScreenHeader`, `ListenPill`, `Note`; the extra screen states from the design (review checklist, download steps, user-reported share, progress/recovery, versions and activity, empty states) are built on existing routes. "मैंने शेयर कर दिया" records `user_marked_shared`, never "published". See D-028.
**Why:** the owner designed the UX in Stitch and asked for it implemented; all of it is achievable with existing exports, revisions and approvals data.
**Rejected:** new reason enum for change requests and a brand-colour column (design-only fields, would need a data-model change); admin side-by-side comparison (no product feature behind it).

<!-- no-log: the uncommitted files in this checkout predate this e2e fix turn (not edited by it); the testid pitfall is already logged in anti-patterns.md -->
<!-- no-log: routine change, next-env.d.ts is regenerated by Next during other sessions test runs, not edited by hand -->

### 2026-12-07 — Leader photos are matted and placed by the head, never sent to an image model

**Decision:** a photo-prep stage (MODNet matting on onnxruntime-web WASM, guided-filter refinement, edge decontamination, head geometry from the silhouette) feeds a `cutout` photo-layer mode that places the person by the head and blends with light (glow, shadow, light wrap). See D-030.
**Why:** posters showed the room behind the leader and Sharp's `attention` crop cut faces; the owner wanted an AI-blended look, and the hard rule forbids generative edits of the face.
**Rejected:** photo-to-image-model editing (cannot guarantee an unaltered face); `@imgly/background-removal-node` (260 MB, AGPL); Gemini masks (coarse, paid per photo).

### 2026-12-07 — Poster text is a flowing greeting stack with a display face

**Decision:** greeting templates use a `stack` layer (occasion in Rozha One, reviewed greeting line, divider, message in Mukta Bold) that scales as a whole, with word-only wrapping, per-family line height and balanced lines. See D-031.
**Why:** fixed per-line boxes left text against the frame, small, and with no greeting; one-word and long occasion names could not both look composed.
**Rejected:** bigger fixed boxes (gaps for short text, truncation for long), AI-written greeting lines (reviewed static copy is safer and consistent).

### 2026-12-08 — Tithi dates are computed, then human-verified (D-032)
**Decision:** Ekadashi, Purnima and notable Amavasya dates come from astronomy (astronomy-engine: Moon–Sun elongation, sunrise per state reference city, Lahiri amanta months) and enter the calendar as drafts through the normal importer; days where traditions differ (vriddhi, kshaya, a tithi ending within 4 h of sunrise) enter held. A human still verifies each against a published panchang.
**Why:** D-008 forbids dates from memory or AI, not computation; computing gives names, months and adhik masa correctly and lets a provider CSV cross-check (a disagreement holds the row).
**Rejected:** hard-coding Ekadashi dates (memory), auto-verifying computed rows (traditions differ on edge days), one row for all of India (sunrise differs by state).

### 2026-12-08 — Welcome asks in English only; Hindi poster text is filled in (D-034)
**Decision:** the welcome form takes name, designation and area once, in English/Hinglish. After the profile is created, `fillHindi` keeps Devanagari input as typed, maps common titles (MP, MLA, Councillor…) and the chosen region's name from fixed lists, and sends only the rest to a lite-tier AI transliteration whose output must be Devanagari. If AI is off or fails, the English is kept and sign-up goes ahead. The Profile tab still shows both languages for corrections.
**Why:** owners rarely type Devanagari, so the required Hindi fields blocked sign-up or got Roman text.
**Rejected:** a rule-based transliteration library (gets Indian names wrong, e.g. Siddharth → सिद्धार्थ); calling AI before the profile exists (no profile budget to check against); blocking sign-up when transliteration fails.

<!-- no-log: design proposal canvas only (homescreen + palette options); no code change; next-env.d.ts was regenerated by `pnpm dev` and restored -->
<!-- no-log: next-env.d.ts is regenerated by Next during test/typecheck runs, not edited by hand -->
<!-- no-log: routine check, the uncommitted UI files in this checkout were edited outside the D-034 welcome-form turn, not by it -->

### 2026-12-08 — Owner app palette "Indigo & Marigold", Today screen leads with drafts (D-035)
**Decision:** indigo primary, marigold for "waiting"/festive (fill only), green done, warm ground behind white shadow cards; Today shows progress, drafts waiting (first with a large preview), done posts, quick actions, then upcoming occasions not already drafted today.
**Why:** the old near-black primary read cold beside festive posters, and "new post" outranked the daily approval job.
**Rejected:** saffron or flag-green chrome (reads as a party colour); the full-size poster as the home preview (slow-4G LCP budget).

### 2026-12-08 — Local-only Clerk bypass (D-036)
**Decision:** `DEV_SKIP_CLERK=1` turns Clerk off only under `next dev` without `VERCEL_ENV`; `pnpm dev:link` prints a one-time device link, so local sign-in is a real Supabase session under RLS.
**Why:** checking UI locally needed a real Clerk account.
**Rejected:** a fake signed-in user in the page guard (skips RLS); a dev login route (a route that exists can ship).

### 2026-12-08 — Landing page: trial continues until payments open; Agency minimum 3 profiles (D-037)
**Decision:** after day 14 the free trial continues until payments open, and the owner is told before any charge; Agency stays ₹1,499 per profile with a minimum of 3 profiles (from ₹4,497/month). The footer staff link goes to `/sign-in` (`/login` only redirects there under Clerk). Trust lines say how dates are checked and that the real photo sits over an AI scene with the face never edited; election mode gets its own section after "How it works"; the hero sample is marked "उदाहरण · Sample".
**Why:** the review found the trial end undefined and Agency reading as a cheaper Pro; the owner chose both answers. No trial expiry exists in code, so "continues" is the true promise today.
**Rejected:** "account pauses on day 15" (not built); Agency minimum 5; a before/after image (no non-real-person photo in the repo, and generating a person is not allowed).
