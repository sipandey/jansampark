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
