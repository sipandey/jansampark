# 04 — API (Next.js route handlers)

All handlers: Node.js runtime, Zod-validated input, JSON errors `{ error: { code, message } }`,
auth via Supabase server client, then `requireProfileRole()`. Mutations accept an optional
`Idempotency-Key` header (stored per user+route for 24 h; repeat returns the first response).

Status codes: 400 validation, 401 no session, 403 no access (also used for "not found" on another
profile's resources to avoid leaking existence — AC1), 409 conflict (stale revision), 429 budget/rate.

## Session and devices (CH5)

| Method | Path | Who | Notes |
|--------|------|-----|-------|
| POST | `/api/device-links` | editor of profile, or system (WhatsApp "login") | Body `{ profileId }`. Creates owner user if missing, stores hashed token, enqueues `wa_send` with the link. Returns `{ sent: true }` (never returns the token in prod) |
| GET | `/link/[token]` | anyone | Validates, marks used, generates magic link server-side, redirects to Supabase verify → `/app`. Invalid/expired → friendly page with "ask your office for a new link" |
| GET | `/api/me` | any user | `{ user, roles, profiles: [{id, name, role}] }` |
| GET/DELETE | `/api/me/devices` | owner | List/revoke sessions + push subscriptions |

## Profiles and onboarding (FR1)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/profiles` | Profiles visible to the user, with today's counts `{pending, held}` |
| POST | `/api/profiles` | org_admin/editor. Creates profile in `onboarding_step='basics'` |
| PATCH | `/api/profiles/[id]` | Partial update; advances `onboarding_step` |
| POST | `/api/profiles/[id]/members` | Invite staff by email with role |
| POST | `/api/profiles/[id]/style-samples` | `{ samples: string[] }` → enqueue `refresh_style` |

## Photos (FR9)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/profiles/[id]/photos/upload-url` | Returns signed upload URL + photoId (status `pending`). Client uploads directly to Storage, then calls `/complete` |
| POST | `/api/photos/[photoId]/complete` | Verifies object, computes sha256 (dedupe), enqueues `tag_photo` |
| GET | `/api/profiles/[id]/photos?status=` | With signed thumbnail URLs |
| PATCH | `/api/photos/[photoId]` | `{ status: 'approved'|'retired' }` editor/owner |

## Brief, posts, revisions

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/profiles/[id]/brief?date=` | Today's posts ordered by `rank`, each with current revision + signed poster URLs |
| GET | `/api/profiles/[id]/history?cursor=` | Newest first; thumbnail, occasion, date, status |
| GET | `/api/posts/[postId]` | Post, current revision, revision list, approvals, export events |
| POST | `/api/posts/[postId]/revisions` | Direct edit: `{ baseRevisionId, caption?, headline? }`. If only caption changed → copy `poster_paths`, no render (FR6). If headline changed → enqueue `render_revision`. 409 if `baseRevisionId` is not current |
| POST | `/api/posts/[postId]/audio-upload-url` | Signed upload URL into bucket `audio` (`{profileId}/{uuid}.webm|m4a`), max 5 MB |
| POST | `/api/posts/[postId]/requests` | `{ baseRevisionId, text? , audioUploadPath? }` → `change_requests` + enqueue `transcribe`/`apply_request`. Returns `{ requestId }` |
| GET | `/api/requests/[requestId]` | Poll status → `{ status, resultRevisionId? }` |
| POST | `/api/revisions/[revisionId]/approve` | `can_approve` required. 409 if not current. Calls `core/approvals.approveRevision(channel:'pwa'|'console')` |
| POST | `/api/posts/[postId]/skip` / `/unskip` | Status change |
| POST | `/api/posts/[postId]/exports` | `{ revisionId, kind, ok, error?, clientEventId }` (FR7, AC3) |
| GET | `/api/revisions/[revisionId]/file?format=square|story` | Access check → 302 to signed URL (≤ 10 min) |

## Recap (FR10)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/profiles/[id]/recaps` | `{ photoIds[], title? }` → enqueue `build_recap`. Result is a `post` of kind `recap` |

## Calendar (FR2) — console/admin

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/occasions?from=&to=&region=` | List with status |
| POST | `/api/occasions` | Admin/support: create draft |
| POST | `/api/occasions/[id]/verify` | Admin: sets `verified` (requires ≥1 source with url) |
| POST | `/api/occasions/[id]/hold` | `{ reason }` |
| PUT | `/api/profiles/[id]/occasion-overrides` | include/exclude per profile |

## Push (CH2)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/push/vapid-key` | Public key |
| POST | `/api/push/subscriptions` | Save subscription for current user |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` |

## WhatsApp (05-whatsapp.md)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/wa/webhook` | Subscribe handshake: if `hub.mode=subscribe` and `hub.verify_token === WA_VERIFY_TOKEN`, return `hub.challenge` as text |
| POST | `/api/wa/webhook` | Verify `X-Hub-Signature-256` over raw body with `WA_APP_SECRET` (constant-time). Persist each message/status, enqueue `wa_inbound` keyed by wamid, return 200 within 1 s |

## Jobs and admin

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/jobs/tick` | Header `Authorization: Bearer ${CRON_SECRET}`. Claims and runs jobs (02-architecture.md) |
| GET | `/api/admin/jobs?status=failed` | support/org_admin |
| POST | `/api/admin/jobs/[id]/retry` | Reset to `retry` |
| POST | `/api/admin/run-plan` | org_admin: enqueue `prepare_drafts` for a profile/date now (demo button) |

## Core service signatures (TypeScript, `src/core`)

```ts
approveRevision(input: { revisionId: string; userId: string; channel: Channel; onBehalf: boolean }):
  Promise<{ postId: string; status: 'approved' }>          // throws StaleRevisionError, ForbiddenError
createRevision(input: { postId: string; baseRevisionId: string; changes: RevisionChanges; source: RevisionSource; userId?: string; aiMeta?: object }):
  Promise<Revision>                                         // decides render vs reuse (FR6)
recordExport(input: { postId; revisionId; kind; channel; ok; error?; clientEventId; userId? }): Promise<void>
prepareDrafts(profileId: string, localDate: string): Promise<{ created: number; skipped: number; held: number }>
buildBrief(profileId: string, localDate: string): Promise<BriefItem[]>
```
