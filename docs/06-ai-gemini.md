# 06 — AI with Gemini

## Principles
- AI decides **what** to post, **which photo**, and **how to say it**. Templates decide how it looks.
- Every task returns **structured JSON** validated by Zod; on validation failure retry once with the
  error message appended, then fall back to the deterministic path.
- The model only proposes **allowed actions**; code applies them. The model never writes to the DB.
- Never send phone numbers, auth data or other profiles' data in prompts. Send only what the task needs.
- Prompts live in `src/ai/tasks/<task>.ts` with a `PROMPT_VERSION` constant recorded in `ai_meta`.

## Client (`src/ai/client.ts`)

```ts
runTask<T>({ task, profileId, model, system, input, schema, media? }): Promise<{ ok: true; data: T } | { ok: false; reason: 'budget'|'invalid'|'error' }>
```
- Uses `@google/genai` `generateContent` with `responseMimeType: 'application/json'` and a
  `responseSchema` derived from the Zod schema (keep a hand-written JSON schema next to each Zod schema
  if conversion is lossy).
- Budget: sum `ai_usage.est_cost_paise` for the profile this calendar month (IST). If adding the task's
  estimate would exceed `profiles.ai_budget_paise`, return `{ ok:false, reason:'budget' }` and log.
- Records `ai_usage` from `usageMetadata` (prompt/candidates tokens). Cost estimate uses a per-model
  rate table in `src/ai/pricing.ts` (fill from the Gemini pricing page; mark `verifiedOn`).
- Timeouts 20 s, one retry on 5xx/429 with jitter.
- Tests use `tests/fixtures/gemini/*.json` via an injected fake; no network.

## Model routing

| Task | Id | Model env | Notes |
|------|----|-----------|-------|
| Occasion ranking | AI1 | `GEMINI_MODEL_TEXT_LITE` | batch all candidate occasions for a profile in one call |
| Caption draft | — | `GEMINI_MODEL_TEXT` | only when no reviewed template caption fits, or style rewrite enabled |
| Request interpretation | AI2 | `GEMINI_MODEL_TEXT` | returns actions + new caption in one call |
| Transcription | AI2 | `GEMINI_MODEL_TRANSCRIBE` | Hindi/English/Hinglish voice notes |
| Photo tagging | AI4 | `GEMINI_MODEL_TEXT_LITE` (vision input) | one call per photo, downscaled to 768 px |
| Recap selection | AI3 | `GEMINI_MODEL_TEXT` (vision) | up to 30 thumbnails at 512 px |
| Style profile | AI5 | `GEMINI_MODEL_TEXT` | weekly or after 10 user edits |
| Hindi fill (sign-up) | — | `GEMINI_MODEL_TEXT_LITE` | only fields the fixed lists miss (D-034) |
| Compliance check | AI9 | `GEMINI_MODEL_TEXT_LITE` | every revision before approval is offered |
| Background art | — | `GEMINI_MODEL_IMAGE` | **admin script only**, never runtime |

## Task specs

### AI1 — rank occasions
Input: profile basics (designation, constituency, regions, languages, categories), candidate occasions
(id, name, category, scope, tone, days_until), last 30 days' post kinds and statuses.
Output:
```json
{ "items": [ { "occasionId": "uuid", "score": 0.0, "include": true, "reason": "short, English" } ] }
```
Rules in prompt: local and condolence > national > generic; exclude occasions outside scope; never
invent occasions. Code then keeps `include=true`, orders by score, and caps the brief at 5.
Fallback (no AI): category weights `local 1.0, condolence 0.95, national 0.8, festival 0.7, commemoration 0.6`.

### Caption drafting
Default path is **template captions**: `assets/templates/captions/{occasion_slug|category}.{lang}.json`
with 3–5 reviewed variants containing placeholders `{name}`, `{designation}`, `{constituency}`,
`{occasion}`. Pick a variant not used by this profile in the last 3 years for the same occasion.
AI caption (when style rewrite is on for the profile): input = template variant + style profile +
`occasions.caption_facts` (verified facts only). Output:
```json
{ "headline": "≤ 40 chars", "caption": "≤ 600 chars", "lang": "hi", "hashtags": ["max 3"] }
```
Prompt rules: use only provided facts; no political claims, promises, attacks, party slogans or
references to opponents; respectful tone matching `occasions.tone`; no emojis for solemn occasions.

### AI2 — interpret a change request
Input: current revision (headline, caption, lang, template_id, photo tags), the request text (typed or
transcribed), style profile, allowed templates for the occasion (ids + short descriptions), approved
photos (ids + tags, max 20).
Output:
```json
{
  "actions": [
    { "type": "rewrite_caption", "headline": "...", "caption": "..." },
    { "type": "swap_photo", "photoId": "uuid" },
    { "type": "swap_template", "templateId": "..." },
    { "type": "skip_post" },
    { "type": "clarify", "question": "..." }
  ],
  "summary_hi": "one line telling the owner what changed"
}
```
Code validates each action (photo must be approved and belong to the profile; template must be allowed),
creates **one** new revision combining valid actions, and records the request + interpretation.
`clarify` → send the question back (PWA toast / WhatsApp text), no revision. `skip_post` → requires
confirmation in the UI/WhatsApp ("पक्का छोड़ें?").

### Transcription
Input: audio bytes (≤ 2 min, reject longer with a friendly message). Output:
`{ "text": "...", "lang": "hi|en|mixed" }`. Store text in `change_requests.text`; delete audio object.

### AI4 — tag a photo
Output:
```json
{ "people_count": 0, "subject_is_prominent": true, "attire": "traditional|formal|casual|unknown",
  "setting": "indoor|outdoor|stage|office|field|unknown", "event_type": "meeting|rally|inauguration|festival|visit|portrait|other",
  "mood": "celebratory|solemn|neutral", "quality": 0.0, "issues": ["blurry","dark","cropped_face"] }
```
Do **not** ask the model to identify who is in the photo. Matching photo → occasion is code:
festival → traditional/celebratory; condolence/commemoration → formal/solemn, portrait preferred;
local event → setting matches; then highest quality, least recently used.

### AI3 — event recap
Input: thumbnails with photo ids, optional title, profile basics. Output:
```json
{ "selected": ["uuid", "uuid", "uuid"], "cover": "uuid", "caption": "≤ 600 chars", "press_note": "120–200 words, factual, third person" }
```
The prompt must forbid inventing names, numbers or quotes that aren't in the title/notes provided.
Create a `recap` post with the cover rendered in the recap template.

### AI5 — style profile
Input: past posts (pasted samples) + last 20 user edits (before/after). Output stored in `profiles.style_profile`:
```json
{ "formality": "formal|warm|casual", "script": "devanagari|roman|mixed", "uses_honorifics": true,
  "signature_phrases": ["..."], "avoid": ["..."], "avg_caption_chars": 220, "emoji_level": "none|light|medium" }
```

### Hindi fill (D-034)
`src/ai/tasks/hindi.ts`, lite tier, called once at self-serve sign-up by `src/core/profiles/hindi.ts` for whatever the
fixed lists (titles, region names) did not cover. Input `{ name, designation, area }` in English/Hinglish; output the
same keys in Devanagari (empty in, empty out). Names and places are transliterated, never translated. Fallback: keep
the English.

### AI9 — compliance check
Input: final headline + caption, occasion category, `election_mode` flag. Output:
```json
{ "ok": true, "flags": [ { "type": "unverified_fact|political_claim|promise|attack|sensitive|other", "excerpt": "...", "suggestion": "..." } ] }
```
Flags are shown to the approver (PWA badge, console list); they don't block approval in Phase 1, except
`attack` and `political_claim` in election mode, which require an editor to approve. Write a
`compliance_events` row either way.

## Election mode labelling (FR12)
If `today` is within `[election_mode_from, election_mode_to]` and the revision's template has
`background_ai_generated = true`, render with the label overlay "AI-Generated" sized to cover at least
10% of the poster area (the renderer's `label` layer, 07). Record `label_applied` in `compliance_events`.

## Admin background generation (not runtime)
`scripts/live/gen-backgrounds.ts --occasion diwali --variants 4`: calls `GEMINI_MODEL_IMAGE` for 1K
backgrounds with a prompt that requires **no people, no text, no logos, no religious figures' faces**,
saves to `out/backgrounds/` for human review. Approved files are copied into `assets/templates/bg/` and
referenced by template specs with `background_ai_generated: true`.
