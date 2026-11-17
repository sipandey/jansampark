import type { OccasionCandidate } from "./csv";

// Fixed-date national observances (docs/09-calendar.md seed table). Lunar festivals are deliberately
// NOT here: those need a sourced CSV import (D-008).

type Row = [
  slug: string,
  en: string,
  hi: string,
  mmdd: string,
  category: OccasionCandidate["category"],
  tone: OccasionCandidate["tone"],
];

export const NATIONAL: readonly Row[] = [
  [
    "national-youth-day",
    "National Youth Day",
    "राष्ट्रीय युवा दिवस",
    "01-12",
    "national",
    "celebratory",
  ],
  [
    "parakram-diwas",
    "Parakram Diwas (Netaji Jayanti)",
    "पराक्रम दिवस",
    "01-23",
    "commemoration",
    "respectful",
  ],
  ["republic-day", "Republic Day", "गणतंत्र दिवस", "01-26", "national", "celebratory"],
  ["martyrs-day", "Martyrs' Day", "शहीद दिवस", "01-30", "commemoration", "solemn"],
  [
    "womens-day",
    "International Women's Day",
    "अंतरराष्ट्रीय महिला दिवस",
    "03-08",
    "national",
    "celebratory",
  ],
  ["ambedkar-jayanti", "Ambedkar Jayanti", "आंबेडकर जयंती", "04-14", "commemoration", "respectful"],
  ["labour-day", "Labour Day", "मज़दूर दिवस", "05-01", "national", "respectful"],
  ["yoga-day", "International Yoga Day", "अंतरराष्ट्रीय योग दिवस", "06-21", "national", "celebratory"],
  ["independence-day", "Independence Day", "स्वतंत्रता दिवस", "08-15", "national", "celebratory"],
  ["teachers-day", "Teachers' Day", "शिक्षक दिवस", "09-05", "national", "respectful"],
  ["hindi-diwas", "Hindi Diwas", "हिंदी दिवस", "09-14", "national", "celebratory"],
  ["gandhi-jayanti", "Gandhi Jayanti", "गांधी जयंती", "10-02", "commemoration", "respectful"],
  [
    "rashtriya-ekta-diwas",
    "Rashtriya Ekta Diwas",
    "राष्ट्रीय एकता दिवस",
    "10-31",
    "commemoration",
    "respectful",
  ],
  ["childrens-day", "Children's Day", "बाल दिवस", "11-14", "national", "celebratory"],
  ["constitution-day", "Constitution Day", "संविधान दिवस", "11-26", "national", "respectful"],
  ["christmas", "Christmas", "क्रिसमस", "12-25", "festival", "celebratory"],
];

export const NATIONAL_SOURCE_NAME = "Government of India — fixed observance";

export function nationalCandidates(year: number): OccasionCandidate[] {
  return NATIONAL.map(([slug, name_en, name_hi, mmdd, category, tone]) => ({
    slug,
    category,
    name_hi,
    name_en,
    tone,
    observed_on: `${year}-${mmdd}`,
    scope_state_codes: null,
    scope_region_ids: null,
    source: { name: NATIONAL_SOURCE_NAME, url: null }, // URL left for the human to fill before verifying
  }));
}
