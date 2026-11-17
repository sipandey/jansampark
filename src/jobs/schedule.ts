import { istDate } from "@/lib/clock";

// Scheduling is done by `tick` itself in Asia/Kolkata (docs/02): never server-local time.
export const DAILY_PLAN_HOUR_IST = 3;
export const DAILY_PLAN_MINUTE_IST = 30;

const IST_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutes since local midnight in IST. */
export function istMinutes(at: Date): number {
  const [h, m] = IST_TIME.format(at).split(":").map(Number) as [number, number];
  return h * 60 + m;
}

/**
 * The local date whose daily plan is due at `now`: from 03:30 IST on, today's. Before that, nothing is due
 * (so at 00:01 IST the previous day's plan is not re-run and today's waits for 03:30).
 */
export function dailyPlanDue(now: Date): string | null {
  return istMinutes(now) >= DAILY_PLAN_HOUR_IST * 60 + DAILY_PLAN_MINUTE_IST ? istDate(now) : null;
}

/** "06:30:00" -> 390 minutes after local midnight. */
export const timeToMinutes = (t: string): number => {
  const [h, m] = t.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/** Profiles whose morning brief time has passed today (IST). Whether anything exists to send is checked by the caller. */
export function briefsDue(
  now: Date,
  profiles: readonly { id: string; brief_time: string }[],
): string[] {
  const minutes = istMinutes(now);
  return profiles.filter((p) => minutes >= timeToMinutes(p.brief_time)).map((p) => p.id);
}

/** ISO weekday (1 = Monday) of the IST calendar date. */
export function istWeekday(at: Date): number {
  const d = new Date(`${istDate(at)}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** `2026-W47`: the ISO week of the IST date, used as the idempotency key of the weekly style refresh (AI5). */
export function isoWeekKey(at: Date): string {
  const d = new Date(`${istDate(at)}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day + 3); // the Thursday of this week decides the ISO year
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((d.getTime() - firstThursday.getTime()) / 86_400_000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
