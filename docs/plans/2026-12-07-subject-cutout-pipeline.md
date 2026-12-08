---
date: 2026-12-07
research_doc: none (diagnosis in this plan; decision D-030)
branch: main
status: complete
phases_total: 12
phases_completed: 12
---

# Subject cutout pipeline — backlog (D-030)

Owner feedback (2026-12-07): posters paste the whole photo rectangle into a frame, so the room behind
the leader (ceiling, wall, sockets) shows, and the `attention` crop cuts the face (story format cut the
chin and kept the ceiling). Wanted: the leader blended into the poster art, face never cropped.

## Diagnosis

| Symptom                     | Root cause                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------- |
| Room background visible     | `photoOverlay` crops the full photo rectangle; nothing separates person from background |
| Face cropped / ceiling kept | Sharp `attention` is a saliency guess, not a face locator (D-027 noted this)            |
| Looks "pasted on"           | Hard white frame, no shared light, shadow or edge treatment with the art                |
| Scene art clashes           | Scene prompt asks for "a calm centre" but the layout puts the person bottom-right       |

The face is never sent to an image-generation model (hard rule, D-024): blending is done by
matting + compositing + lighting, which keeps the face pixel-true.

## Backlog

| #   | Item                                                                                                                                                            | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| B1  | MODNet portrait matting (Apache-2.0, `assets/models/modnet`) via `onnxruntime-web` (MIT), WASM, no network                                                      | done   |
| B2  | Matte refinement: edge-aware (guided-filter) refinement of the alpha against the photo, hole fill, keep largest subject                                         | done   |
| B3  | Subject geometry from the matte: subject box, head box via the row-width profile (neck = narrowest row under the head), face centre                             | done   |
| B4  | Cutout cache in storage (`{profile}/{photo}/cutout.png` + `cutout.json`, versioned), made by a `prepare_photo` job after upload and lazily at render            | done   |
| B5  | `photo` layer `mode: "cutout"`: head-anchored placement (head height share, headroom, horizontal centring), never crops the head, body fades into the nameplate | done   |
| B6  | Blending: edge colour decontamination, light wrap from the background, contact shadow, soft backlight glow; face interior untouched                             | done   |
| B7  | Templates: portrait templates move to cutout mode (version bump); event-photo templates stay framed                                                             | done   |
| B8  | Scene prompt v2: leaves the subject area clear, soft depth of field, light source named, matching the layout                                                    | done   |
| B9  | Fallbacks: no matte / no person / group photo → framed photo with face-aware crop from the head box                                                             | done   |
| B10 | Tests: geometry on synthetic mattes, placement keeps the head inside the canvas, renderer cutout path, job idempotency                                          | done   |
| B11 | Deploy: model + ORT wasm traced into the functions that render; decision D-030; progress.md                                                                     | done   |
| B12 | Visual review against the owner's real photo (local only, never committed)                                                                                      | done   |
