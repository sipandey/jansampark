import type { AiClient } from "@/ai/client";
import { toHindi } from "@/ai/tasks/hindi";
import { log } from "@/lib/log";

// D-034: the welcome form asks for details once, in English; the Hindi poster text is filled in here.
// Order: text already in Devanagari is kept; well-known titles and the owner's region names come from fixed lists
// (no AI, always right); the rest is transliterated by AI. If AI is off or fails, the English text is used so the
// profile is still created, and the owner can correct the Hindi in the Profile tab.

const hasDevanagari = (s: string) => /[ऀ-ॿ]/.test(s);
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Common designations, English or Hinglish, keyed by normalised spelling. */
const DESIGNATIONS: Record<string, string> = {
  mp: "सांसद",
  "member of parliament": "सांसद",
  "lok sabha mp": "लोकसभा सांसद",
  "rajya sabha mp": "राज्यसभा सांसद",
  sansad: "सांसद",
  mla: "विधायक",
  "member of legislative assembly": "विधायक",
  vidhayak: "विधायक",
  mlc: "विधान परिषद सदस्य",
  councillor: "पार्षद",
  councilor: "पार्षद",
  corporator: "पार्षद",
  parshad: "पार्षद",
  mayor: "महापौर",
  "deputy mayor": "उप महापौर",
  minister: "मंत्री",
  mantri: "मंत्री",
  "cabinet minister": "कैबिनेट मंत्री",
  "chief minister": "मुख्यमंत्री",
  cm: "मुख्यमंत्री",
  "deputy chief minister": "उपमुख्यमंत्री",
  "minister of state": "राज्य मंत्री",
  sarpanch: "सरपंच",
  pradhan: "प्रधान",
  "gram pradhan": "ग्राम प्रधान",
  "zila pramukh": "जिला प्रमुख",
  "pradhan zila parishad": "जिला प्रमुख",
  "zila parishad member": "जिला परिषद सदस्य",
  "panchayat samiti member": "पंचायत समिति सदस्य",
  chairman: "अध्यक्ष",
  chairperson: "अध्यक्ष",
  president: "अध्यक्ष",
  adhyaksh: "अध्यक्ष",
};

export interface HindiFields {
  name_hi: string;
  designation_hi: string | null;
  constituency_hi: string | null;
}

export async function fillHindi(
  ai: Pick<AiClient, "runTask"> | null,
  input: {
    profileId: string;
    name: string;
    designation?: string | null;
    area?: string | null;
    /** The owner's regions, so a matching area takes the region's reviewed Hindi name. */
    regions?: { name_en: string; name_hi: string }[];
  },
): Promise<HindiFields> {
  const name = input.name.trim();
  const designation = (input.designation ?? "").trim();
  const area = (input.area ?? "").trim();

  const fixed = {
    name: hasDevanagari(name) ? name : null,
    designation: !designation
      ? ""
      : hasDevanagari(designation)
        ? designation
        : (DESIGNATIONS[norm(designation)] ?? null),
    area: !area
      ? ""
      : hasDevanagari(area)
        ? area
        : (input.regions?.find((r) => norm(r.name_en) === norm(area))?.name_hi ?? null),
  };

  let gen: { name: string; designation: string; area: string } | null = null;
  if (ai && (fixed.name === null || fixed.designation === null || fixed.area === null)) {
    const res = await toHindi(ai, {
      profileId: input.profileId,
      name: fixed.name === null ? name : "",
      designation: fixed.designation === null ? designation : "",
      area: fixed.area === null ? area : "",
    });
    if (res.ok) gen = res.data;
    else log.info("hindi fill fell back to English", { reason: res.reason });
  }

  const pick = (f: string | null, g: string | undefined, en: string) => f ?? (g || en);
  const d = pick(fixed.designation, gen?.designation, designation);
  const a = pick(fixed.area, gen?.area, area);
  return {
    name_hi: pick(fixed.name, gen?.name, name),
    designation_hi: d || null,
    constituency_hi: a || null,
  };
}
