# Jansampark runbook

Operational how-tos for the team running Phase 1. Secrets live only in Vercel environment variables (production) and
`.env.local` (development). Never paste a secret into a ticket, chat or log.

## 1. First deploy (👤 human steps)
1. Supabase project in Mumbai (`ap-south-1`). Apply migrations: `supabase db push --db-url "$SUPABASE_DB_URL"`.
2. `pnpm db:seed` once for regions and national occasions; `pnpm templates:sync` after any template change.
3. Vercel Pro project, Node runtime. Set every variable in `.env.example`: `NEXT_PUBLIC_APP_URL` (the https origin),
   Supabase URL / publishable / service keys, `GEMINI_*`, `WA_*`, `VAPID_*` (generate with `pnpm exec web-push generate-vapid-keys`),
   `CRON_SECRET` (long random), `VERCEL_ENV=production`. In production `WA_ALLOWED_NUMBERS` is not enforced; leave the
   test numbers out.
4. `vercel.json` already schedules `GET /api/jobs/tick` every minute (Vercel sends `Authorization: Bearer $CRON_SECRET`).
5. Meta dashboard: webhook URL `https://<app>/api/wa/webhook`, verify token = `WA_VERIFY_TOKEN`, subscribe the **WABA** to
   your app (`POST /{WABA}/subscribed_apps`), subscribe to `messages`. Submit the brief and login templates.
6. Smoke: `curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/jobs/tick` returns a JSON summary.

## 2. Meta access token refresh
The test-number token expires in about 24 hours; production should use a System User token (never expires unless revoked).
Replace `WA_ACCESS_TOKEN` in Vercel and redeploy (env changes need a new deployment). Symptom of an expired token: sends fail
with Graph error 190 and `wa_messages` rows with `status = failed`. Check with
`select status, count(*) from wa_messages where direction='out' and created_at > now() - interval '1 hour' group by 1;`.

## 3. Add a profile
Console → Profiles → New profile. Six steps: basics, region and election dates, photos (approve at least one), style
samples, WhatsApp number (one active profile per number), review → Finish. Then send the owner a device link (profile page
→ Invite) or have them send "लॉगिन" to the WhatsApp number.

## 4. Verify the calendar (hard rule: unverified occasions never produce drafts)
Console → Calendar. Open each `candidate`/`held` item, compare with the official source shown inline, then Verify or Hold.
Regional and moveable dates (lunar festivals) must be checked against an almanac or government notice every year.
Import with `pnpm tsx scripts/import-occasions.ts <csv>`; imports always land as `candidate`.

## 5. Failed jobs
Console → Jobs lists failed jobs with their last error. Retries run automatically at 1 m, 5 m, 25 m, 2 h, then the job is
`failed`. To retry: fix the cause, then `update jobs set status='queued', attempts=0, run_after=now() where id = ...`.
Common causes: Gemini 503 / budget (`ai_usage`; raise `profiles.ai_budget_paise` if justified), expired Meta token (§2),
missing photo file. Jobs are idempotent by key, so re-queueing is safe. `request:*` and `recap:*` jobs for the app are also
run immediately after the request; the tick is the safety net.

## 6. Rotate secrets
- **Supabase keys:** create new keys in the dashboard, update Vercel, redeploy, then revoke the old ones.
- **`CRON_SECRET`:** change in Vercel and redeploy (Vercel Cron picks it up).
- **`WA_APP_SECRET`:** reset in the Meta app, update Vercel at the same moment (webhooks are rejected in between).
- **VAPID keys:** rotating invalidates every push subscription; owners are asked to re-enable notifications.
- **Gemini key:** replace `GEMINI_API_KEY`; check `ai_usage` for ok = true afterwards.
If a secret was exposed, rotate first, investigate after.

## 7. Cost and budget
Each profile has `ai_budget_paise` (monthly). Over budget, the app falls back to template captions, a resolution-based
photo quality and skipped compliance checks; it never stops. Review `select profile_id, sum(est_cost_paise) from ai_usage
where created_at >= date_trunc('month', now()) group by 1;`.

## 8. Election mode
Console → profile → Settings: set the election dates. Inside the window posters with AI-generated backgrounds carry the
"AI-Generated" label, and an `attack` or `political_claim` compliance flag must be approved by an org editor or admin.
The compliance log on each post shows `ai_check`, `label_applied` / `ai_label` and `election_gate` events.

## 9. Data requests
Voice notes are deleted right after transcription. Photos and posters are in private buckets and are served only through
10-minute signed URLs. To remove a profile, delete it in the console (cascades to its posts, photos rows, requests); then
remove its folder from the `photos`, `posters` buckets.

## 10. Demo and rehearsal
`pnpm db:seed` then `pnpm db:demo` creates two fictional profiles with three ready drafts each for today plus history.
It writes global demo occasions dated today, which collide with the integration tests' "today" occasions: run it on the
demo project only, or delete the `demo-*` occasions before `pnpm test`.

## 11. Minute tick on Vercel Hobby (pg_cron)
Hobby only runs a Vercel cron once a day, so the Supabase database calls the tick every minute: extensions `pg_cron` and
`pg_net`, the bearer secret in Supabase Vault (`jansampark_cron_secret`), and the cron job `jansampark-tick`
(`select net.http_get(url := 'https://<app>/api/jobs/tick', headers := ..., timeout_milliseconds := 55000)`).
- Check: `select status_code, created from net._http_response order by created desc limit 5;` (expect 200 every minute).
- Stop: `select cron.unschedule('jansampark-tick');`
- After rotating `CRON_SECRET` (§6), update the vault secret: `select vault.update_secret(id, '<new>') from vault.secrets where name = 'jansampark_cron_secret';`
- On Vercel Pro, drop this job and set `vercel.json` back to `* * * * *`.

## 12. Switching the AI provider
Set in `.env.local` (dev) or Vercel env (production), then redeploy:
- Gemini (default): `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`.
- OpenAI: `LLM_PROVIDER=openai`, `OPENAI_API_KEY` (optional `OPENAI_BASE_URL` for compatible servers).
- Claude: `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`. Claude has no voice input or image generation: add
  `LLM_TRANSCRIBE_PROVIDER=gemini` (or `openai`) and `LLM_IMAGE_PROVIDER=gemini` (or `openai`) with that provider's key.
- Optional model overrides: `LLM_MODEL_TEXT`, `LLM_MODEL_TEXT_LITE`, `LLM_MODEL_TRANSCRIBE`, `LLM_MODEL_IMAGE`.
Check with `pnpm tsx scripts/live/ai-smoke.ts` (text), `scripts/live/transcribe-smoke.ts <clip>` and `scripts/live/image-smoke.ts`.
Usage of every provider lands in `ai_usage` with the model id; budget estimates use `PROVIDER_RATES` (placeholders, 👤 check).
