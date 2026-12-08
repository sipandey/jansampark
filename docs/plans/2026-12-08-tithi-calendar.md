---
date: 2026-12-08
research_doc: none (decision D-032)
branch: main
status: complete
phases_total: 11
phases_completed: 11
---

# Tithi calendar and devotional posters — backlog (D-032)

Owner request (2026-12-08): make the calendar follow the Hindi tithi calendar; Purnima, Ekadashi (each Ekadashi has a
name and significance) and other observances should get an appropriate poster for their regional and religious
significance.

| #   | Item                                                                                                           | Status |
| --- | -------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | Astronomy core: elongation → tithi, tithi start/end search, sunrise/sunset/midnight at a state reference city  | done   |
| T2  | Lunar months: new moons, amanta month from the Sun's sidereal sign (Lahiri), adhik masa detection              | done   |
| T3  | Day rules: udaya (default), nishita; vriddhi/kshaya flagged and entered as `held`                              | done   |
| T4  | Observance catalogue: 26 Ekadashi names + significance (hi/en), Purnima names, notable Amavasyas               | done   |
| T5  | `panchang` CalendarSource → OccasionCandidates per state, merged when states agree; `pnpm calendar:panchang`   | done   |
| T6  | `vrat` category: migration (enum + profile backfill + default), schemas, console lists, rank, photo choice     | done   |
| T7  | `occasionSlugs` patterns (`*-ekadashi`) in template choice                                                     | done   |
| T8  | Templates: vrat-ekadashi, vrat-purnima, vrat-amavasya, vrat-pitru (square + story), code-drawn backgrounds     | done   |
| T9  | Reviewed captions per named observance (generated from the catalogue) + caption_facts                          | done   |
| T10 | Tests: known reference dates (published panchang dates entered by hand as fixtures), adhik 2026, rules, choice | done   |
| T11 | Render samples, self-review against the poster rubric, docs/09, progress                                       | done   |

Later phase: festivals with their own timing rules (Diwali pradosh-amavasya, Holika Dahan pradosh-purnima,
Janmashtami nishita-ashtami, Ram Navami madhyahna, Raksha Bandhan with bhadra, Navratri, Chhath…), Pradosh and
Sankashti Chaturthi, a daily tithi line in the owner app.
