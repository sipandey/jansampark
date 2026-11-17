# 01 — Product

## One-liner

Jansampark prepares a representative's daily social posts for the moments that matter in their area,
in their voice and with their own photos, and lets them approve and share in one tap.

## Who uses it

| Role | Who | What they do | Where |
|------|-----|--------------|-------|
| `org_admin` | Consultant / agency owner (the buyer) | Creates profiles, invites staff, sees all profiles in the org | Console (web) |
| `editor` | Aide or consultant staff | Onboards profiles, manages photos, edits drafts, can approve if delegated | Console (web) |
| `approver` | Delegated approver | Approves drafts on the owner's behalf | Console or owner app |
| `owner` | The representative | Receives the brief, approves, asks for changes by voice/text, shares | Owner app (PWA) and WhatsApp |
| `support` | Jansampark operations | Reviews held calendar entries, diagnoses failed jobs; cannot see photos or drafts | Admin pages |

Phase 1 capacity target: 1–3 orgs, up to 50 profiles total.

## Phase 1 scope

**In:** installable PWA (owner app), consultant console, Hindi + English UI and captions, verified
local calendar for pilot districts, morning brief, template-based posters (square + story),
caption edits, typed and voice-note change requests, event photo recap, photo library with AI tags,
learned writing style, share sheet + download/copy, History, push notifications, WhatsApp channel on
the Cloud API (test number now, production later), compliance log + election mode.

**Not in Phase 1 (design for, don't build):** Meta publishing to Pages/Instagram, insights, local
pulse (news-driven posts), party-worker kits, regional languages beyond Hindi/English, native apps,
billing. Keep the data model ready for publishing (`publications` table is defined but unused).

**Never:** campaign advocacy or voter targeting, citizen/voter profiling, altering faces or voices,
auto-posting without approval.

## Core journeys

### J1 — Morning brief (owner, PWA)
1. 06:30 IST (per-profile `brief_time`) push notification: "आज के लिए 3 पोस्ट तैयार हैं".
2. Tap opens `/app` (no sign-in; long-lived device session) showing today's brief cards.
3. Tap a card → post view: poster, caption, read-aloud button.
4. **Approve** → **Share** opens the native share sheet with the image file + caption → WhatsApp.
5. Post moves to History with status `shared` (or `approved` if share was cancelled).

Target: notification → shared in under 15 s on a mid-range Android phone (AC5).

### J2 — Morning brief (owner, WhatsApp)
1. Brief notice arrives on WhatsApp (approved template with an "आज की पोस्ट देखें" button), or the
   owner sends "brief" / "आज" at any time.
2. Bot sends each draft as an image-header interactive message with buttons **✅ मंज़ूर**, **✏️ बदलें**, **⏭️ छोड़ें**.
3. ✅ → bot sends the final poster as an image with caption, ready to forward. Approval recorded.
4. ✏️ → bot asks for a voice note or text describing the change → new revision → sent back with buttons.

### J3 — Change request (either channel)
Owner says or types "थोड़ा छोटा करो और कल के कैंप का ज़िक्र करो". The system interprets it into allowed
actions (caption rewrite, photo swap, template swap, skip), creates a new revision, and shows it for
approval. Never shares without approval.

### J4 — Event recap
Owner or aide uploads 5–30 photos from an event (app upload or WhatsApp photos with "recap"). The
system picks the best 3–5, crops for formats, drafts a carousel caption and a short press note. Photos
from WhatsApp land in the library as `pending` until approved by an editor (or by the owner in-app).

### J5 — Consultant day
Console home lists all profiles with today's pending items. The editor reviews held calendar items,
fixes drafts, approves on behalf where delegated, uploads photos, and checks History.

### J6 — Onboarding (assisted)
Editor creates a profile: names (Hindi + English), designation, constituency, district(s), languages,
brief time, owner's WhatsApp number, 10–40 photos, 5–20 past posts (pasted text) for style. Then sends
the owner a device link on WhatsApp → owner opens it → PWA installs and session is created.

## Requirements

Ids are used across docs, tests and commits.

### Channels
- **CH1 Installable PWA** — manifest, service worker, offline shell, install prompt guidance (Android + iOS "Add to Home Screen").
- **CH2 Push** — morning brief and new-revision notifications via Web Push; SMS fallback is out of Phase 1 (log when push unavailable).
- **CH3 Share** — Web Share API Level 2 with files; fallback to download + copy caption with feedback.
- **CH4 Channel-agnostic approval** — approval is one `approvals` row on a revision, whatever the channel (`pwa`, `whatsapp`, `console`).
- **CH5 Sessions** — owner device sessions are long-lived and device-bound; staff use email OTP. Links never reveal content to unauthenticated or unauthorised users.

### Functional
- **FR1 Onboarding** — as J6; resumable wizard; consultant can complete on behalf.
- **FR2 Verified calendar** — only `verified` occasions produce drafts; conflicts → `held`.
- **FR3 Morning brief** — rank and assemble today's drafts per profile; deliver by push and WhatsApp.
- **FR4 Drafts** — template-based posters in `square` (1080×1080) and `story` (1080×1920); one draft per (profile, occasion, kind); no duplicates on reruns.
- **FR5 Review/approve** — poster + caption, zoom, read-aloud (browser `speechSynthesis`, `hi-IN`/`en-IN`).
- **FR6 Edits and requests** — direct caption edit or typed/voice request → new revision. Caption-only changes reuse poster files and make zero image calls.
- **FR7 Share/export** — share sheet / download / copy from post view and History; serve stored files; retry on failure.
- **FR8 History/status** — statuses `draft`, `approved`, `shared`, `skipped`, (`published` reserved). Every revision, approval and export event recorded.
- **FR9 Photo library** — upload, AI tags, quality score, approve/retire; drafts pick best-fit approved photo.
- **FR10 Event recap** — as J4.
- **FR11 Console** — profiles list, pending approvals, held calendar items, bulk review, history.
- **FR12 Compliance** — per-post log of template, AI elements, models, approver; election mode applies an "AI-Generated" label when a poster contains AI-generated imagery.

### AI (Phase 1)
- **AI1 Occasion ranking** for the brief. **AI2 Voice/text request interpretation.** **AI3 Event recap selection + caption.**
- **AI4 Photo tagging.** **AI5 Learned style profile.** **AI9 Compliance check on captions.**

### Acceptance scenarios (must have automated tests)
- **AC1** Forwarded/expired link → unauthorised viewer sees nothing; authorised user finds the post in History.
- **AC2** Edit+save a Hindi caption, reload, share saved revision; Cancel keeps previous; same poster files; zero image-model calls.
- **AC3** Retried/duplicate export → one post, multiple `export_events`; status `shared` only on success or user report.
- **AC4** Conflicting occasion → `held`, no drafts. Valid occasion → correct name, photo, language, local date for two profiles in different districts.
- **AC5** Push → shared in < 15 s on emulated mid-range Android, no re-login.
- **AC6** Hindi voice note "छोटा करो" → new revision shown for approval; nothing shared without approval.
- **AC7** WhatsApp ✅ on a draft records an approval on that exact revision and sends the final poster; a stale button (older revision) is rejected with a friendly message.
- **AC8** Photo received over WhatsApp is `pending` and never used in a poster until approved.

## UX principles
- Hindi-first copy with English toggle; numerals in the user's language setting.
- Large tap targets (min 48 px), high contrast, icons + text labels, works with sound off.
- One primary action per screen. Selected profile always visible to staff.
- Small screens and weak networks first: show progress, retry, never lose a saved edit.
