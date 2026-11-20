import { describe, expect, it } from "vitest";
import { SHARING_KINDS } from "@/core/exports";
import { briefsDue, timeToMinutes } from "@/jobs/schedule";
import { formatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { briefPayload } from "@/channels/push";

describe("morning brief scheduling (IST)", () => {
  it("parses brief_time and finds profiles whose time has passed", () => {
    expect(timeToMinutes("06:30:00")).toBe(390);
    const profiles = [
      { id: "early", brief_time: "06:30:00" },
      { id: "late", brief_time: "09:00:00" },
    ];
    expect(briefsDue(new Date("2026-11-17T00:58:00Z"), profiles)).toEqual([]); // 06:28 IST
    expect(briefsDue(new Date("2026-11-17T01:00:00Z"), profiles)).toEqual(["early"]); // 06:30 IST
    expect(briefsDue(new Date("2026-11-17T03:30:00Z"), profiles)).toEqual(["early", "late"]); // 09:00 IST
    expect(briefsDue(new Date("2026-11-17T18:29:00Z"), profiles)).toEqual(["early", "late"]); // 23:59 IST
    expect(briefsDue(new Date("2026-11-17T18:31:00Z"), profiles)).toEqual([]); // 00:01 IST: a new day
  });
});

describe("push payload (CH2)", () => {
  it("is a count and a link only, with a per-day tag so repeats replace", () => {
    expect(briefPayload(3, "2026-11-17")).toEqual({
      title: "जनसंपर्क",
      body: "आज के लिए 3 पोस्ट तैयार हैं",
      url: "/app?from=push",
      tag: "brief-2026-11-17",
    });
  });
});

describe("exports and sharing (AC3, D-007)", () => {
  it("only a real share or the user's own report makes a post shared", () => {
    expect([...SHARING_KINDS].sort()).toEqual(["share_sheet", "user_marked_shared"]);
  });
});

describe("owner UI helpers", () => {
  it("interpolates variables in both languages", () => {
    expect(t("brief.ready", "hi", { n: 3 })).toContain("3");
    expect(t("brief.ready", "en", { n: 3 })).toBe("Posts ready today: 3");
    expect(t("setup.notifBody", "en", { time: "06:30" })).toBe(
      "Get your posts at 06:30 every morning.",
    );
  });
  it("formats IST dates", () => {
    expect(formatDate("2026-11-17", "en", { day: "numeric", month: "long", year: "numeric" })).toBe(
      "17 November 2026",
    );
    expect(formatDate("2026-11-17", "hi")).toContain("नवंबर");
  });
});
