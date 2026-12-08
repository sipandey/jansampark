import type { OccasionCandidate } from "../csv";
import {
  addDaysIso,
  istDateOf,
  istMidnight,
  lunarMonths,
  nishita,
  sunrise,
  tithiSpan,
  weekday,
  type LunarMonth,
  type Place,
} from "./astro";
import {
  ADHIK_EKADASHI,
  ADHIK_PURNIMA,
  AMAVASYA_BY_MONTH,
  EKADASHI,
  PURNIMA,
  WEEKDAY_AMAVASYA,
  type Observance,
} from "./observances";

// D-032 T3/T5: the `panchang` calendar source. For each state it computes, at that state's reference city, the civil
// day of every Ekadashi, Purnima and notable Amavasya in a date range, then merges states that agree into one
// candidate (explicit state codes, never "everywhere"). Candidates enter as drafts through the normal importer and a
// human verifies each against a published panchang (D-008); vriddhi/kshaya days and kshaya months enter held.

export const PANCHANG_RULE_VERSION = "panchang-v1";
/** A tithi that ends this soon after sunrise is held: traditions differ on the day (D-032). */
const SHORT_AFTER_SUNRISE_H = 4;

/** Reference city per state for sunrise (pilot states plus the larger Hindi-belt states). */
export const STATE_REF: Record<string, Place & { city: string }> = {
  UP: { city: "Lucknow", lat: 26.8467, lon: 80.9462 },
  DL: { city: "New Delhi", lat: 28.6139, lon: 77.209 },
  HR: { city: "Gurugram", lat: 28.4595, lon: 77.0266 },
  MH: { city: "Pune", lat: 18.5204, lon: 73.8567 },
  RJ: { city: "Jaipur", lat: 26.9124, lon: 75.7873 },
  MP: { city: "Bhopal", lat: 23.2599, lon: 77.4126 },
  BR: { city: "Patna", lat: 25.5941, lon: 85.1376 },
  UK: { city: "Dehradun", lat: 30.3165, lon: 78.0322 },
  JH: { city: "Ranchi", lat: 23.3441, lon: 85.3096 },
  CG: { city: "Raipur", lat: 21.2514, lon: 81.6296 },
  GJ: { city: "Ahmedabad", lat: 23.0225, lon: 72.5714 },
  PB: { city: "Chandigarh", lat: 30.7333, lon: 76.7794 },
  CH: { city: "Chandigarh", lat: 30.7333, lon: 76.7794 },
  HP: { city: "Shimla", lat: 31.1048, lon: 77.1734 },
};

type Rule = "udaya" | "nishita";
interface Found {
  obs: Observance;
  date: string;
  hold: string | null;
  /** Identifies the lunar occurrence, so two occurrences in one range never merge. */
  key: string;
}

/** The civil day tithi `n` of `month` is observed on at `place`, by `rule`, with a hold reason if traditions differ. */
export function observedDay(
  n: number,
  month: LunarMonth,
  place: Place & { city: string },
  rule: Rule = "udaya",
): { date: string; hold: string | null } {
  const { start, end } = tithiSpan(n, new Date(month.start.getTime() - 3600_000));
  const inside = (t: Date) => t >= start && t < end;
  const days: string[] = [];
  for (
    let d = addDaysIso(istDateOf(start), -1);
    d <= addDaysIso(istDateOf(end), 1);
    d = addDaysIso(d, 1)
  )
    days.push(d);
  if (rule === "nishita") {
    const hits = days.filter((d) => inside(nishita(d, place)));
    if (hits.length === 1) return { date: hits[0]!, hold: null };
  }
  const hits = days.filter((d) => inside(sunrise(d, place)));
  const night = rule === "nishita" ? " (night rule gave no single night)" : "";
  if (hits.length === 1) {
    const d = hits[0]!;
    // The tithi barely touches this sunrise and began after the previous one: Smarta usage often takes the
    // previous day (e.g. Devuthani Ekadashi 2025), so a human picks.
    const left = (end.getTime() - sunrise(d, place).getTime()) / 3600_000;
    if (left < SHORT_AFTER_SUNRISE_H)
      return {
        date: d,
        hold: `the tithi ends within ${SHORT_AFTER_SUNRISE_H} h of sunrise; some traditions observe ${addDaysIso(d, -1)}: confirm against a panchang${night}`,
      };
    return { date: d, hold: night ? `check the day${night}` : null };
  }
  if (hits.length >= 2)
    return {
      date: hits[0]!,
      hold: `the tithi spans two sunrises (vriddhi): Smarta usage takes the first day, Vaishnava the second; confirm against a panchang${night}`,
    };
  // Kshaya: no sunrise falls in the tithi; it lies within one sunrise-to-sunrise day.
  const d0 = istDateOf(start);
  const date = start < sunrise(d0, place) ? addDaysIso(d0, -1) : d0;
  return {
    date,
    hold: `kshaya tithi (no sunrise falls in it); confirm the day against a panchang${night}`,
  };
}

function observancesInMonth(m: LunarMonth, place: Place & { city: string }): Found[] {
  const out: Found[] = [];
  const key = (s: string) => `${s}@${m.start.toISOString().slice(0, 10)}`;
  const masaHold = m.kshaya
    ? "kshaya masa (two sankrantis in one lunar month): month names need a human check"
    : null;
  const add = (obs: Observance, n: number, rule: Rule = "udaya") => {
    const { date, hold } = observedDay(n, m, place, rule);
    out.push({ obs, date, hold: masaHold ?? hold, key: key(obs.slug) });
    return date;
  };
  // Shukla paksha of amanta month m is also purnimanta month m; its Krishna paksha is purnimanta month m + 1.
  const purnimanta = (m.month + 1) % 12;
  if (m.adhik) {
    add(ADHIK_EKADASHI.shukla, 11);
    add(ADHIK_PURNIMA(m.month), 15);
    add(ADHIK_EKADASHI.krishna, 26);
  } else {
    add(EKADASHI[m.month]!.shukla, 11);
    const p = PURNIMA[m.month]!;
    add(p, 15, p.rule ?? "udaya");
    add(EKADASHI[purnimanta]!.krishna, 26);
  }
  // Amavasya (tithi 30) ends amanta month m.
  const named = m.adhik ? undefined : AMAVASYA_BY_MONTH[m.month];
  const { date } = observedDay(30, m, place);
  if (named) add(named, 30);
  else if (!m.adhik && m.month !== 6 /* Diwali's Amavasya stays with the festival */) {
    const wd = WEEKDAY_AMAVASYA[weekday(date)];
    if (wd) add(wd, 30);
  }
  return out;
}

/** Candidates for [from, to] (IST dates, inclusive) for the given states. */
export function panchangCandidates(
  range: { from: string; to: string },
  stateCodes: readonly string[],
): (OccasionCandidate & { hold_reason: string | null; caption_facts: Record<string, string> })[] {
  const unknown = stateCodes.filter((s) => !STATE_REF[s]);
  if (unknown.length) throw new Error(`no reference city for state(s): ${unknown.join(", ")}`);
  const months = lunarMonths(istMidnight(range.from), istMidnight(addDaysIso(range.to, 1)));
  // occurrence key -> date -> { states, holds }
  const merged = new Map<
    string,
    { obs: Observance; byDate: Map<string, { states: string[]; holds: Map<string, string[]> }> }
  >();
  for (const st of stateCodes) {
    const place = STATE_REF[st]!;
    for (const m of months)
      for (const f of observancesInMonth(m, place)) {
        if (f.date < range.from || f.date > range.to) continue;
        const limited = (f.obs as Observance & { states?: string[] }).states;
        if (limited && !limited.includes(st)) continue;
        const e = merged.get(f.key) ?? { obs: f.obs, byDate: new Map() };
        const d = e.byDate.get(f.date) ?? { states: [], holds: new Map<string, string[]>() };
        d.states.push(st);
        if (f.hold) d.holds.set(f.hold, [...(d.holds.get(f.hold) ?? []), place.city]);
        e.byDate.set(f.date, d);
        merged.set(f.key, e);
      }
  }
  const out: ReturnType<typeof panchangCandidates> = [];
  for (const { obs, byDate } of merged.values())
    for (const [date, { states, holds }] of byDate) {
      const sorted = [...states].sort();
      out.push({
        slug: obs.slug,
        category: "vrat",
        name_hi: obs.name_hi,
        name_en: obs.name_en,
        observed_on: date,
        scope_state_codes: sorted,
        scope_region_ids: null,
        tone: obs.tone,
        source: {
          name: `Computed panchang (${PANCHANG_RULE_VERSION}; sunrise at ${[...new Set(sorted.map((s) => STATE_REF[s]!.city))].join(", ")})`,
          url: null,
        },
        hold_reason: holds.size
          ? [...holds]
              .map(([why, cities]) => `${why} (sunrise at ${[...new Set(cities)].join(", ")})`)
              .join("; ")
          : null,
        caption_facts: { about_hi: obs.about_hi, about_en: obs.about_en },
      });
    }
  return out.sort(
    (a, b) => a.observed_on.localeCompare(b.observed_on) || a.slug.localeCompare(b.slug),
  );
}
