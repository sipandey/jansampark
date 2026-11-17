import { describe, expect, it } from "vitest";
import { tagOutput } from "@/ai/tasks/tag";
import { styleOutput } from "@/ai/tasks/style";
import { choosePhoto } from "@/core/drafting/photos";
import { thumbPath, extFor } from "@/core/photos/ingest";
import { fallbackQuality } from "@/core/photos/tagging";
import {
  advanceStep,
  e164Check,
  memberInvite,
  missingForDone,
  profileCreate,
  profilePatch,
  stepIndex,
  styleSamples,
} from "./console-helpers";
import { ct } from "@/lib/i18n/console";

describe("photo matching with AI4 tags (FR9)", () => {
  const photo = (id: string, tags: Record<string, unknown>, quality = 0.7) => ({
    id,
    tags,
    quality,
    created_at: "2026-01-01",
  });
  const festive = photo("festive", {
    tagged: true,
    attire: "traditional",
    mood: "celebratory",
    setting: "stage",
    event_type: "festival",
    subject_is_prominent: true,
    people_count: 1,
  });
  const formal = photo("formal", {
    tagged: true,
    attire: "formal",
    mood: "solemn",
    setting: "office",
    event_type: "portrait",
    subject_is_prominent: true,
    people_count: 1,
  });
  const crowd = photo(
    "crowd",
    {
      tagged: true,
      attire: "casual",
      mood: "neutral",
      setting: "outdoor",
      event_type: "rally",
      subject_is_prominent: false,
      people_count: 30,
    },
    0.95,
  );

  it("a festival draft and a condolence draft pick different photos from the same library", () => {
    const library = [crowd, formal, festive];
    expect(choosePhoto(library, "festival", new Map())?.id).toBe("festive");
    expect(choosePhoto(library, "condolence", new Map())?.id).toBe("formal");
    expect(choosePhoto(library, "commemoration", new Map())?.id).toBe("formal");
    expect(choosePhoto(library, "national", new Map())?.id).toBe("festive"); // celebratory + prominent beats a casual crowd
  });

  it("a clearly visible leader beats a higher-quality crowd shot", () => {
    expect(
      choosePhoto(
        [crowd, photo("lead", { tagged: true, subject_is_prominent: true }, 0.4)],
        "local",
        new Map(),
      )?.id,
    ).toBe("lead");
  });

  it("untagged photos still work (quality, then least recently used)", () => {
    expect(choosePhoto([photo("a", {}, 0.4), photo("b", {}, 0.9)], "festival", new Map())?.id).toBe(
      "b",
    );
  });
});

describe("AI4 / AI5 output schemas", () => {
  const tag = {
    people_count: 1,
    subject_is_prominent: true,
    attire: "formal",
    setting: "office",
    event_type: "portrait",
    mood: "solemn",
    quality: 0.8,
    issues: [],
  };
  it("accepts a valid tag and rejects out-of-range or unknown values", () => {
    expect(tagOutput.safeParse(tag).success).toBe(true);
    expect(tagOutput.safeParse({ ...tag, quality: 1.5 }).success).toBe(false);
    expect(tagOutput.safeParse({ ...tag, attire: "uniform" }).success).toBe(false);
    expect(tagOutput.safeParse({ ...tag, issues: ["blurry", "nsfw"] }).success).toBe(false);
    expect(tagOutput.safeParse({ ...tag, who: "a named person" }).success).toBe(true); // extra keys are ignored, never stored (parsed object only)
    expect("who" in tagOutput.parse({ ...tag, who: "x" })).toBe(false);
  });
  it("style output is constrained", () => {
    const style = {
      formality: "warm",
      script: "devanagari",
      uses_honorifics: true,
      signature_phrases: ["जय हिंद"],
      avoid: [],
      avg_caption_chars: 220,
      emoji_level: "none",
    };
    expect(styleOutput.safeParse(style).success).toBe(true);
    expect(styleOutput.safeParse({ ...style, emoji_level: "lots" }).success).toBe(false);
  });
  it("fallback quality from resolution", () => {
    expect([
      fallbackQuality(400, 400),
      fallbackQuality(1000, 800),
      fallbackQuality(3000, 2000),
      fallbackQuality(null, null),
    ]).toEqual([0.3, 0.5, 0.6, 0.3]);
  });
  it("thumbnail and extension helpers", () => {
    expect(thumbPath("p/1/original.png")).toBe("p/1/thumb.jpg");
    expect([extFor("image/png"), extFor("image/webp"), extFor("image/jpeg"), extFor(null)]).toEqual(
      ["png", "webp", "jpg", "jpg"],
    );
  });
});

describe("onboarding input rules (FR1)", () => {
  it("phone numbers must be international E.164", () => {
    for (const ok of ["+919876543210", "+14155552671"]) expect(e164Check(ok), ok).toBe(true);
    for (const bad of ["9876543210", "+0123456789", "+91 98765 43210", "+91", "919876543210"])
      expect(e164Check(bad), bad).toBe(false);
  });
  it("create needs both names; brief time is HH:MM; defaults are Hindi and 06:30", () => {
    expect(profileCreate.safeParse({ name_hi: "राजेश", name_en: "Rajesh" }).data).toMatchObject({
      primary_lang: "hi",
      brief_time: "06:30",
      region_ids: [],
    });
    expect(profileCreate.safeParse({ name_hi: "", name_en: "x" }).success).toBe(false);
    expect(
      profileCreate.safeParse({ name_hi: "a", name_en: "b", brief_time: "25:00" }).success,
    ).toBe(false);
    expect(
      profileCreate.safeParse({ name_hi: "a", name_en: "b", brief_time: "6:30" }).success,
    ).toBe(false);
  });
  it("patch is partial, validates election dates and number format", () => {
    expect(profilePatch.safeParse({}).success).toBe(true);
    expect(
      profilePatch.safeParse({ election_mode_from: "2027-02-01", election_mode_to: "2027-01-01" })
        .success,
    ).toBe(false);
    expect(profilePatch.safeParse({ whatsapp_e164: "98765" }).success).toBe(false);
    expect(profilePatch.safeParse({ region_ids: [] }).success).toBe(false);
    expect(profilePatch.safeParse({ step: "nonsense" }).success).toBe(false);
  });
  it("the resumable step only moves forward", () => {
    expect(advanceStep("basics", "regions")).toBe("regions");
    expect(advanceStep("style", "basics")).toBe("style");
    expect(advanceStep("review", "review")).toBe("review");
    expect(stepIndex("done")).toBeGreaterThan(stepIndex("review"));
  });
  it("lists what is missing before a profile can be marked done", () => {
    const ok = {
      name_hi: "a",
      name_en: "b",
      region_ids: ["IN-UP-LKO"],
      brief_time: "06:30",
      caption_langs: ["hi"],
      primary_lang: "hi",
    };
    expect(missingForDone(ok)).toEqual([]);
    expect(missingForDone({ ...ok, region_ids: [], name_en: " " })).toEqual([
      "name_en",
      "region_ids",
    ]);
    expect(missingForDone({ ...ok, caption_langs: ["en"] })).toEqual(["caption_langs"]);
  });
  it("member invites and style samples are validated", () => {
    expect(
      memberInvite.safeParse({ email: " Aide@Example.COM ", role: "editor" }).data,
    ).toMatchObject({ email: "aide@example.com", canApprove: false });
    expect(memberInvite.safeParse({ email: "nope", role: "editor" }).success).toBe(false);
    expect(memberInvite.safeParse({ email: "a@b.co", role: "owner" }).success).toBe(false);
    expect(styleSamples.safeParse({ samples: [] }).success).toBe(false);
    expect(styleSamples.safeParse({ samples: ["short"] }).success).toBe(false);
    expect(
      styleSamples.safeParse({ samples: Array(21).fill("a long enough sample post") }).success,
    ).toBe(false);
  });
  it("console copy interpolates", () => {
    expect(ct("home.runPlanDone", { n: 3 })).toContain("3");
    expect(ct("photos.quality", { q: "0.80" })).toBe("Quality 0.80");
  });
});

describe("weekly style refresh schedule (IST)", () => {
  it("ISO week keys and Mondays", async () => {
    const { isoWeekKey, istWeekday } = await import("@/jobs/schedule");
    expect(isoWeekKey(new Date("2026-11-17T06:00:00Z"))).toBe("2026-W47"); // Tuesday
    expect(isoWeekKey(new Date("2027-01-03T06:00:00Z"))).toBe("2026-W53"); // belongs to the previous ISO year
    expect(isoWeekKey(new Date("2024-12-30T06:00:00Z"))).toBe("2025-W01");
    expect(istWeekday(new Date("2026-11-16T05:00:00Z"))).toBe(1); // Monday
    expect(istWeekday(new Date("2026-11-15T19:00:00Z"))).toBe(1); // 00:30 IST on Monday while still Sunday in UTC
    expect(istWeekday(new Date("2026-11-22T10:00:00Z"))).toBe(7); // Sunday
  });
});
