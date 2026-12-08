# 09 — Calendar (FR2)

## Why it matters

A wrong date or a greeting for the wrong place is the single most damaging error this product can make.
The calendar is therefore **human-verified data**, not something the AI invents. AI only ranks
verified occasions (AI1).

## Sources (Phase 1)

- **Fixed-date national observances** — seeded (below), still marked verified by a human in the admin UI.
- **Lunar/regional festivals** — imported from a Panchang provider or a curated CSV for the pilot
  districts. The provider is an open decision: build a `CalendarSource` interface and ship a **CSV
  importer** first. Do not scrape websites.
- **Local events** (melas, local anniversaries, a notable person's death anniversary) — added by editors
  in the console as `draft`, verified by an org_admin or support.

```ts
interface CalendarSource {
  name: string;
  fetch(
    range: { from: string; to: string },
    scope: { stateCodes: string[] },
  ): Promise<OccasionCandidate[]>;
}
```

## Computed tithi calendar (D-032)

`pnpm calendar:panchang --from YYYY-MM-DD --to YYYY-MM-DD [--states UP,DL] [--dry-run]` computes Ekadashi (all 24 by
name, plus Padmini and Parama in an adhik masa), every Purnima (Buddha, Guru, Sharad and Kartik Purnima by name) and
the notable Amavasyas (Mauni, Hariyali, Sarva Pitru, Somvati, Shani) from astronomy (`src/core/calendar/panchang`:
Moon–Sun elongation, sunrise at a reference city per state, amanta months from the Sun's sidereal sign with the
Lahiri ayanamsa). Rows are category `vrat`, scoped to explicit states (split when sunrise gives different days), with
the computed source (no URL) and `caption_facts` from the observance catalogue. Day rule: tithi at sunrise (Smarta),
night rule for Sharad Purnima. A tithi that spans two sunrises, touches none, or ends within 4 h of sunrise enters
**held** with the reason, because traditions differ there. Every row still needs a human to verify it against a
published panchang and add that URL. A conflicting date now means the same slug, an overlapping scope and the same
occurrence (same year and within 180 days), so two states on different days, or the same Ekadashi in January and
December, are not conflicts. Festivals with their own timing rules (Diwali, Holi, Janmashtami…) are not computed yet.

## CSV import format (`scripts/import-occasions.ts file.csv`)

```
slug,category,name_hi,name_en,observed_on,scope_state_codes,scope_region_ids,tone,source_name,source_url
makar-sankranti,festival,मकर संक्रांति,Makar Sankranti,YYYY-MM-DD,UP|DL,,celebratory,<provider>,<url>
```

Import creates or updates `draft` rows. If an existing row for the same slug and year has a **different
date** or a second source disagrees → set `status='held'` with `hold_reason = 'conflicting dates: …'` (AC4).

## Status machine

`draft` → (`verify` with ≥ 1 source URL) → `verified` → (`retire`) → `retired`
any → (`hold` with reason) → `held` → (`verify`) → `verified`

Only `verified` occasions are matched. Changing `observed_on` on a verified row sets it back to `held`
and bumps `rule_version`; existing **unshared** drafts for that occasion are marked `skipped` with a note and
re-created after re-verification.

## Matching (`core/calendar/match.ts`)

For profile P and local date D (Asia/Kolkata), candidates are verified occasions where:

- `observed_on` in [D, D+2] (posts are prepared up to 2 days ahead, briefed on the day; condolence and
  congratulation occasions are same-day only), and
- category is in `P.occasion_categories`, and
- scope matches: `scope_state_codes` is null OR intersects P's region state codes; and
  `scope_region_ids` is null OR intersects `P.region_ids`, and
- not excluded via `profile_occasion_overrides` (an include override can add an out-of-scope occasion).

Save on each post: `occasion_id`, `local_date`, and in `revisions.ai_meta.match` the rule version and the
matched scope fields (for audit).

## Seed: fixed-date national observances

Seed these as `draft` with `sources` pointing to "Government of India — fixed observance" and
`source_url` left for the human to fill; the human verifies them in `/console/calendar`. For the demo
seed only (fictional org), you may insert them as `verified` with `verified_by` = seed admin.

| slug                 | name_en                         | name_hi               | date  | category      | tone        |
| -------------------- | ------------------------------- | --------------------- | ----- | ------------- | ----------- |
| national-youth-day   | National Youth Day              | राष्ट्रीय युवा दिवस      | 01-12 | national      | celebratory |
| parakram-diwas       | Parakram Diwas (Netaji Jayanti) | पराक्रम दिवस           | 01-23 | commemoration | respectful  |
| republic-day         | Republic Day                    | गणतंत्र दिवस            | 01-26 | national      | celebratory |
| martyrs-day          | Martyrs' Day                    | शहीद दिवस             | 01-30 | commemoration | solemn      |
| womens-day           | International Women's Day       | अंतरराष्ट्रीय महिला दिवस | 03-08 | national      | celebratory |
| ambedkar-jayanti     | Ambedkar Jayanti                | आंबेडकर जयंती            | 04-14 | commemoration | respectful  |
| labour-day           | Labour Day                      | मज़दूर दिवस             | 05-01 | national      | respectful  |
| yoga-day             | International Yoga Day          | अंतरराष्ट्रीय योग दिवस   | 06-21 | national      | celebratory |
| independence-day     | Independence Day                | स्वतंत्रता दिवस          | 08-15 | national      | celebratory |
| teachers-day         | Teachers' Day                   | शिक्षक दिवस            | 09-05 | national      | respectful  |
| hindi-diwas          | Hindi Diwas                     | हिंदी दिवस             | 09-14 | national      | celebratory |
| gandhi-jayanti       | Gandhi Jayanti                  | गांधी जयंती             | 10-02 | commemoration | respectful  |
| rashtriya-ekta-diwas | Rashtriya Ekta Diwas            | राष्ट्रीय एकता दिवस     | 10-31 | commemoration | respectful  |
| childrens-day        | Children's Day                  | बाल दिवस              | 11-14 | national      | celebratory |
| constitution-day     | Constitution Day                | संविधान दिवस           | 11-26 | national      | respectful  |
| christmas            | Christmas                       | क्रिसमस                | 12-25 | festival      | celebratory |

Generate rows for the current and next year. **Do not seed lunar festival dates from memory** — leave
them to the CSV import with a real source, and list "provide verified festival CSV for pilot districts"
as a human task in `docs/progress.md`.

## Regions seed

Seed a small set the human will confirm: Lucknow (UP), Noida/Gautam Buddh Nagar (UP), Gurugram (HR),
New Delhi (DL), Pune (MH). Use ids like `IN-UP-LKO`; the human may replace with official LGD codes.

## Caption facts

`occasions.caption_facts` holds short verified facts (e.g. `{ "about_en": "...", "about_hi": "..." }`)
the AI may use. Empty by default; captions then come from reviewed templates only.
