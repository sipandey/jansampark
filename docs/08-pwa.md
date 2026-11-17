# 08 — Owner PWA and console UI

## Owner app (`/app`, route group `(owner)`)

| Route | Screen | Key elements |
|-------|--------|--------------|
| `/app` | Today's brief | Profile name header; date; cards (poster thumb, occasion, status chip); empty state "आज कोई पोस्ट नहीं"; install banner if not installed; push permission prompt (after first approval, not on first load) |
| `/app/post/[id]` | Post view | Poster (tap to zoom, toggle square/story); headline + caption; 🔊 read aloud; compliance flags badge; primary button by state: **मंज़ूर करें** → then **शेयर करें**; secondary: ✏️ बदलें (sheet with "लिखें" / "बोलें" / "कैप्शन एडिट") , ⏭️ छोड़ें |
| `/app/post/[id]/edit` | Caption edit | Poster stays visible (sticky, small) above a textarea; Save / Cancel; saved toast (FR6) |
| `/app/post/[id]/record` | Voice request | Hold-to-record (MediaRecorder, `audio/webm;codecs=opus` or `audio/mp4` on iOS), max 2 min, upload, then progress "बदलाव तैयार हो रहा है…" polling `/api/requests/[id]` |
| `/app/history` | History | Infinite list newest first: thumbnail, occasion, date, status; filter chips |
| `/app/recap/new` | Event recap | Multi-select photos from gallery/camera, optional title, submit, progress |
| `/app/photos` | My photos | Approved + pending (owner can approve own uploads) |
| `/app/settings` | Settings | Language (hi/en), brief time (read-only, set by office), devices, notifications on/off |

Staff with access to multiple profiles see a profile switcher pinned at the top (FR11, UX rule).

## Share (CH3, FR7)

```ts
const file = new File([blob], `jansampark-${postId}.jpg`, { type: 'image/jpeg' });
if (navigator.canShare?.({ files: [file] })) {
  await navigator.share({ files: [file], text: caption });   // user picks WhatsApp
  recordExport({ kind: 'share_sheet', ok: true });
} else {
  // fallback: trigger download + copy caption, show "कैप्शन कॉपी हो गया"
}
```
- Fetch the poster blob **before** the user taps Share (prefetch on post view) — `navigator.share` must
  run inside the user gesture without awaiting a network call first, or browsers reject it.
- `AbortError` (user cancelled) → record `ok:false, error:'cancelled'`, keep status `approved`.
- Some apps drop `text` when files are shared; also copy the caption to the clipboard right before
  sharing and show a hint "कैप्शन कॉपी है, WhatsApp में पेस्ट करें".
- Each export call sends a `clientEventId` (uuid) for idempotency (AC3).

## Install and service worker (CH1)
- `app/manifest.ts`: name "Jansampark", short_name "Jansampark", `display: standalone`, `start_url: /app`,
  theme colour, maskable icons 192/512.
- Service worker (`public/sw.js`, hand-written or Serwist): cache app shell and static assets; network-first
  for API; never cache signed poster URLs beyond their expiry; handle `push` and `notificationclick`
  (focus existing client or open `/app?from=push`).
- Install guidance: Android — use `beforeinstallprompt`; iOS Safari — show an illustrated "Share → Add to
  Home Screen" sheet. Web Push on iOS only works once added to the Home Screen, so show the push
  prompt there only in standalone mode.

## Push (CH2)
- Subscribe with the VAPID public key after a user gesture; POST to `/api/push/subscriptions`.
- Payload: `{ title, body, url, tag }` (e.g. tag `brief-YYYY-MM-DD` so repeats replace). Body never
  contains caption text or names beyond the owner's own.
- On 404/410 from the push service, delete the subscription.

## Performance budget (AC5)
- `/app` and `/app/post/[id]` server-rendered with data; LCP < 2.5 s on Moto G-class device / slow 4G
  emulation; JS < 170 KB gzipped for owner routes; posters served as JPEG thumbnails (≤ 120 KB) on lists.
- Playwright test for AC5: emulate Pixel 5-class device with network throttling, start from
  `/app?from=push`, tap first card, approve, share (stub `navigator.share`), assert < 15 s and no login page.

## Console (`/console`, route group `(console)`)
| Route | Purpose |
|-------|---------|
| `/console` | Profiles table: name, today's pending, held items, last activity; "Run today's plan" (admin demo) |
| `/console/profiles/new` | Onboarding wizard (FR1): basics → regions & calendar → photos → style samples → WhatsApp & device link → review |
| `/console/profiles/[id]` | Tabs: Today, History, Photos (approve/retire, tags), Calendar (overrides), Settings, Members |
| `/console/posts/[id]` | Same post view as owner + revision timeline, compliance log, approve on behalf |
| `/console/calendar` | Held occasions queue, verify/hold actions (admin/support) |
| `/admin/jobs` | Failed jobs, retry |

## Accessibility and i18n
- All strings via `src/lib/i18n/{hi,en}.json`; default `hi`. Don't hard-code copy in components.
- Read-aloud: `speechSynthesis` with `lang: 'hi-IN'` or `'en-IN'`; hide the button if no voice is available.
- 48 px minimum targets, visible focus, text scales to 200% without overlap, icons always paired with text.
