# Decisions Log — jansampark-ai

Short, append-only record of architecture/design decisions and why. A
decision belongs here if a future session (or a future you) would otherwise
have to re-derive it from scratch by reading git history.

## Format

```
### YYYY-MM-DD — short title

**Decision:** what was decided.
**Why:** the constraint or trade-off that drove it.
**Rejected:** what else was considered, and why it lost.
```

<!-- Entries go below this line, newest first. -->

### 2026-11-17 — Milestone-sized commits: raise scope limits

**Decision:** `scopeGuidance` raised from 20 files / 500 lines to 60 files / 5,000 lines. Milestone work is tracked in `docs/plans/2026-11-17-jansampark-phase1.md` (the active plan, derived from `docs/10-build-plan.md`).
**Why:** each Jansampark milestone (M0-M9) is committed as one unit with its tests and docs; M0-M2 each exceeded the old limits and needed a manual bypass. Generated types and the lockfile alone are large.
**Rejected:** bypassing per commit (noisy bypass log, trains everyone to bypass); exempting only generated files (the guard has no per-path exemption).

### 2026-11-17 — Live-test helpers live in scripts/live and use demo data only

**Decision:** `scripts/live/prepare-demo-draft.ts` gives the fictional demo profile a WhatsApp number plus one rendered draft for today (synthetic silhouette photo, labelled demo occasion). WhatsApp and Gemini credentials go only into the gitignored `.env.local`; the sender stays behind the allowlist guard, and nothing is sent to a real phone without the human asking.
**Why:** the live WhatsApp test ("आज" returns a card) needs a draft and a registered number, and CLAUDE.md allows live calls only from human-run scripts under `scripts/live/`.
**Rejected:** seeding the draft inside `pnpm db:seed` (would create posts in every environment), or hard-coding the number (it is personal data).
