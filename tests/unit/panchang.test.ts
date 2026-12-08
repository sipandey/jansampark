import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planImport } from "@/core/calendar/import";
import { panchangCandidates, STATE_REF } from "@/core/calendar/panchang";
import { istDateOf, lunarMonths } from "@/core/calendar/panchang/astro";
import { allObservances } from "@/core/calendar/panchang/observances";
import { captionFileSchema } from "@/core/drafting/captions";
import { chooseTemplate } from "@/core/drafting/templates";
import { loadTemplateFiles } from "@/core/rendering/spec";
import { occasion } from "./calendar-fixtures";

// D-032: the computed tithi calendar. Reference dates are published panchang dates for New Delhi, entered by hand as
// regression fixtures; the engine must reproduce them from astronomy alone. They never feed the calendar itself.

const y2025 = panchangCandidates({ from: "2025-01-01", to: "2025-12-31" }, ["DL"]);
const on = (slug: string, list = y2025) => list.filter((c) => c.slug === slug);

describe("tithi astronomy (D-032 T1/T2)", () => {
  it("finds the 2026 adhik masa (Adhik Jyeshtha, 17 May to 15 Jun 2026) and none in 2025", () => {
    const months = lunarMonths(new Date("2025-01-01"), new Date("2026-12-31"));
    const adhik = months.filter((m) => m.adhik);
    expect(adhik).toHaveLength(1);
    expect(adhik[0]!.month).toBe(2); // Jyeshtha
    expect(istDateOf(adhik[0]!.start)).toBe("2026-05-17");
    expect(istDateOf(adhik[0]!.end)).toBe("2026-06-15");
    expect(months.some((m) => m.kshaya)).toBe(false);
  });
});

describe("observance days (D-032 T3)", () => {
  it.each([
    ["nirjala-ekadashi", "2025-06-06"],
    ["devshayani-ekadashi", "2025-07-06"],
    ["utpanna-ekadashi", "2025-11-15"],
    ["mokshada-ekadashi", "2025-12-01"],
    ["buddha-purnima", "2025-05-12"],
    ["guru-purnima", "2025-07-10"],
    ["kartik-purnima", "2025-11-05"],
    ["mauni-amavasya", "2025-01-29"],
    ["hariyali-amavasya", "2025-07-24"],
    ["sarva-pitru-amavasya", "2025-09-21"],
  ])("%s 2025 falls on %s", (slug, date) => {
    expect(on(slug).map((c) => c.observed_on)).toEqual([date]);
  });

  it("Sharad Purnima follows the night rule: the night of 6 Oct 2025, though that sunrise is still Chaturdashi", () => {
    expect(on("sharad-purnima")[0]!.observed_on).toBe("2025-10-06");
  });

  it("holds a day traditions disagree on, naming the other day (Devuthani 2025: 1 or 2 Nov)", () => {
    const d = on("devuthani-ekadashi")[0]!;
    expect(d.hold_reason).toMatch(/2025-11-01/);
    expect(d.observed_on).toBe("2025-11-02");
  });

  it("names Ekadashis by lunar fortnight: 24 in a normal year, Padmini and Parama only in an adhik year", () => {
    const ek = y2025.filter((c) => c.slug.endsWith("-ekadashi"));
    expect(new Set(ek.map((c) => c.slug)).size).toBeGreaterThanOrEqual(24);
    expect(on("padmini-ekadashi")).toEqual([]);
    const y2026 = panchangCandidates({ from: "2026-01-01", to: "2026-12-31" }, ["DL"]);
    expect(on("padmini-ekadashi", y2026)).toHaveLength(1);
    expect(on("parama-ekadashi", y2026)).toHaveLength(1);
  });

  it("is the vrat category with explicit state scope, verified-facts text and a computed source without a URL", () => {
    for (const c of y2025) {
      expect(c.category).toBe("vrat");
      expect(c.scope_state_codes).toEqual(["DL"]);
      expect(c.source.url).toBeNull(); // a human adds the panchang URL when verifying (D-008)
      expect(c.caption_facts.about_hi).toBeTruthy();
    }
  });

  it("splits states that observe on different days, and keeps Hariyali Amavasya to north India", () => {
    const four = panchangCandidates({ from: "2026-07-01", to: "2026-12-31" }, [
      "UP",
      "DL",
      "HR",
      "MH",
    ]);
    const yogini = four.filter((c) => c.slug === "yogini-ekadashi");
    expect(yogini.map((c) => [c.observed_on, c.scope_state_codes])).toEqual([
      ["2026-07-10", ["DL", "HR", "MH"]],
      ["2026-07-11", ["UP"]],
    ]);
    expect(four.find((c) => c.slug === "hariyali-amavasya")!.scope_state_codes).toEqual([
      "DL",
      "HR",
      "UP",
    ]);
  });

  it("refuses a state with no reference city", () => {
    expect(() => panchangCandidates({ from: "2026-01-01", to: "2026-01-31" }, ["ZZ"])).toThrow(
      /ZZ/,
    );
    expect(STATE_REF.UP).toBeTruthy();
  });
});

describe("importing computed rows (D-032 T5)", () => {
  const cand = (date: string, states: string[], over: object = {}) => ({
    slug: "yogini-ekadashi",
    category: "vrat" as const,
    name_hi: "योगिनी एकादशी",
    name_en: "Yogini Ekadashi",
    observed_on: date,
    scope_state_codes: states,
    scope_region_ids: null,
    tone: "respectful" as const,
    source: { name: "Computed panchang", url: null },
    ...over,
  });

  it("states with different days are not a conflict; an overlapping scope with another date is", () => {
    const apart = planImport([], [cand("2026-07-10", ["DL"]), cand("2026-07-11", ["UP"])]);
    expect(apart.summary).toMatchObject({ inserted: 2, held: 0 });
    const clash = planImport(
      [
        occasion({
          slug: "yogini-ekadashi",
          observed_on: "2026-07-11",
          scope_state_codes: ["UP", "DL"],
        }),
      ],
      [cand("2026-07-10", ["DL"])],
    );
    expect(clash.summary.held).toBe(2);
  });

  it("the same Ekadashi in January and December of one year is two occurrences, not a conflict", () => {
    const p = planImport([], [cand("2026-01-03", ["DL"]), cand("2026-12-23", ["DL"])]);
    expect(p.summary.held).toBe(0);
  });

  it("enters a disputed day held with its reason, carries the facts, and re-running changes nothing", () => {
    const facts = { about_hi: "मान्यता है…", about_en: "It is believed…" };
    const first = planImport(
      [],
      [cand("2026-07-10", ["DL"], { hold_reason: "kshaya tithi", caption_facts: facts })],
    );
    const row = first.actions[0]!;
    expect(row.type === "insert" && row.row).toMatchObject({
      status: "held",
      hold_reason: "kshaya tithi",
      caption_facts: facts,
    });
    const existing = occasion({
      ...(row.type === "insert" ? row.row : {}),
      sources: row.type === "insert" ? row.row.sources : [],
      status: "held",
    });
    const again = planImport(
      [existing],
      [cand("2026-07-10", ["DL"], { hold_reason: "kshaya tithi", caption_facts: facts })],
    );
    expect(again.actions).toEqual([]);
  });
});

describe("devotional templates and captions (D-032 T7–T9)", () => {
  const templates = loadTemplateFiles(path.join(process.cwd(), "assets", "templates"));
  const rows = templates.map((t) => ({
    id: t.id,
    version: t.version,
    spec: t,
    active: true,
    background_ai_generated: t.backgroundAiGenerated,
  }));
  const pick = (slug: string, tone = "respectful") =>
    chooseTemplate(rows, { slug, category: "vrat", tone }, "seed")?.id;

  it("picks the design by observance type; an exact slug beats a pattern", () => {
    expect(pick("mokshada-ekadashi")).toBe("vrat-ekadashi-01");
    expect(pick("guru-purnima")).toBe("vrat-purnima-01");
    expect(pick("mauni-amavasya")).toBe("vrat-amavasya-01");
    expect(pick("sarva-pitru-amavasya", "solemn")).toBe("vrat-pitru-01");
  });

  it("every observance has reviewed hi and en captions whose headlines never repeat the name", () => {
    const dir = path.join(process.cwd(), "assets", "templates", "captions");
    for (const o of allObservances())
      for (const lang of ["hi", "en"] as const) {
        const file = path.join(dir, `${o.slug}.${lang}.json`);
        expect(existsSync(file), file).toBe(true);
        const { variants } = captionFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
        const name = lang === "hi" ? o.name_hi : o.name_en;
        for (const v of variants) expect(v.headline).not.toContain(name);
      }
    expect(existsSync(path.join(dir, "vrat.hi.json"))).toBe(true);
  });
});
