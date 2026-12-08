// D-032 T9: reviewed captions for tithi observances, generated from the observance catalogue
// (src/core/calendar/panchang/observances.ts): one file per named observance and a `vrat` category fallback.
// 👤 Wording needs a human review (docs/progress.md). Significance is phrased as belief ("मान्यता है…").
// Usage: pnpm captions:vrat
import { writeFileSync } from "node:fs";
import path from "node:path";
import { captionFileSchema } from "../src/core/drafting/captions";
import { allObservances, type Observance } from "../src/core/calendar/panchang/observances";

const OUT = path.join(process.cwd(), "assets", "templates", "captions");
const SIGN = "\n\n— {name}";

type Kind = "ekadashi" | "purnima" | "amavasya" | "pitru";
const kindOf = (o: Observance): Kind =>
  o.slug === "sarva-pitru-amavasya"
    ? "pitru"
    : o.slug.endsWith("-ekadashi")
      ? "ekadashi"
      : o.slug.endsWith("-purnima")
        ? "purnima"
        : "amavasya";

const GENERAL: Record<Kind, { hi: [string, string]; en: [string, string] }> = {
  ekadashi: {
    hi: ["श्रद्धा, संयम और भक्ति का व्रत", "आप सभी का जीवन मंगलमय हो"],
    en: ["A day of faith, restraint and devotion", "May your life be filled with blessings"],
  },
  purnima: {
    hi: ["सुख, शांति और समृद्धि की कामना", "आप सभी का जीवन मंगलमय हो"],
    en: ["Wishing peace and prosperity to all", "May your life be filled with blessings"],
  },
  amavasya: {
    hi: ["श्रद्धा, सेवा और दान का दिन", "आप सभी का जीवन मंगलमय हो"],
    en: ["A day of faith, service and charity", "May your life be filled with blessings"],
  },
  pitru: {
    hi: ["पूर्वजों के प्रति कृतज्ञता", "स्मरण और श्रद्धा का दिन"],
    en: ["Gratitude to those before us", "A day of remembrance"],
  },
};

function variants(o: Observance, lang: "hi" | "en", key: string) {
  const k = kindOf(o);
  const about = lang === "hi" ? o.about_hi : o.about_en;
  const [g1, g2] = GENERAL[k][lang];
  const solemn = k === "pitru";
  const wish =
    lang === "hi"
      ? solemn
        ? "{occasion} पर सभी पूर्वजों को श्रद्धापूर्ण नमन।"
        : "{occasion} की आप सभी को हार्दिक शुभकामनाएं।"
      : solemn
        ? "On {occasion}, we remember all our ancestors with reverence."
        : "Warm wishes to all on {occasion}.";
  const bless =
    lang === "hi"
      ? solemn
        ? "उनका आशीर्वाद सदा हम सब पर बना रहे।"
        : "यह पावन दिन आप सभी के जीवन में सुख, शांति और समृद्धि लाए।"
      : solemn
        ? "May their blessings always be with us."
        : "May this sacred day bring happiness, peace and prosperity to all.";
  const v = [
    {
      headline: lang === "hi" ? o.headline_hi : o.headline_en,
      caption: `${wish}\n\n${about}${SIGN}`,
    },
    { headline: g1, caption: `${about}\n\n${wish} ${bless}${SIGN}` },
    { headline: g2, caption: `${wish} ${bless}${SIGN}` },
  ];
  return captionFileSchema.parse({
    variants: v.map((x, i) => ({ id: `${key}-${lang}-${i + 1}`, ...x })),
  });
}

let n = 0;
for (const o of allObservances())
  for (const lang of ["hi", "en"] as const) {
    writeFileSync(
      path.join(OUT, `${o.slug}.${lang}.json`),
      JSON.stringify(variants(o, lang, o.slug), null, 2) + "\n",
    );
    n++;
  }
// Category fallback: a tithi observance without its own file.
const generic: Observance = {
  slug: "vrat",
  name_hi: "",
  name_en: "",
  headline_hi: "श्रद्धा और भक्ति का पावन दिन",
  headline_en: "A sacred day of faith and devotion",
  about_hi: "यह दिन श्रद्धा, संयम और सेवा का संदेश देता है।",
  about_en: "This day carries a message of faith, restraint and service.",
  tone: "respectful",
};
for (const lang of ["hi", "en"] as const) {
  const f = variants({ ...generic, slug: "vrat-ekadashi" }, lang, "vrat");
  writeFileSync(path.join(OUT, `vrat.${lang}.json`), JSON.stringify(f, null, 2) + "\n");
  n++;
}
console.log(`wrote ${n} caption files`);
