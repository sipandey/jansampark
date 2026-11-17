# Guardrails Bypass Log — create-agent-room

Append-only, machine-written record of every commit that used
`GUARDRAILS_BYPASS=1` (or `SKIP_GUARDRAILS_CHECK=1`) to override a blocked
commit. Written automatically by `.agent-room/hooks/guardrails-check.js` -
do not edit by hand; edits here don't reflect what actually happened.

Review this periodically (or in code review) so bypasses stay visible
instead of scrolling off a terminal and being forgotten.

<!-- Entries below this line, newest first, appended automatically. -->
- 2026-11-17T09:37:03.995Z | author: Siddharth Pandey <siddharth.pandey06@gmail.com> | bypassed: Protected path violation: .agent-room/guardrails.json; Protected path violation: .agent-room/guardrails.md; Protected path violation: .agent-room/hooks/close-the-loop-check.js; Protected path violation: .agent-room/hooks/closing-the-loop-evidence.js; Protected path violation: .agent-room/hooks/guardrails-check.js; Protected path violation: .claude/settings.json; Protected path violation: .github/workflows/agent-room-validate.yml; Change scope exceeds guidance: 35 files changed (limit 20); Change scope exceeds guidance: 3920 lines changed (limit 500)
- 2026-11-17T09:44:39.769Z | author: Siddharth Pandey <siddharth.pandey06@gmail.com> | bypassed: Protected path violation: .github/workflows/ci.yml; Change scope exceeds guidance: 36 files changed (limit 20); Change scope exceeds guidance: 6678 lines changed (limit 500); RPI plan gate violation: staged change touches 35 non-scaffold files across 10 directories without an active plan in docs/plans/. Either create an implementation plan in docs/plans/ or record a waiver in .agent-room/decisions.md (e.g. <!-- no-plan: <reason> -->).
- 2026-11-17T10:00:56.916Z | author: Siddharth Pandey <siddharth.pandey06@gmail.com> | bypassed: Change scope exceeds guidance: 31 files changed (limit 20); Change scope exceeds guidance: 3447 lines changed (limit 500); RPI plan gate violation: staged change touches 31 non-scaffold files across 14 directories without an active plan in docs/plans/. Either create an implementation plan in docs/plans/ or record a waiver in .agent-room/decisions.md (e.g. <!-- no-plan: <reason> -->).
- 2026-11-17T10:13:02.148Z | author: Siddharth Pandey <siddharth.pandey06@gmail.com> | bypassed: Protected path violation: .agent-room/guardrails.json; Rule weakening violation: scopeGuidance.maxFilesPerChange was increased from 20 to 60 in .agent-room/guardrails.json; Rule weakening violation: scopeGuidance.maxLinesPerChange was increased from 500 to 5000 in .agent-room/guardrails.json
