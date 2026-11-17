# 11 — Testing

## Layers
| Layer | Tool | Scope | Network |
|-------|------|-------|---------|
| Unit | Vitest | core logic: matching, status rules, revision reuse, state machine, budget, parsers, prompt builders | none |
| Integration | Vitest + local Supabase | migrations, RLS, route handlers, jobs runner, storage policies | local only |
| Visual | `render:samples` + perceptual-hash snapshots | templates, Devanagari shaping, label area | none |
| E2E | Playwright (mobile emulation, throttled) | AC1–AC8 journeys through the UI and webhook simulator | local only |
| Live (manual) | `scripts/live/*` | real Gemini, real WhatsApp test number | real — human runs |

## Fakes and fixtures
- `src/ai/client.ts` takes an injectable transport. `tests/fixtures/gemini/<task>/<case>.json` holds
  canned responses, including an invalid-JSON case and a 429 case.
- WhatsApp: `channels/whatsapp/http.ts` is injectable; outbound calls are captured and asserted
  (purpose, recipient allowlist, template vs free-form, 24 h window). Inbound fixtures in
  `tests/fixtures/wa/` (see 05-whatsapp.md), signed by the test helper.
- Images: `tests/fixtures/images/` with ~15 royalty-free or generated non-person images (landscapes,
  stage, crowd without identifiable faces) plus 2 synthetic "portrait" placeholders (silhouettes). Never
  commit photos of real people.
- Clock: inject `now()` everywhere (`src/lib/clock.ts`) so IST date logic is testable across midnight.

## Must-have tests (name them with the requirement id)
- `FR4 prepare_drafts is idempotent` — run twice, one post per occasion.
- `FR6 caption-only edit reuses poster` — no render job, no image-model call, same `poster_paths`.
- `CH4 approval from whatsapp and pwa share one path` — both create one `approvals` row on the revision.
- `AC1 forwarded link` — another user and anonymous get 403/redirect; signed URL never returned.
- `AC2`, `AC3`, `AC4`, `AC5`, `AC6`, `AC7`, `AC8` as described in 01-product.md.
- `budget fallback` — over-budget profile produces template drafts and logs `reason: budget`.
- `IST boundary` — at 23:59 and 00:01 IST the plan targets the correct local date.
- `stale button` — button for revision n-1 yields `stale` message and no approval.
- `RLS matrix` — table-driven test of role × table × operation.

## CI
GitHub Actions: install, lint, typecheck, unit; a second job starts Supabase (CLI in Docker) and runs
integration + e2e. Artifacts: Playwright traces and `out/samples` contact sheet.
