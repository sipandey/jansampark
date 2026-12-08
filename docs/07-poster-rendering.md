# 07 — Poster rendering

## Outputs

| Format   | Size                                                | Use                                         |
| -------- | --------------------------------------------------- | ------------------------------------------- |
| `square` | 1080×1080 PNG (also a 85% JPEG for WhatsApp upload) | Feed posts, WhatsApp chats                  |
| `story`  | 1080×1920 PNG/JPEG                                  | WhatsApp Status, Instagram/Facebook stories |

Files: `posters/{profileId}/{revisionId}/{format}.{png|jpg}`. Rendering is deterministic: same
`render_inputs_hash` → same bytes; if a revision's hash equals its parent's, copy `poster_paths` instead of
rendering (FR6). The caption is **not** part of the poster (only the headline is), which is what makes
caption-only edits free.

## Template spec (`assets/templates/<id>.json`, mirrored into `templates.spec`)

```json
{
  "id": "festival-diya-01",
  "version": 1,
  "categories": ["festival"],
  "occasionSlugs": ["diwali", "dhanteras"],
  "tone": "celebratory",
  "backgroundAiGenerated": false,
  "formats": {
    "square": {
      "background": { "file": "bg/festival-diya-01-square.png" },
      "layers": [
        {
          "type": "photo",
          "x": 620,
          "y": 360,
          "w": 400,
          "h": 520,
          "shape": "rounded",
          "radius": 32,
          "border": { "width": 8, "color": "#FFFFFF" },
          "focus": "face-top"
        },
        {
          "type": "text",
          "role": "occasion",
          "x": 60,
          "y": 80,
          "w": 960,
          "h": 140,
          "font": "Mukta",
          "weight": 800,
          "size": 84,
          "minSize": 48,
          "color": "#7A1F00",
          "align": "left"
        },
        {
          "type": "text",
          "role": "headline",
          "x": 60,
          "y": 240,
          "w": 520,
          "h": 300,
          "font": "Mukta",
          "weight": 600,
          "size": 52,
          "minSize": 32,
          "color": "#3A1A00",
          "align": "left",
          "maxLines": 4
        },
        {
          "type": "nameplate",
          "x": 0,
          "y": 900,
          "w": 1080,
          "h": 180,
          "fill": "#7A1F00",
          "name": { "font": "Mukta", "weight": 800, "size": 54, "color": "#FFFFFF" },
          "designation": { "font": "Mukta", "weight": 500, "size": 34, "color": "#FFE7C2" }
        },
        { "type": "logo", "x": 940, "y": 40, "w": 100, "h": 100, "optional": true },
        {
          "type": "label",
          "text": "AI-Generated",
          "minAreaRatio": 0.1,
          "position": "bottom-left",
          "onlyWhen": "election_ai_label"
        }
      ]
    },
    "story": { "...": "same layer types, story coordinates" }
  }
}
```

Text roles and sources: `occasion` → `occasions.name_{lang}`; `headline` → `revisions.headline`;
`name`/`designation` → profile fields in the revision's `lang`.

## Renderer (`src/core/rendering`)

- Pure function `renderPoster({ template, format, photoBuffer, texts, lang, flags }) → Buffer`, plus a
  thin service that loads inputs from Storage, calls it, uploads outputs and updates the revision.
- Background: load once per invocation, `sharp(bg).resize(w,h,{fit:'cover'})`.
- Stack layer (D-031): `{ type: "stack", x, y, w, h, align, valign, gap, items }` where items are
  `{ kind: "text", role: occasion|headline|static, text?: {hi,en}, requiresOccasion?, font…, maxLines,
lineHeight?, balance?, gapAfter? }` or `{ kind: "divider", w, h, color }`. Items flow top to bottom; the
  whole stack scales down together until it fits (never truncating while a smaller scale exists).
  Greeting templates: occasion in Rozha One, a reviewed greeting line, a divider, the message in Mukta Bold.
- Text: words never split across lines; `lineHeight` is a multiple of the size; `balance` evens out lines.
  `ensureFontconfig` forces Pango's fontconfig backend (`PANGOCAIRO_BACKEND=fc`) so macOS renders the
  bundled fonts exactly as Linux does.
- Photo, cutout mode (D-030): the photo's cached cutout (MODNet matte, guided-filter refinement, edge
  decontamination, head box from the silhouette profile; `src/core/photos/cutout`) is placed by the head:
  `headShare` (head height / layer height, default 0.34), `headTop` (default 0.1), `anchorX` (default 0.5).
  The layer box is a soft window: hair may rise above it, the bottom is cut where the name band goes, and
  shoulders cut by the window or by the photo frame fade out. Blending is lighting only: `glow` (backlight
  colour, `null` for none), contact `shadow`, optional sticker `outline`, a light wrap on the edge band and
  a uniform brightness gain for dark selfies. With no single clear person (or a head the photo cut off),
  the layer falls back to the framed photo in `frameBox`.
- Photo, frame mode: when the photo has a cutout with one person, the crop is centred on the detected head
  (head ≈ 42% of the frame height). Otherwise `sharp(photo).rotate()` (respect EXIF) → `resize(w,h,{ fit:'cover', position: 'attention' })` (or
  `'north'` when `focus = face-top`), apply rounded/circle mask via an SVG mask composite, then border.
  Never apply generative or face-altering edits; only crop, resize, colour/brightness normalisation.
- **Text (Devanagari): use Sharp's `text` input**, which uses Pango + HarfBuzz for correct shaping of
  conjuncts and matras:
  ```ts
  sharp({
    text: {
      text: pangoMarkup,
      fontfile: FONT_PATH,
      font: "Mukta 600",
      width: w,
      height: h,
      rgba: true,
      align: "left",
      wrap: "word",
      dpi: 72,
    },
  });
  ```
  Escape user text for Pango markup (`&`, `<`, `>`). Auto-fit: try `size` downward in steps of 4 to
  `minSize` until the rendered height ≤ `h` and lines ≤ `maxLines`; if it still doesn't fit, truncate the
  headline with "…" and log a warning.
- **Do not** render Devanagari through SVG `<text>` or Satori: shaping is unreliable there.
- Composite order: background → photo → nameplate → text → logo → label. Output PNG and JPEG (q=85,
  mozjpeg).
- Performance target: < 1.5 s per format on Vercel Node runtime. Cache decoded backgrounds in module scope.
  The unit test checks 1.5 s locally and a 3 s ceiling on shared CI runners (`CI` set), which are slower.

## Fonts (`assets/fonts`, all SIL OFL — include LICENSE files)

- **Mukta** (Devanagari + Latin) — primary for headlines and names.
- **Noto Sans Devanagari** — fallback and body.
- **Noto Sans** — Latin fallback.
  Ship `.ttf` files in the repo and make sure they're included in the serverless bundle
  (`outputFileTracingIncludes` in `next.config` for the routes that render).

## Starter template set (M3)

Create 8 templates, each with `square` and `story`, using simple vector/gradient backgrounds made in
code or provided by the human (no AI needed to start):

1. `festival-warm-01` (generic festival, warm gradient + rangoli-style border pattern drawn with SVG)
2. `festival-light-01` (diya/lights motif via simple shapes)
3. `national-tricolour-01` (saffron/white/green bands — tasteful, no emblem or flag misuse)
4. `commemoration-portrait-01` (solemn, muted, large portrait area)
5. `condolence-01` (white/grey, no celebratory elements, no emoji)
6. `congratulation-01` (bright, confetti shapes)
7. `local-event-01` (photo-dominant, headline band)
8. `recap-cover-01` (event photo full-bleed, title band)
   Each template must render correctly in Hindi and English with a long name (≥ 30 chars) and a long
   designation.

## Visual verification (`pnpm render:samples`)

Renders every template × format × lang × {short, long} text fixture into `out/samples/` and a contact
sheet `out/samples/index.html`. Add a Vitest snapshot test that compares perceptual hashes of a few
key samples (tolerant), and a test that checks known conjunct strings render without tofu (e.g. render
"क्षत्रिय", "श्रद्धांजलि", "द्वितीय" and assert no glyph box by comparing against a reference image).
