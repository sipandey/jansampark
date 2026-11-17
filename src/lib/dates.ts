import type { Locale } from "@/lib/i18n";

/** Local (IST) calendar date label for a YYYY-MM-DD string. */
export function formatDate(
  date: string,
  locale: Locale,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" },
): string {
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString(
    locale === "hi" ? "hi-IN" : "en-IN",
    { timeZone: "Asia/Kolkata", ...opts },
  );
}
