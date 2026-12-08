# Anti-Patterns Log — jansampark-ai

Negative knowledge: things that have already gone wrong here, so nobody
(human or agent) repeats them. One avoided bug is worth more than one
polished example — keep entries short and concrete.

Append a new entry every time:
- a bug slips through and you find the root cause,
- an approach seemed reasonable but turned out wrong,
- a fix gets reverted because it only patched a symptom.

## Format

```
### YYYY-MM-DD — short title

**What happened:** one or two sentences.
**Root cause:** the actual cause, not the symptom.
**Avoid:** the concrete rule that would have prevented it.
```

<!-- Entries go below this line, newest first. -->

### 2026-11-20 — Renaming a duplicate `data-testid` via a multi-line replace matched nothing

**What happened:** the new "edit caption" link reused `data-testid="edit-caption"`, which the change sheet already uses; the AC2 e2e failed with a strict-mode violation. My rename script matched a two-line string that Prettier had already re-wrapped, so it did nothing and exited 0.
**Root cause:** same as the earlier scripted-replace entries: no assertion that the pattern existed, and no grep afterwards.
**Avoid:** when adding a testid, grep the repo for it first; after any scripted edit, grep for the expected result. Also: when a visual restyle changes a constant (theme colour), grep tests for the old value.

### 2026-11-17 — Scripted text patches silently not applied after Prettier

**What happened:** twice (`claim_jobs` key prefix, and a test refactor) a `python str.replace` edit matched nothing because Prettier had already re-wrapped the target lines; the script still exited 0. The missing `p_key_prefix` made every "isolated" job test claim other files' jobs.
**Root cause:** string replacement on formatted code is order- and whitespace-sensitive, and `replace` does not fail when nothing matches.
**Avoid:** assert the pattern exists before replacing (`assert old in s`) or use the Edit tool; re-read the file after a scripted edit that matters; never trust a green exit code from a patch script.

### 2026-11-17 — Demo data dated "today" silently broke date-based integration tests

**What happened:** the live-test helper left a verified occasion dated today (and its posts) in the shared dev database; the WhatsApp integration suite, which assumes exactly one verified occasion today, then failed in `beforeAll` and later runs failed in confusing ways. A leftover template row (`it-template-*`) and cross-test `style:`/`brief:` job keys caused similar noise.
**Root cause:** the calendar is global, so any occasion in the next two days is matched by every profile, including throwaway test profiles; the tests relied on an empty window instead of filtering by their own occasion.
**Avoid:** delete live-test fixtures when the live test ends; make tests look up their own rows by id/slug (never `.single()` on "today"), and scope job-key assertions to the world's own ids.

## PostgREST embed `posts!inner(...)` from `revisions` is ambiguous
`revisions` and `posts` reference each other (post_id and current_revision_id), so an embedded select fails with "more than one relationship". Query the two tables separately. Also: WhatsApp test events must use the +E.164 `from` the profile row stores, not the digits-only allowlist form.

## Prettier reformats multi-line `new Set([...])`, so string-replace patches silently miss
Again hit in commands.ts: a Python `.replace()` on `const PROFILE = new Set(["profile", ` matched nothing after Prettier had split the array over lines. Assert the pattern is present (`assert old in s`) before replacing, and re-run the affected tests.

## Importing plain constants from a "use client" module into a server component
`btnPrimary` / `btnSecondary` lived in `src/components/ui/index.tsx` ("use client"). A server component that imports a non-component value from a client module gets a client reference, not the string, so `cn(btnPrimary, ...)` silently dropped the classes and server-rendered buttons (Today, Photos "Event recap") looked like plain text. Keep shared class strings and other constants in a plain module (`src/components/ui/styles.ts`); only components cross the client boundary.

## A provider in the root layout puts its browser bundle on every page
Wrapping the root layout in `<ClerkProvider>` added ~45 KB of JS to every owner screen and broke the 170 KB budget test. Mount providers only on the routes that render their UI (`components/clerk-shell.tsx`); server-side `auth()` works without the provider.

## loading.tsx above a page that calls notFound() turns its 404 into a 200
A loading boundary streams the page, and once streaming has started Next.js can no longer set the status, so `notFound()` renders the 404 UI with HTTP 200 (AC1 tests caught it). Put `loading.tsx` only next to pages that never call `notFound()`, not at a segment root above them.

## Vercel functions in iad1 against a Supabase project in Tokyo
Every server render made several sequential Supabase calls across the Pacific, so each tap took seconds. Pin the function region next to the database (`vercel.json` `regions`), and dedupe per-request auth calls with React `cache()`.

## Sharp widens 1-channel raw input to 3 channels on output
`sharp(buf, { raw: { channels: 1 } }).resize(...).raw().toBuffer()` returns 3 channels, so reading `w*h` bytes gives a scrambled mask (the MODNet matte looked like a dome at the bottom). Add `.extractChannel(0)` before `.raw()` for any single-channel mask, and blur colour and coverage as separate images (Sharp premultiplies 4-channel input).

## Sharp text on macOS ignores the bundled fonts unless Pango uses fontconfig
Sharp's Pango matches fonts through CoreText on macOS, so `font: "Mukta ExtraBold"` (or any family) silently fell back to one system face; only Linux rendered the bundled fonts, and golden hashes captured on a Mac were of the wrong font. `ensureFontconfig` now sets `PANGOCAIRO_BACKEND=fc`. When judging typography locally, check that two families render differently first.

## A "done" prepare_photo job does not prove a cutout was made
`loadOrMakeCutout` returns null without logging when the original is missing from storage, and the shared dev database has approved photo rows whose files were deleted. Its job is still marked done, and production logs only last 30 minutes. To verify cutouts in production, pick a photo whose original downloads, then check that `cutouts/.../cutout-v1.json` exists in the assets bucket.

## The stack shrink loop is bound by line limits, not height
Long titles hit `maxLines` long before the stack runs out of height, so estimating the scale from the overflow height (or bisecting) does not cut layout passes and can add one to the common case (the perf test caught it). To speed up long texts, give the layout more room; do not change the linear 0.08-step search without counting passes per sample first.

### 2026-12-08 — A fixed action bar on a screen that still shows the bottom nav
**Symptom:** the recap screen's sticky "create" button was hidden under the bottom nav and could not be tapped.
**Root cause:** `BottomNav` hides itself only on a hard-coded list of routes with their own action bars; recap was missing.
**Rule:** a screen with its own `fixed bottom-0` action bar must be in `BottomNav`'s hide list (`src/app/(owner)/app/chrome.tsx`), and gets a back header instead.

### 2026-12-08 — A sweep test that grows with the template list outgrew the default timeout on CI
**What happened:** GitHub CI failed on `main`: the "every template × format × language" render test passed the 60 s default (it already takes ~50 s on an 8-core Mac), and the 1.5 s render-speed test measured 1.9 s on a 2-core runner. Separately, plan files in `docs/plans/` lacked the front matter `create-agent-room validate` requires.
**Root cause:** each new template (the D-032 devotional set) adds 12 renders to one test with a fixed timeout; the speed target in docs/07 is for Vercel, not shared CI machines; plans were written without the RPI header.
**Avoid:** give data-driven sweep tests their own generous timeout; keep machine-dependent timing budgets configurable by `CI`; start every `docs/plans/*.md` with `date, research_doc, branch, status, phases_total, phases_completed`.

### 2026-12-08 — A disabled action with no reason reads as a bug
**What happened:** the owner app's Approve button was always disabled for an org admin, and it was reported as a bug.
**Root cause:** org admins map to editor in `profile_access`; `can_approve` allows only owners, approvers and delegated editors (docs/01), and the UI showed no reason.
**Avoid:** when a role rule disables an action, show the reason and where to get the right (Console → Profiles → Members, role Approver). Check `can_approve` / `profile_access` for the signed-in user before touching UI code.
