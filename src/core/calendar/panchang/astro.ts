import {
  Body,
  MoonPhase,
  Observer,
  SearchMoonPhase,
  SearchRiseSet,
  SunPosition,
} from "astronomy-engine";

// D-032 T1/T2: the astronomy under the tithi calendar. Everything here is computed (astronomy-engine, MIT), never
// remembered: a tithi is each 12° of Moon–Sun elongation; the civil day is the Indian (IST) date; the lunar month is
// amanta (new moon to new moon), named from the Sun's sidereal sign at the new moon that starts it.

export const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export interface Place {
  lat: number;
  lon: number;
}

/** Moon–Sun elongation in degrees [0, 360): 0 new moon, 180 full moon. */
export const elongation = (t: Date): number => MoonPhase(t);

/** Tithi 1–30 at `t`: 1–15 Shukla (15 = Purnima), 16–30 Krishna (30 = Amavasya). */
export const tithiAt = (t: Date): number => Math.floor(elongation(t) / 12) + 1;

/** Start and end of tithi `n` that begins after `from` (searching up to 32 days ahead). */
export function tithiSpan(n: number, from: Date): { start: Date; end: Date } {
  const start = SearchMoonPhase(((n - 1) * 12) % 360, from, 32);
  if (!start) throw new Error(`no start found for tithi ${n}`);
  const end = SearchMoonPhase((n * 12) % 360, start.date, 3);
  if (!end) throw new Error(`no end found for tithi ${n}`);
  return { start: start.date, end: end.date };
}

/** Midnight IST that starts the civil date `iso` (YYYY-MM-DD), as a UTC instant. */
export const istMidnight = (iso: string): Date =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - IST_OFFSET_MS);

/** Civil (IST) date of an instant. */
export const istDateOf = (t: Date): string =>
  new Date(t.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

export const addDaysIso = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** 0 = Sunday … 6 = Saturday, of a civil date. */
export const weekday = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

function riseSet(dir: 1 | -1, iso: string, place: Place): Date {
  const obs = new Observer(place.lat, place.lon, 0);
  const t = SearchRiseSet(Body.Sun, obs, dir, istMidnight(iso), 1);
  if (!t) throw new Error(`no ${dir > 0 ? "sunrise" : "sunset"} on ${iso}`);
  return t.date;
}
export const sunrise = (iso: string, place: Place) => riseSet(1, iso, place);
export const sunset = (iso: string, place: Place) => riseSet(-1, iso, place);

/** Nishita: the middle of the night after civil date `iso` (between its sunset and the next sunrise). */
export const nishita = (iso: string, place: Place): Date => {
  const a = sunset(iso, place).getTime();
  const b = sunrise(addDaysIso(iso, 1), place).getTime();
  return new Date((a + b) / 2);
};

/**
 * Lahiri (Chitrapaksha) ayanamsa in degrees. Linear-plus-quadratic fit around J2000 (23°51′11″ at J2000, about 50.29″ a
 * year); good to well under an arcminute this century, which only matters when a sankranti falls within hours of a new
 * moon (such rows are verified by a human anyway).
 */
export function lahiri(t: Date): number {
  const T = (t.getTime() - Date.UTC(2000, 0, 1, 12)) / (36525 * 86400000);
  return 23.85306 + 1.396971 * T + 0.000308 * T * T;
}

/** The Sun's sidereal longitude in degrees [0, 360). */
export const siderealSun = (t: Date): number => (SunPosition(t).elon - lahiri(t) + 720) % 360;

/** Sidereal sign 0–11 (0 Mesha … 11 Meena). */
export const sunSign = (t: Date): number => Math.floor(siderealSun(t) / 30);

export interface LunarMonth {
  /** The new moon that starts it and the one that ends it. */
  start: Date;
  end: Date;
  /** 0 Chaitra … 11 Phalguna (amanta). An adhik month carries the name of the month that follows it. */
  month: number;
  adhik: boolean;
  /** Two sankrantis in one lunar month: a kshaya masa (very rare); flagged for a human. */
  kshaya: boolean;
}

/** Amanta lunar months whose span overlaps [from, to] (instants). */
export function lunarMonths(from: Date, to: Date): LunarMonth[] {
  const nms: Date[] = [];
  let t = new Date(from.getTime() - 32 * 86400000);
  while (nms.length < 2 || nms[nms.length - 2]!.getTime() <= to.getTime()) {
    const nm = SearchMoonPhase(0, t, 32);
    if (!nm) throw new Error("new moon search failed");
    nms.push(nm.date);
    t = new Date(nm.date.getTime() + 86400000);
  }
  const months: LunarMonth[] = [];
  for (let i = 0; i + 1 < nms.length; i++) {
    const start = nms[i]!;
    const end = nms[i + 1]!;
    if (end.getTime() < from.getTime()) continue;
    const s0 = sunSign(start);
    const s1 = sunSign(end);
    const steps = (s1 - s0 + 12) % 12;
    months.push({ start, end, month: (s0 + 1) % 12, adhik: steps === 0, kshaya: steps >= 2 });
  }
  return months;
}
