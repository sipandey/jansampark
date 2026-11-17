// Injectable clock + IST helpers (docs/11: "inject now() everywhere"; docs/02: never use server-local time).
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();

const IST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Local calendar date (YYYY-MM-DD) in Asia/Kolkata for an instant. */
export function istDate(at: Date): string {
  return IST.format(at);
}

/** Add whole days to a YYYY-MM-DD date string (pure calendar arithmetic, no timezone involved). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const isIsoDate = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
