# 05 — WhatsApp channel (Cloud API)

The human has a Meta app named **Jansampark** with the WhatsApp product added, a working **test
number**, and has successfully messaged their own WhatsApp. Build against that now; production
number and templates come later without code changes.

## Platform facts that shape the design

- **Test number limits:** sends only to up to **5 allowlisted recipients**; the temporary access token
  expires in about **24 hours** (the human will refresh `WA_ACCESS_TOKEN`, later a System User token).
- **24-hour customer service window:** free-form messages (text, image, interactive buttons) are
  allowed only within 24 h of the user's last inbound message. Outside it, only **approved templates**
  can be sent. A template reply/button tap from the user opens a new window.
- **Interactive reply buttons:** up to **3 buttons** per message; button title ≤ 20 characters; body ≤ 1024
  characters; header can be an image. Tapping a button sends a webhook with the button `id`.
- **Known issue:** button taps from WhatsApp Web/Desktop sometimes arrive as an error object (code
  131000) instead of `interactive.button_reply`. Handle it: if an inbound error references a message
  of ours via `context.id`, reply "कृपया फ़ोन ऐप से बटन दबाएँ या 1/2/3 लिखें" and accept typed `1`/`2`/`3`.
- API base: `https://graph.facebook.com/${WA_GRAPH_VERSION}/${WA_PHONE_NUMBER_ID}/messages`, bearer token.
- Media: upload images with `POST /{phone-number-id}/media` (multipart) and send by `id` (don't expose
  signed URLs to Meta). Inbound media (voice notes are `audio/ogg; codecs=opus`, photos `image/jpeg`):
  `GET /{media-id}` → `url`, then `GET url` with the bearer token to download. Download promptly.

## Modes

`WA_BRIEF_TEMPLATE` set → **push mode**: at `brief_time` send the template; the user taps its quick-reply
button → window opens → send draft cards.

`WA_BRIEF_TEMPLATE` empty → **pull mode** (works on the test number today): the user sends `brief` /
`आज` / `1` anytime; that inbound message opens the window and the bot replies with draft cards. In pull
mode, `send_brief` sends free-form only if `last_inbound_at` is within 23 h; otherwise it skips WhatsApp
and relies on push notification.

Ask the human (via `docs/progress.md`) to create this template in WhatsApp Manager when ready:

```
name: brief_ready   category: UTILITY   language: hi
body: "नमस्ते {{1}}, आज के लिए {{2}} पोस्ट तैयार हैं।"
button (quick reply): "आज की पोस्ट देखें"
```

## Outbound guard

`channels/whatsapp/send.ts` is the only sender. Before every send it:
1. In non-production (`VERCEL_ENV !== 'production'`), refuses numbers not in `WA_ALLOWED_NUMBERS`.
2. Refuses free-form if `wa_contacts.last_inbound_at` is older than 23 h (use a template or skip).
3. Writes `wa_messages` (direction `out`) with `purpose` and `ref_revision_id`, then stores the returned `wamid`.
4. Never logs the body or the full number.

## Message catalogue

| Purpose | Type | Content |
|---------|------|---------|
| `brief_notice` | template | `brief_ready` with name and count |
| `brief_header` | text | "आज की {n} पोस्ट 👇" (or "No drafts today" message) |
| `draft_card` | interactive button, image header | header = square poster media id; body = headline + caption (truncate to 1000 chars with "…"); footer = occasion + date; buttons `appr:{revId}` "✅ मंज़ूर", `chg:{revId}` "✏️ बदलें", `skip:{revId}` "⏭️ छोड़ें" |
| `final_poster` | image | square poster with full caption as image caption, sent after approval so the owner can forward it; follow with story version as a second image |
| `ask_change` | text | "क्या बदलना है? बोलकर (voice note) या लिखकर बताइए।" |
| `working` | text | "बदलाव तैयार हो रहा है…" |
| `stale` | text | "यह पुराना ड्राफ़्ट है। नया ड्राफ़्ट नीचे है।" then the current `draft_card` |
| `login_link` | text | device link (CH5) |
| `photo_received` | text | "फ़ोटो मिल गई, ऑफ़िस की मंज़ूरी के बाद इस्तेमाल होगी।" (AC8) |
| `help` | text | commands list |

## Inbound handling (`wa_inbound` job)

1. Parse the webhook with Zod (`entry[].changes[].value.messages[]` and `.statuses[]`). Statuses
   update `wa_messages.status`. Unknown types → log + ignore.
2. Upsert `wa_contacts` and set `last_inbound_at = now()`. Resolve `profile_id` from `profiles.whatsapp_e164`.
   Unknown numbers get a polite "this number isn't registered" message once per day and nothing else.
3. Route by message type and conversation state:

```
state: idle
  text matches brief|आज|1 (when no pending card) → send brief_header + draft_card per pending post
  text matches login|लॉगिन                      → create device link, send login_link
  text matches help|मदद                         → help
  button appr:{rev}  → approveRevision(channel:'whatsapp') → send final_poster (see "shared" decision below)
  text matches shared|भेज दिया (within 2 h of a final_poster) → recordExport('user_marked_shared') → post 'shared'
  button chg:{rev}   → state = awaiting_change {postId, revId}, expires 30 min; send ask_change
  button skip:{rev}  → skip post; confirm
  image (any)        → if caption contains recap|रिकैप → collect into recap buffer (state collecting_recap, 10 min) else store photo as pending (AC8)
  audio / other text → treat as a change request for the most recent draft_card if sent < 2 h ago, else help

state: awaiting_change {postId, revId}
  text  → change_request(text) → working → apply_request job → on done send new draft_card
  audio → download → change_request(audio) → transcribe → apply_request → new draft_card
  button on another card → handle normally and leave state

state: collecting_recap
  more images → append; text "done|हो गया" or 10 min idle → create recap, enqueue build_recap
```

Decision on "shared" status over WhatsApp: WhatsApp gives no signal when a user forwards a message.
So `final_poster` delivery records an export event `wa_forward_copy` with `ok=true` (the user now has a
forwardable copy) and sets the post to `shared` only if the user replies "भेज दिया"/"shared" or marks it in
the PWA. Write this as decision D-007 in `docs/12-decisions.md`.

4. Button ids carry the revision id. If it isn't the post's current revision → send `stale` (AC7).
5. All inbound processing is idempotent by `wamid` (job key `wa_in:{wamid}`).

## Webhook security
- Verify `X-Hub-Signature-256: sha256=<hex>` = HMAC-SHA256(raw body, `WA_APP_SECRET`) using
  `crypto.timingSafeEqual`. Read the raw body with `await req.text()` before JSON parsing.
- Respond 200 quickly even for events you ignore; Meta retries non-200 responses.

## Local development
- `pnpm wa:simulate tests/fixtures/wa/button_approve.json` signs the fixture with `WA_APP_SECRET` and
  posts to `http://localhost:3000/api/wa/webhook`.
- For real end-to-end on the test number, the human runs a tunnel (e.g. `cloudflared tunnel --url
  http://localhost:3000`) and sets the webhook URL + verify token in the Meta app, subscribing to
  `messages`. Put these steps in `docs/progress.md` as a human checklist when M6 starts.
- Fixtures to create (from Meta's documented payload shapes): text, button_reply, audio, image,
  image_with_caption, status_delivered, status_failed, error_131000.
