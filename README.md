# Jansampark

AI digital office for public representatives: a daily brief of ready-to-share posts for the moments that
matter locally, approved in one tap in a web app or on WhatsApp.

This repository starts as a **spec pack** for a coding agent. To build:

1. Create an empty repo and copy these files into it (`CLAUDE.md`, `README.md`, `.env.example`, `docs/`).
2. Open it in Claude Code (desktop app or CLI) and say:
   > Read CLAUDE.md and start milestone M0 from docs/10-build-plan.md.
3. Keep `.env.local` filled from `.env.example`. The agent will list anything it needs from you in
   `docs/progress.md` (marked 👤).

## What you need ready
- Supabase account (project in Mumbai region later; local dev uses the Supabase CLI + Docker).
- Gemini API key (paid tier for production).
- Meta app "Jansampark" with WhatsApp: phone number ID, WABA ID, access token, app secret, your verify
  token, and up to 5 allowlisted test numbers.
- Vercel Pro account for deployment and per-minute cron.
- Pilot districts and a sourced festival-date CSV for them (see `docs/09-calendar.md`).

## Spec index
See the read-order table in `CLAUDE.md`.
