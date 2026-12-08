# 12 — Decision log

Append new entries at the bottom. Format: id, date, context, decision, consequences.

**D-001 · 2026-11-17 · Web app first, WhatsApp as an adapter.**
Meta approvals (business verification, templates, app review) take time. The core is channel-agnostic;
the PWA ships first, WhatsApp runs on the test number now and production later. Approval from any channel
goes through one service (CH4).

**D-002 · 2026-11-17 · Templates over generated images.**
Poster art comes from a curated template library. Image generation is used only offline by an admin to
create backgrounds, which a human approves. Reasons: quality and consistency, cost, and Election
Commission labelling rules for AI-generated content during elections.

**D-003 · 2026-11-17 · Gemini for all AI tasks.**
One provider for text, vision and transcription keeps keys, billing and SDK simple. Model IDs are env
config so they can change without code changes.

**D-004 · 2026-11-17 · Postgres job table instead of an agent framework or external queue.**
Workloads are small and bounded. A unique-key job table with `SKIP LOCKED`, run by Vercel Cron, gives
idempotency and retries with no extra infrastructure. Revisit if job volume or latency needs grow (for
example, local pulse in Phase 3).

**D-005 · 2026-11-17 · Owner sign-in by device link, not SMS OTP.**
Owners may not have email, and SMS OTP adds cost and a provider. Owners get a one-time link over WhatsApp
(or shown by an editor), exchanged server-side for a Supabase session with a synthetic, never-emailed
address. Staff use email OTP.

**D-006 · 2026-11-17 · Caption is not on the poster.**
Only the headline is rendered. Caption-only edits never re-render and never call image models (FR6).

**D-007 · 2026-11-17 · "Shared" status on WhatsApp.**
WhatsApp gives no signal when a user forwards a message. After approval the bot sends a forwardable final
poster and records `wa_forward_copy`. The post becomes `shared` only on a user report ("भेज दिया") or a PWA
share/mark-as-shared.

**D-008 · 2026-11-17 · Humans verify the calendar.**
No AI-invented occasions or dates. Conflicts hold generation. Lunar festival dates come from a sourced
CSV or Panchang provider, never from model memory or the coding agent's memory.

**D-009 · 2026-11-17 · Sharp/Pango for Devanagari text.**
SVG text and Satori don't shape Devanagari reliably. Sharp's text input (Pango + HarfBuzz) with bundled
OFL fonts does.

**D-010 · 2026-11-17 · No identification of people by AI.**
Photo tagging describes attire, setting, mood and quality only. The model is never asked who is in a
photo; photos are trusted because an editor or the owner approved them for that profile.

**D-011 · 2026-11-17 · TypeScript pinned to 6.x, not 7.**
`typescript-eslint` (pulled in by `eslint-config-next`) refuses to load on TypeScript 7.0, so `pnpm lint`
fails. Pin `typescript@^6` until typescript-eslint supports 7.

**D-012 · 2026-11-17 · Supabase CLI as a dev dependency; pnpm build scripts allowlisted.**
`supabase` is installed through pnpm (pinned via the lockfile) so `pnpm db:*` works without a global
install. pnpm 12 blocks dependency build scripts by default; `pnpm-workspace.yaml` `allowBuilds`
approves only esbuild, protobufjs, sharp and supabase.

**D-013 · 2026-11-17 · Develop against the hosted Supabase project; Docker optional.**
Context: Docker is not installed. Decision: use the hosted project (`wikohlgogtekxnhzjtvv`) for development;
apply migrations with `supabase link` + `supabase db push`, generate types with
`supabase gen types typescript --project-id`. The new-style publishable key replaces the legacy anon key
(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`). Consequences: no local reset, so destructive resets and RLS
tests that need a throwaway DB (M1) should use a separate staging project or local Docker later; the hosted
project must not hold real citizen or pilot data until that is decided. `db:start`/`db:reset` remain for
anyone with Docker.

**D-014 · 2026-11-17 · Migration file names, seed as a script, extra DB guards.**
Supabase CLI requires `<timestamp>_name.sql`, so docs' `0001_core`…`0007_storage` are
`20261117000001_core.sql`…`20261117000007_storage.sql` (same order and content). Demo seed is
`scripts/seed.ts` (`pnpm db:seed`, idempotent, service role) instead of `seed.sql`, because users must be
created through the Auth admin API on the hosted project. Beyond docs/03 the RLS migration adds triggers that
apply to every role including the service role, to make hard rules structural: a post cannot be
`approved/shared/published` without an approval on its current revision; an approval can only target the
post's current revision; revision content (headline, caption, template, photo) is immutable; post identity
and profile org are immutable. Also: org-level `approver` maps to profile role `approver`; `support` maps to
no profile access; `my_profiles()` powers `/api/me`; anon has no privileges on any table or function.

**D-015 · 2026-11-17 · Device-link preview bots and token handling.**
WhatsApp and other crawlers GET links to build previews, which would burn a one-time token. `/link/[token]`
detects known preview user agents and answers a neutral 200 without consuming. Unknown, used, expired and
malformed tokens all return the same generic 410 page. The session is created by verifying a server-minted
magic-link token (`verifyOtp`), so the browser gets a normal Supabase session. Outside production
`POST /api/device-links` returns the link (WhatsApp send is stubbed until M6); in production it returns only
`{ sent: true }`.

**D-016 · 2026-11-17 · Calendar guard rails beyond docs/09.**
(1) The database refuses a post for an occasion that is not `verified` (draft/approved/shared/published
transitions), and refuses `held` without a reason, so FR2/AC4 hold even if app code regresses (migration 0008).
(2) A conflict (same slug and year, different date) holds **both** rows, not only the new one, and `verify`
refuses while another live (non-retired) row for that slug and year has a different date: the human retires
the wrong one first. A retired date is never resurrected by a re-import. (3) Editing the date **or scope** of a
verified occasion re-holds it (docs/09 says date only; scope changes who gets a greeting). (4) Unshared drafts
(`draft` and `approved`, not `shared`) of an occasion that is held, retired or materially changed are set to
`skipped` with a `compliance_events` note; M4's `prepare_drafts` must revive those posts after re-verification,
because the one-post-per-occasion index forbids creating a second. (5) Empty scope arrays are rejected (null
means everywhere; `[]` would silently match nothing). (6) The calendar is global, not per org: any org's
`org_admin` or `support` user can verify; editors may only create local/condolence/congratulation drafts.
Revisit when a second consultancy joins.

**D-017 · 2026-11-17 · Rendering implementation details that differ from docs/07.**
(1) Fonts: Mukta 500/600/700/800, Noto Sans Devanagari 400/500/700 and Noto Sans 400/600/700 (SIL OFL, with
their licence texts) are committed in `assets/fonts`, taken from the `@expo-google-fonts/*` npm packages
(static TTFs; the Google Fonts repo ships the Noto fonts as variable fonts, which are less predictable in
Pango). (2) Fontconfig is restricted to the bundled fonts (`ensureFontconfig`): otherwise the first text render
scans every system font (20+ s on macOS) and output depends on the host machine. (3) Sharp rejects `dpi`
combined with `height`, so text is rendered at a fixed width and the image height is measured. That height is
the ink extent, not the line box, so line counts use the line advance (two-line minus one-line render).
(4) Backgrounds are code-drawn SVGs (`pnpm templates:generate`), not PNG; no AI imagery, emblems or flags.
(5) Layers are drawn in the order the template lists them (so full-bleed photos and translucent `rect` bands
work); the label is always last. (6) The election "AI-Generated" label is a full-width band at the top whose
area is at least 10% of the poster (110 px square, 194 px story). Every template keeps that top band free of
content, so the label never hides anything, and a flagged poster gets the label even if its template has no
label layer. (7) `poster_paths` also holds `square_jpg` and `story_jpg`. (8) Migration 0009 defers the
revision/photo/post foreign keys: deleting a profile or org whose revisions use its photos failed before.

**D-018 · 2026-11-17 · Drafting and jobs: choices beyond docs/06 and docs/10.**
(1) The AI ranking call is skipped when only one candidate is new (nothing to rank), so reruns cost nothing.
Consequence: the model's `include=false` applies to that run only; on a rerun a previously excluded occasion
is the only candidate and falls back to its category weight. Scope is already enforced by the matcher, so the
model's exclusions are advisory. (2) `congratulation` has fallback weight 0.9, between condolence and
national (docs/06 lists none). (3) The brief cap of 5 applies per occasion date (`local_date`), counting
non-skipped posts, so a busy day cannot starve the next one. (4) A post's `local_date` is the occasion's
`observed_on`; `prepare_drafts` looks 2 days ahead. (5) Caption wording lives in
`assets/templates/captions/*.json` (generated by `scripts/gen-captions.py`, 👤 needs human review). (6)
Template choice: slug match > category match > tone match > stable hash; recap-only templates (`kinds`) are never
chosen for occasions. (7) `claim_jobs` takes an optional key prefix so parallel integration tests never run each
other's jobs. (8) `approveRevision` needs a rendered poster and a non-skipped post, and treats approving an
already-approved revision as a no-op (the first channel is kept). (9) Migration 0012 makes `ai_usage` and
`wa_messages` survive profile deletion (profile_id set null).

**D-019 · 2026-11-17 · Owner app (M5): choices beyond docs/08.**
(1) `wa_forward_copy` does not mark a post shared (D-007 wins over the older line in docs/03); only a successful
`share_sheet` or the user's own `user_marked_shared` does, and only on the approved current revision. (2) Generic
`Idempotency-Key` handling from docs/04 is not built: approve is naturally idempotent, edits are protected by the
stale-revision check, and exports use a client event id (AC3). (3) The change sheet shows Speak and Type as
"coming soon" until M8 (voice and typed requests). (4) `src/proxy.ts` refreshes Supabase sessions for `/app`,
`/console` and `/admin`: with refresh-token rotation, server components cannot persist a refreshed session and
the owner would be signed out after the access token expires. (5) The poster is prefetched as soon as it is ready,
not only after approval, so Share is instant; Share stays disabled until the file is in memory. If the fetch fails
the button falls back to download + copy. (6) The service worker never caches `/api/*` or cross-origin (Supabase)
responses; it caches `/_next/static/*`, icons and `/offline`. (7) List thumbnails are 360 px JPEGs stored as
`poster_paths.square_thumb` (about 30 KB); older revisions fall back to `square_jpg`. (8) Brief push is scheduled
by `tick` at each profile's `brief_time` (IST), once per day, only when that day has non-skipped posts. (9)
Compliance flags are shown to the owner as a "suggestions" badge; owners still cannot read `compliance_events`
directly (the server reads the flags after the access check).

**D-020 · 2026-11-17 · WhatsApp channel (M6): choices beyond docs/05.**
(1) Inbound messages are persisted by the webhook (`wa_messages`, unique `wamid`) and processed by a `wa_inbound`
job keyed `wa_in:{wamid}`; the job payload carries only the wamid, so no phone numbers or message text sit in the
jobs table. A redelivered webhook is a no-op. (2) Statuses (`delivered`, `read`, `failed`) update `wa_messages`
inline in the webhook. (3) A signed but unusable payload still gets 200 (no retry storm); a bad or missing
signature, or a missing `WA_APP_SECRET`, gets 401. (4) The device link is delivered with a template
(`WA_LOGIN_TEMPLATE`, body variable {{1}} = link) so it works outside the 24 h window; without the template it is sent
free-form only while the window is open, otherwise `POST /api/device-links` reports `window_closed` and the editor
can ask the owner to send "लॉगिन" (which opens the window). The token is still never returned in production.
(5) The "login" command is limited to 3 links per profile per hour. (6) `wa_forward_copy` is recorded when the final
poster is sent, and only "भेज दिया" (within 2 h) or the app marks the post shared (D-007). (7) Voice notes and typed
change requests create `change_requests` rows and an `apply_request` job; until M8 the job marks the request
`rejected` and tells the user to edit the caption in the app. The recap buffer creates a `recaps` row; building it is
M8. (8) Uploaded WhatsApp media ids are cached on the revision (`ai_meta.wa_media`, 25 days). (9) Photos from WhatsApp are
stored `pending` with `source = whatsapp`, de-duplicated by hash, limited to 10 MB, and checked to be real images.
(10) Models: with the provided key, `gemini-3.1-flash-lite` answered a live JSON call in 2 s; the three configured
text models (`gemini-3.8-flash`, 3.7, 3.6, 3.5) timed out or returned 503 "high demand" at test time. Defaults are
unchanged: the AI client falls back to deterministic paths and retries once.

**D-021 · 2026-11-17 · Console (M7): choices beyond docs/08.**
(1) The console is English-only in Phase 1 (consultants); its copy lives in `src/lib/i18n/console.ts`, so the owner
dictionaries `hi.json` / `en.json` stay in parity. (2) A profile is created with the service role after the route has
checked that the caller is an org_admin or editor of that org: RLS cannot return a just-inserted row to its creator,
because `profile_access()` reads the table through a snapshot taken before the insert. (3) `onboarding_step` is the
furthest step reached and only moves forward; the wizard opens at the step after it and earlier steps stay editable
(FR1: resumable). Marking a profile `done` needs names, a region, a brief time and the primary language in the caption
languages. (4) A WhatsApp number can belong to one active profile only (409), because inbound messages are mapped to a
profile by number. (5) Photo upload is direct to private storage with a signed upload URL, then `/complete` validates
the object is an image, hashes it (duplicates collapse to the existing photo), makes a 360 px thumbnail
(`{photoId}/thumb.jpg`) and queues `tag_photo`. WhatsApp photos use the same ingest. Abandoned upload slots (a pending
row with a `pending-` hash and no file) are cleaned up in M9. (6) AI4 tags are stored in `photos.tags` and `quality`;
without AI, over budget or invalid output a resolution-based quality is stored and the photo stays usable. The model is
never asked who is in a photo (D-010). Photo matching gives a small bonus to a clearly visible subject. (7) AI5 stores
its output next to the raw samples in `profiles.style_profile` and never touches the `rewrite` switch; it runs after
samples are pasted and weekly (Mondays IST) through `tick`. (8) Members are invited by email (a confirmed staff user is
created if missing; they sign in by email OTP) with a profile role; only an org_admin can add or remove members and
never the owner. (9) The calendar review page from M2 stays a table with inline sources rather than the wireframe's side
panel.

**D-022 · 2026-11-17 · Voice, recap and election mode (M8): choices beyond docs/06 and docs/08.**
(1) Transcription is plain text (the `gemini-3.5-transcribe` model rejects JSON mode and answers in an
`audioTranscription` part); it falls back to the lite model, and every call is budget-checked and logged as task
`transcribe`. The text tier (AI2, AI3) also falls back to the lite model on transport errors only (503 / timeouts),
never on invalid output. (2) Voice notes are sent to the model as they are (webm, mp4/m4a, ogg all verified live): no
client-side conversion. A WhatsApp voice note is stored as the pseudo path `wa:{mediaId}` and downloaded by the job, so
no audio ever has to pass the storage bucket's mime allowlist. The audio file and `audio_path` are removed right after
transcription (also when it fails); notes over 2.5 MB (about two minutes) are refused. (3) AI2 only proposes. Code
validates each action (approved photo of the same profile, active allowed template, caption within limits), merges the
valid ones into ONE `createRevision(source: "ai")`, and records the request as `applied` before rendering so a retry can
never apply it twice. `clarify` or `skip_post` create no revision; skip asks for a confirmation (WhatsApp buttons "हाँ,
छोड़ें" / "रहने दें", app dialog). A request on a revision that is no longer current is rejected as stale. (4) PWA
requests use the same job path; the route also runs the request's jobs right after the response (`after()`), with the
cron tick as the safety net, and the page polls `GET /api/requests/[id]`. (5) A recap needs 3 to 30 approved photos of
the profile; pending photos make it `waiting_photos` and the tick retries once 3 are approved. The model's ids are
validated against the offered thumbnails, topped up to 3 from quality order, capped at 5, and the cover must be among
the selected ones; without AI the best photos by quality are used. WhatsApp "recap" with fewer than 3 photos is answered
politely and creates nothing. (6) Election mode: a template swap recomputes the AI label from the profile's window, and
in the window an `attack` or `political_claim` flag blocks approval by anyone who is not org staff (editor or admin);
each refusal logs `election_gate`. The label itself is drawn and logged by the renderer (`ai_label` event).

**D-023 · 2026-11-17 · Hardening (M9).** (1) Rate limits are an in-memory fixed window per serverless instance
(`src/lib/rate-limit.ts`): device-link exchange 30/min per IP, repeated bad webhook signatures 20/min per IP, change
requests 20/min per user. They slow floods and guessing; the real protections stay the 256-bit one-time token, the HMAC
signature and RLS. A shared store can replace the map later. (2) Upload slots that never received a file (placeholder
`pending-` hash, older than 24 h) are deleted by the tick once an hour. (3) Error pages (`error`, `global-error`,
`not-found`) are bilingual with one retry or home action and show no technical detail. (4) `pnpm db:demo` writes global
demo occasions dated today, so it is for the demo project only (see docs/runbook.md section 10).


**D-024 · 2026-11-17 · Rich WhatsApp: profile setup, posts on demand, AI scene pictures (supersedes the "AI images only via the admin script" part of D-004's guardrail wording in CLAUDE.md).**
(1) WhatsApp now has a menu ("मेनू", three buttons), profile setup ("प्रोफ़ाइल": name, designation, constituency, language, profile photo; the owner edits directly) and "नई पोस्ट": the next 30 days of VERIFIED calendar occasions for the profile's region (not limited to the brief's category switches) or a typed topic, each with a plain template or an AI scene. (2) The image model is called at runtime, budget-checked and logged as task `image`, but ONLY for abstract background art: its prompt is text-only and forbids people, faces, hands, text, logos and flags. The owner's real photo is never sent to any model: the renderer composites the approved profile photo (circle, white border), name and designation over the scene, so the face is untouched. This keeps the hard rule "never alter a real person's face / never generate an image of a real person". Sending the photo to the model with a "do not alter" instruction was considered and not built: a prompt cannot guarantee an unaltered face. (3) `profiles.profile_photo_id` (migration 0013) is set when a photo arrives in the profile-photo step, but the photo stays `pending` until approved in the app (AC8); posters only use approved photos. (4) Generated scenes are stored in the private `assets` bucket under `generated/{profileId}/`; the path is in `revisions.ai_meta.background_path`, is part of the render hash, is carried to later revisions of the same template, and may only point inside the post's own profile folder. (5) The `scene-custom-01` template (kind `scene`) is never chosen automatically; it is used only by on-demand scene posts. Inside a profile's election window it carries the mandatory AI label (FR12). (6) On-demand posts of a typed topic are `kind = request` posts without an occasion; the same compliance check runs. (7) Jobs `custom_post` run right after the webhook responds; the image model can take 20-40 s, inside the 60 s Hobby limit.

**D-025 · 2026-11-18 · WhatsApp in Hindi and English.** The owner is answered in the language of the profile (`primary_lang`, changed from the WhatsApp profile menu or the console), which is also the language of posters and captions: one switch, not two. `copy` (src/channels/whatsapp/copy.ts) holds both catalogues and resolves the active one per access from an AsyncLocalStorage context (`lang.ts`); `handleInbound` and every job that messages the owner run inside it, and with no context the default stays Hindi (so existing tests and callers are unchanged). Unregistered numbers get both languages. English command words ("menu", "today", "new post", "profile", "help", "sent", "done", "cancel") work next to the Hindi ones for every profile. Occasion names, the owner's name, designation and area follow the language too; the AI request summary is written in the caption's language. The owner PWA already had both dictionaries; the console stays English.

**D-025 (amended, same day) · Chat language and post language are separate.** Posters and captions follow the profile's post language (`profiles.primary_lang`, "पोस्ट की भाषा" / "Post language" in the WhatsApp profile menu and in the console). WhatsApp replies follow the language the owner writes in: Devanagari means Hindi, Latin letters mean English; a bare digit keeps the previous chat language, and a button follows its own title. The chat language is remembered in `wa_contacts.state_context.ui_lang` (no schema change) so jobs that message the owner later (briefs, request results, recaps, on-demand posts) use it, falling back to the post language for a brand-new chat. Hindi and English commands both work for every profile; typing "menu", "profile" or "new post" inside a number menu leaves that menu.

**D-026 · 2026-11-20 · Provider-neutral AI: Gemini, OpenAI or Claude by env (deviates from the fixed-stack line "Google Gemini via @google/genai" in CLAUDE.md).**
`LLM_PROVIDER` (gemini | openai | anthropic, default gemini) picks the transport for every text task; `LLM_TRANSCRIBE_PROVIDER` and `LLM_IMAGE_PROVIDER` pick voice and scene-picture providers (default: `LLM_PROVIDER`); `LLM_MODEL_TEXT/_TEXT_LITE/_TRANSCRIBE/_IMAGE` override the provider defaults (Gemini: the existing `GEMINI_MODEL_*`; OpenAI: gpt-5 / gpt-5-mini / gpt-4o-transcribe / gpt-image-1, to be checked against the account; Claude: claude-opus-5-5 / claude-haiku-5-5). Each provider uses its official SDK (`@google/genai`, `openai`, `@anthropic-ai/sdk`) behind the one `AiTransport` interface in `src/ai/client.ts`, so budgets, Zod validation with one retry, usage logging and fallbacks are unchanged and apply to every provider. Schema enforcement: Gemini keeps native JSON-schema output; OpenAI uses JSON mode and Claude a schema written into the system prompt, both still validated by Zod (the reply-is-invalid retry covers drift). Capabilities are explicit: Claude has no audio input and no image generation, so `transcribe` / `generateImage` are absent and the existing fallbacks run (type instead of speak; plain template instead of a scene) unless another provider is named for them. Claude Opus 5.5 / Sonnet 5.5 calls send the server-side refusal fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) and a remaining refusal is treated as a failed call. Budget estimates use per-provider placeholder rates (`PROVIDER_RATES` in `src/ai/pricing.ts`). The hard rules do not change with the provider: images are text-only background prompts and the real photo is composited (D-024).


**D-027 · 2026-11-20 · `focus: face-top` crops with Sharp `attention`, not `north` (deviates from docs/07).**
Context: `north` anchors the top of the photo, so selfies and portraits with headroom (ceiling, sky) showed the forehead at the bottom of the circle. Decision: `face-top` now uses `attention` (saliency, favours skin and faces). Consequence: no face detector yet; a photo whose face is cut off in the source still cannot be fixed. If it still misses, add a face box from a vision model at photo approval and crop around it.

**D-027 · 2026-11-20 · Web-app-first, Clerk sign-in bridged to Supabase sessions.**
WhatsApp is hidden from the product (Meta policy risk for political users); its code stays and is off unless the WhatsApp env vars are set. People sign in with Clerk (development instance for now). On first sign-in `/auth/bridge` links the Clerk user to one Supabase auth user (`clerk_identities`, migration 0014): by verified email for people the office already added (staff, or an owner given an email in the console's "Owner access" step), otherwise a new user. The bridge then opens a normal Supabase session with a one-time magic-link token, exactly as device links did, so every user-id column, RLS policy and audit row is unchanged. `js_clerk` remembers which Clerk user the Supabase session belongs to; each signed-in page calls `ensureBridged` (Clerk sign-in, then the bridge), and a page load signed out of Clerk drops the Supabase cookies, so signing out is global. API calls keep their Supabase session (pages without Clerk's browser code can hold an expired Clerk token until the next page load). A person with no profile lands on `/app/welcome` and creates their own office (an org they administer) and profile: self-serve signup without a consultant. Clerk's browser code loads only where Clerk UI appears (landing, sign-in/up, console, the owner's account menu), keeping the owner app under its 170 KB JS budget. The browser test suites run with Clerk off (empty `CLERK_SECRET_KEY`) and sign in with Supabase sessions as before. Before production: claim a custom domain and create the Clerk production instance.

**D-028 · 2026-11-20 · Owner app adopts the Stitch design system (navy primary, amber accent, Hind + Rozha One); no data-model or API change.**
Context: the owner supplied a Stitch project ("Indian Public Representative Poster AI", 14 screens in Hindi plus an English copy) as the UX source. Decision: the low-fidelity saffron wireframe tokens are replaced app-wide by the Stitch tokens: `--accent` is now navy `#0F172A` (every `bg-[var(--accent)]` primary button follows), amber `#B45309` is reserved for festive/focal badges, 12–20 px radii, 52 px primary targets, Hind for UI text and Rozha One for poster-style headings (loaded from Google Fonts via `<link>`). New shared pieces: `ScreenHeader`, `ListenPill` ("सुनें", speechSynthesis, hidden when no voice), `Note` in `src/components/ui/screen.tsx`; status chips now carry an icon as well as text. Screens gained what the design adds: Today (big "नया पोस्ट बनाएं" card, verified occasions always shown), review checklist and "this does not publish" note, approved/download steps with "मैंने शेयर कर दिया" (records the existing `user_marked_shared` export, D-007: user-reported, never "published"), caption edit "poster picture does not change" note, change-request credit note, new-post honest 3-step progress with recoverable failure, history filters including "समीक्षा बाकी" (draft) and an empty state, saved-post versions and activity log (display-only reads of `revisions`, `approvals`, `export_events` under RLS), profile "changes apply to future posts" note, welcome hero and privacy note.
Consequences: no migration, no route or Zod change. Not built from the design: screens 13 and 14 (admin demo generation and desktop side-by-side comparison) because the console already has its own wizard and calendar and the comparison needs a "compare two variants" product feature that does not exist; sign-in/up pages are Clerk's own UI and were not restyled here (auth bridge files untouched). Google Fonts are an external request; self-host later if the privacy or offline budget requires.

**D-029 · 2026-11-20 · Speed: functions next to the database.** The Supabase project is in ap-northeast-1 (Tokyo; found from the database's outbound IP), while Vercel ran functions in iad1 (US East), so every server render paid several trans-Pacific round trips. `vercel.json` pins functions to hnd1 (Tokyo); the signed-in user and the owner context are fetched once per request (React `cache`); history, photos, profile and new-post screens get loading skeletons so taps respond at once (not above pages that 404). The target stays a Mumbai Supabase project (docs/02) with functions in bom1: moving the database is a 👤 decision (new project, data migration).

**D-030 · 2026-12-07 · Subject cutout pipeline: the leader is matted out of the photo and placed by the head (supersedes D-027's `attention` crop for portrait templates).**
Context: owner feedback with screenshots: posters pasted the whole selfie rectangle (ceiling, wall, sockets) into a white frame, and the `attention` crop cut the chin in the story format. The owner asked for the AI "transform the image" look. Decision: a photo-prep stage, not a generative edit. (1) MODNet portrait matting (Apache-2.0, `assets/models/modnet`, 26 MB, downloaded with the owner's approval) runs on onnxruntime-web's WASM backend inside the function: no network, no native binary, the photo never leaves our server for this step; ~0.5 s per photo. (2) The matte is refined against the photo with a guided filter, reduced to the largest subject, and the soft edge band is colour-decontaminated (room colour removed from hair edges; pixels with alpha ≥ 97%, i.e. the face and body interior, are unchanged). (3) Geometry from the matte's edge profile: the head is the top blob, the neck the narrowest row under it, the shoulders where the silhouette widens by 35%; flags for a head the photo already cut, an open bottom and open sides. (4) Cutouts are cached per photo in the private `assets` bucket (`cutouts/{profile}/{photo}/cutout-v1.{png,json}`: the photos bucket only accepts images), built by a `prepare_photo` job after upload and lazily at render; a failure only logs and falls back. (5) Photo layers gain `mode: "cutout"`: the head is placed by share of the layer height, headroom and anchor, never cropped; a bust grows (≤ 35%) or the head drops (≤ 15%) so the body runs under the name band; the layer box is a soft window (fades where it or the photo frame cuts the shoulders). Blending is lighting only: a radial backlight glow behind the head, a contact shadow, a light wrap on the outermost edge band, optional sticker outline, and a uniform brightness gain for dark selfies (docs/07 allows brightness normalisation). (6) Portrait templates (festival warm/light, national, congratulation, commemoration, scene) move to cutout mode (version bumps; `frameBox` keeps the old frame as the fallback); condolence, local-event and recap stay framed, and every framed photo of one person is now cropped around the detected head. (7) The scene prompt (scene-v2) asks for a backdrop the cutout is composited into: a glow behind the lower centre, open space there, decoration at the edges, calm bands for text. Consequences: the face is never sent to an image-generation model and never repainted, so the hard rule and D-024 hold. Group photos, back views and photos whose head is cut off fall back to the framed photo. The render hash is unchanged (FR6: caption-only edits still reuse files); existing posters keep their files until re-rendered, and `pnpm templates:sync` must run so the database templates carry the new layouts. Functions that can render trace the model and one ORT WASM build (tick function ≈ 69 MB total). Rejected: sending the photo to the image model with a "keep the face" prompt (cannot guarantee an unaltered face, D-024); `@imgly/background-removal-node` (260 MB, AGPL/commercial licence); Gemini segmentation masks (coarse edges, a paid call per photo).

**D-031 · 2026-12-07 · Poster typography: greeting stack, display face, real fonts on every OS.**
Context: owner review of the Christmas poster: text touching the frame, a small message, no greeting; scored 4/10 against a rubric (hierarchy, margins, balance, thumbnail readability, leader integration, name block). Decision: (1) New `stack` layer: an ordered, flowing column of text items (occasion, `static` reviewed copy, headline) and dividers, aligned in its box; the whole stack scales down together (k from 1 to 0.4, minimum sizes scaling with it; square titles may take 3 lines) rather than truncating any item, and a greeting marked `requiresOccasion` is dropped on topic posts. (2) Greeting hierarchy on festival, national, congratulation, commemoration, condolence and scene templates: occasion in Rozha One (Devanagari display face, SIL OFL, bundled with its licence, owner-approved), a reviewed tone-specific greeting ("की हार्दिक शुभकामनाएं" / "Warm wishes to all", "शत-शत नमन", "विनम्र श्रद्धांजलि", "हार्दिक बधाई"), an accent divider, then the message in Mukta Bold; text column at ≥ 90 px from the edge; name bands gain an accent stripe and an inset aligned with the text; story titles 210 px. (3) Text: `wrap: "word"` (a word is never split; it shrinks instead), per-family `lineHeight` (Pango `spacing` is extra space over the family's measured natural advance), and `balance` (wrap at the narrowest width that keeps the line count: no orphan word). (4) `ensureFontconfig` sets `PANGOCAIRO_BACKEND=fc`: on macOS Pango matched fonts through CoreText and ignored fontconfig, so every family (Mukta included) silently rendered as one system fallback face locally while Linux (production) was right; the Devanagari golden hashes had been captured from that fallback and were re-captured from real Mukta. (5) Caption prompt v2 tells the model the headline sits under the occasion and greeting: a 3–7 word line about the day, never repeating them. Consequences: template versions bumped (festival/national/congratulation/commemoration 3, condolence 2, scene 3); render hash unchanged (FR6). Self-assessed 8/10 on the same rubric; the remaining gap is generic background art (occasion-specific art comes from AI scenes).

**D-032 · 2026-12-08 · Tithi calendar: computed panchang as a calendar source; `vrat` category; devotional templates.**
Context: the owner wants the calendar to follow the Hindu tithi calendar, with posters for Purnima, Ekadashi (each with
its own name and significance) and other tithi observances, appropriate to their region and religious meaning. D-008
forbids lunar dates from memory or AI and keeps humans as the verifiers. Decision: (1) A `panchang` calendar source
computes tithis astronomically (astronomy-engine, MIT: Moon–Sun elongation in 12° steps; sunrise at a reference city per
state; amanta months from the Sun's sidereal sign at each new moon with the Lahiri ayanamsa, adhik masa when no sankranti
falls in a lunar month). Dates come from computation, not memory or a model, so this is a source in D-008's sense,
not a deviation from it: its rows still enter as `draft` through the existing importer, carry the computed source and
rule, and need a human to verify them against a published panchang (≥ 1 source URL) before any draft is made. A CSV or
provider row that disagrees puts the row on hold (AC4). (2) Day rules are explicit per observance: `udaya` (tithi at
sunrise; Smarta convention) by default, `nishita` (tithi at local midnight) for Sharad Purnima. A tithi that spans two
sunrises (vriddhi) or touches none (kshaya) is entered `held` with the reason, because traditions differ there
(Smarta vs Vaishnava Ekadashi). (3) Observances: all 24 Ekadashis (+ Padmini and Parama in an adhik masa) by name
from the lunar month and paksha (names follow the purnimanta month, as in the Hindi belt); every Purnima, with the
well-known ones named (Buddha, Guru, Sharad, Kartik); and the notable Amavasyas (Mauni, Hariyali, Sarva Pitru,
Somvati, Shani). Festivals with their own timing rules (Diwali, Holi, Janmashtami, Raksha Bandhan, Navratri…) are a
later phase. Scope is the states the reference cities were computed for (explicit state codes, never null), split by
state when sunrise gives different days; Hariyali Amavasya is limited to north-Indian states. (4) New occasion
category `vrat` (व्रत-पर्व) so owners can turn these on or off; profiles that already take `festival` get it added,
and new profiles get it by default. (5) Templates: devotional designs per observance type (Ekadashi saffron with
lotus and tulsi, Purnima night sky with the full moon, Amavasya diyas on indigo, Sarva Pitru solemn), chosen by slug
patterns (`*-ekadashi`), which `occasionSlugs` now supports with a leading `*`. Art is code-drawn motifs only: no
deities, no people. Reviewed captions per named observance carry its traditional significance ("it is believed…");
the same text is put in `caption_facts` for AI captions. Consequences: about 40 extra occasions a year to verify; the
console verifies them one by one as today. Significance copy needs a human review before going live (progress.md).

**D-033 · 2026-12-08 · The installed app updates itself after a deploy.**
Context: the owner found that the home-screen app kept showing an old version after a deploy, and re-adding it was the
only fix. The service worker was not the cause (navigation is network-first and only hashed `/_next/static` files are
cached): phones keep an installed app in memory, so reopening it resumes the page and code loaded earlier. Decision:
(1) every build carries an id (`VERCEL_DEPLOYMENT_ID`, else the commit sha, else "dev"), inlined as
`NEXT_PUBLIC_BUILD_ID` and read through `src/lib/build.ts` (a build-time constant, so not in `src/lib/config.ts`).
(2) `GET /api/version` returns the id of the deployment serving the domain (`no-store`). (3) The owner layout checks it
on load and each time the app comes back to the screen (at most once a minute) and calls `registration.update()`. A
newer id after ≥ 10 minutes away (or a back-forward-cache restore) reloads the page by itself; after a shorter switch a
banner "नया संस्करण उपलब्ध है · अपडेट करें" appears instead, so a caption being typed is not lost. (4) `sw.js` is
registered with `updateViaCache: "none"` and served `no-cache`. Consequences: one tiny request per resume; "dev"
builds never trigger it; no change to approvals, data or the service worker's caching.

**D-034 · 2026-12-08 · Welcome form asks in English only; the Hindi poster text is filled in.**
Context: the welcome screen required name, designation and area in both Hindi and English. Owners rarely type in
Devanagari: they type English or Hinglish, so the Hindi fields were a blocker or got Roman text. Decision: (1) The
welcome form asks once, in English (name required, designation and area optional), with a note that the Hindi is
written for them and can be corrected in the Profile tab; `POST /api/me/profile` accepts the `_hi` fields as optional.
(2) After the profile is created (so the call is budget-checked against it), `fillHindi` writes `name_hi`,
`designation_hi`, `constituency_hi`: text already in Devanagari is kept; common titles (MP, MLA, Councillor,
Sarpanch…) come from a fixed list; an area that matches the chosen region takes the region's reviewed Hindi name; the
rest goes to a new lite-tier AI task `hindi` (transliterate names and places, never translate a name; output must
contain Devanagari or it is retried then rejected). (3) If AI is off, over budget or fails, the English is kept and
sign-up is never blocked. Consequences: one small lite-model call per sign-up at most; a transliteration can be wrong,
so the Profile tab keeps both Hindi and English fields editable. No image model involved; no change to approvals.

**D-035 · 2026-12-08 · Owner app palette "Indigo & Marigold"; Today screen leads with the drafts waiting for approval.**
Context: D-028's primary was near-black slate (`#0F172A`) and amber appeared on one badge, so the app read cold next to
festive posters; the Today screen put "new post" first though the daily job is approving the morning's drafts. The
owner reviewed three palettes (indigo & marigold, warm navy, peacock & turmeric) and chose indigo & marigold.
Decision: (1) Tokens: primary `--accent` indigo `#2B3A8C` (white text 10:1), `--accent-soft` `#E3E7F6`, marigold
`--amber` `#E8890C` as a fill only (never text on white), soft marigold `#FDF0DC` with ink `#8A4B00` for "waiting"
states and the listen pill, warm ground `--ground` `#FAF8F4` behind white cards; theme colour follows. One meaning
per colour: indigo = do this, marigold = waiting on you / festive, green = done, grey = skipped. App chrome stays
party-neutral (no saffron, flag green, red or bright blue); posters keep their own palette. Cards drop the 2 px slate
outline for a light shadow on the ground. (2) Today screen order: header with greeting, date and area; a progress card
("3 में से 1 पूरी", or "आज का काम पूरा" when none wait); drafts waiting (first one with a large poster preview and a
"देखें और मंज़ूर करें" button that opens the post view, the rest compact); done posts with "शेयर करें" (approved)
or "फिर शेयर" (shared); a quick-actions row (new post, event recap, add photo); upcoming verified occasions as compact
date rows. (3) The bottom nav marks the active tab with a pill behind the icon as well as colour and weight.
Consequences: no data-model, API or approval-flow change: approval still happens only on the post screen against the
exact revision; the home buttons only navigate. Test ids `new-post`, `post-card`, `brief-banner`, `brief-empty` stay.
Addendum (same day, all owner screens): owner screens use Tailwind's warm `stone` greys instead of `slate`/`neutral`
(the console keeps its own look); bordered boxes become white shadow cards; info notes are indigo, warnings marigold;
sub-screen headers sit on the ground colour; the post screen's change/skip buttons use line icons, not emoji (emoji
render differently across Android phones). The recap screen gets a back header and, like new post, hides the bottom
nav: the nav covered its sticky "create" button.

**D-036 · 2026-12-08 · Local-only switch to skip Clerk (`DEV_SKIP_CLERK=1`) and `pnpm dev:link`.**
Context: since D-027 every owner screen needs a Clerk sign-in, so checking UI on `pnpm dev` meant signing in with a real
account; device links (CH5) ended at the Clerk page. Decision: `DEV_SKIP_CLERK=1` makes `clerkEnabled()` false only
when `NODE_ENV` is "development" and `VERCEL_ENV` is unset, so the app runs on Supabase sessions alone, as it does in
tests. `pnpm dev:link [english name]` prints a one-time, 30-minute device link for a profile (default: the fictional
demo profile) and refuses unless `NEXT_PUBLIC_APP_URL` is localhost. Consequences: no route skips authentication: the
link creates a real Supabase session for that profile and RLS and route checks still apply. Production builds, Vercel
deployments and vitest ignore the flag (unit-tested). Rejected: a fake signed-in user in the page guard (would bypass
RLS, the thing we most want exercised); a hidden dev login route (a route that exists can ship).

**D-037 · 2026-12-08 · Landing page: trial after day 14, Agency minimum, trust lines, election mode higher.**
Context: a review of the landing page found the trial's end undefined ("Payments open soon"), the Agency tier reading
as a cheaper Pro (₹1,499 per profile vs ₹2,999 while adding the console and compliance log), a footer "Consultancy
staff sign-in" pointing at `/login`, and trust claims without a line on how they are kept. Nothing in code or docs
decided the trial or the Agency shape; the owner decided both. Decision: (1) Trial: no trial expiry exists, so the page
says that after day 14 the trial simply continues until payments open, and that the owner is told before anything is
charged (owner's choice over "account pauses", which is not built). When billing is built, the pause/charge behaviour
needs its own decision and the copy must change with it. (2) Agency keeps ₹1,499 per profile per month with a minimum
of 3 profiles (from ₹4,497 a month), shown on the card (owner's choice; prices unchanged). (3) `/login` is not a
separate staff console sign-in in production: with Clerk on it redirects to `/sign-in` (D-027), and the bridge sends
staff to the console. The footer link now goes to `/sign-in` and says office staff use the same sign-in. `/login`
stays for the Clerk-off test and local setups. (4) Trust lines, true to the code: dates are checked by a person against
a published source before any post, tithis computed astronomically then checked against a published panchang (D-008,
D-032); the real photo is placed over an AI-made background scene and the face is never generated or edited (D-024,
D-030). No "official gazette" claim. (5) Election mode moves from a one-line trust item to its own section right after
"How it works": AI-Generated label on posters with an AI scene in the election period, per-post compliance log, and
staff approval for posts flagged as attack or political claim (FR12, D-022). (6) The hero sample poster is marked
"उदाहरण · Sample". No before/after (raw photo → poster) was added: the repo has no suitable non-real-person photo (the
sample renders use code-drawn synthetic portraits), and generating a person image is not allowed.
Consequences: copy only, no data-model, API or approval change. The page promises a trial that does not end before
payments open; that promise must be honoured or the page changed before billing ships.
