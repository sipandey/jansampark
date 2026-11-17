import { describe, expect, it } from "vitest";
import { parseCsv, parseOccasionCsv } from "@/core/calendar/csv";
import { planImport } from "@/core/calendar/import";
import { nationalCandidates, NATIONAL } from "@/core/calendar/national";
import { occasion } from "./calendar-fixtures";

const HEADER =
  "slug,category,name_hi,name_en,observed_on,scope_state_codes,scope_region_ids,tone,source_name,source_url";
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n");
const line = (
  date: string,
  source = "Panchang A",
  url = "https://example.org/a",
  slug = "makar-sankranti",
) => `${slug},festival,मकर संक्रांति,Makar Sankranti,${date},UP|DL,,celebratory,${source},${url}`;

describe("CSV parsing", () => {
  it("handles quotes, embedded commas/newlines, CRLF and BOM", () => {
    expect(parseCsv('﻿a,"b,c","d ""q"""\r\n1,2,3\r\n')).toEqual([
      ["a", "b,c", 'd "q"'],
      ["1", "2", "3"],
    ]);
    expect(parseCsv('x,"line1\nline2"\n')).toEqual([["x", "line1\nline2"]]);
  });

  it("parses the documented format, pipe lists and Devanagari", () => {
    const { candidates, errors } = parseOccasionCsv(csv(line("2027-01-14")));
    expect(errors).toEqual([]);
    expect(candidates[0]).toMatchObject({
      slug: "makar-sankranti",
      name_hi: "मकर संक्रांति",
      observed_on: "2027-01-14",
      scope_state_codes: ["UP", "DL"],
      scope_region_ids: null,
      tone: "celebratory",
      source: { name: "Panchang A", url: "https://example.org/a" },
    });
  });

  it("reports row errors with line numbers (bad date, missing source, bad header)", () => {
    const bad = parseOccasionCsv(
      csv(
        line("2027-02-30"),
        line("2027-01-14", "", "https://x.org"),
        line("2027-01-14", "S", "not-a-url"),
      ),
    );
    expect(bad.errors.map((e) => e.line)).toEqual([2, 3, 4]);
    expect(parseOccasionCsv("slug,foo\nx,y").errors[0]!.message).toMatch(/header/);
  });
});

describe("import planning (AC4: conflict → held)", () => {
  const cands = (text: string) => parseOccasionCsv(csv(...text.split("\n"))).candidates;

  it("creates draft rows with the source attached", () => {
    const plan = planImport([], cands(line("2027-01-14")));
    expect(plan.actions).toHaveLength(1);
    expect(plan.actions[0]).toMatchObject({
      type: "insert",
      row: { status: "draft", observed_on: "2027-01-14", rule_version: 1 },
    });
    expect(plan.summary).toMatchObject({ inserted: 1, held: 0 });
  });

  it("re-importing the same file changes nothing (idempotent)", () => {
    const first = planImport([], cands(line("2027-01-14")));
    const inserted = first.actions[0] as Extract<
      (typeof first.actions)[number],
      { type: "insert" }
    >;
    const existing = [occasion({ ...inserted.row })];
    const again = planImport(existing, cands(line("2027-01-14")));
    expect(again.actions).toEqual([]);
    expect(again.summary.unchanged).toBe(1);
  });

  it("a second source with the same date is added as corroboration without holding", () => {
    const existing = [
      occasion({ slug: "makar-sankranti", observed_on: "2027-01-14", status: "verified" }),
    ];
    const plan = planImport(
      existing,
      cands(line("2027-01-14", "Panchang B", "https://example.org/b")),
    );
    expect(plan.actions).toHaveLength(1);
    const a = plan.actions[0]!;
    expect(a).toMatchObject({ type: "update", skipDrafts: false });
    if (a.type === "update") {
      expect(a.patch.status).toBe("verified");
      expect(a.patch.sources).toHaveLength(2);
    }
  });

  it("a different date for the same slug and year holds BOTH rows and skips drafts of the verified one", () => {
    const verified = occasion({
      slug: "makar-sankranti",
      observed_on: "2027-01-14",
      status: "verified",
      rule_version: 1,
    });
    const plan = planImport(
      [verified],
      cands(line("2027-01-15", "Panchang B", "https://example.org/b")),
    );
    const insert = plan.actions.find((a) => a.type === "insert")!;
    const update = plan.actions.find((a) => a.type === "update")!;
    expect(insert).toMatchObject({ row: { status: "held", observed_on: "2027-01-15" } });
    expect(update).toMatchObject({
      id: verified.id,
      skipDrafts: true,
      patch: { status: "held", rule_version: 2 },
    });
    for (const a of plan.actions) {
      const r = a.type === "insert" ? a.row : a.patch;
      expect(r.hold_reason).toMatch(/^conflicting dates: 2027-01-14 .* vs 2027-01-15 /);
    }
    expect(plan.summary.held).toBe(2);
  });

  it("re-running a conflicting import is a no-op once both rows are held (idempotent)", () => {
    const first = planImport(
      [],
      cands(`${line("2027-01-14", "A")}\n${line("2027-01-15", "B", "https://example.org/b")}`),
    );
    const existing = first.actions.map((a) =>
      occasion({ ...(a as Extract<typeof a, { type: "insert" }>).row }),
    );
    const again = planImport(
      existing,
      cands(`${line("2027-01-14", "A")}\n${line("2027-01-15", "B", "https://example.org/b")}`),
    );
    expect(again.actions).toEqual([]);
  });

  it("two disagreeing lines in one file hold each other", () => {
    const plan = planImport(
      [],
      cands(`${line("2027-01-14", "A")}\n${line("2027-01-15", "B", "https://example.org/b")}`),
    );
    expect(plan.actions).toHaveLength(2);
    expect(plan.actions.every((a) => a.type === "insert" && a.row.status === "held")).toBe(true);
  });

  it("different years never conflict", () => {
    const existing = [occasion({ slug: "makar-sankranti", observed_on: "2026-01-14" })];
    const plan = planImport(existing, cands(line("2027-01-15")));
    expect(plan.actions).toHaveLength(1);
    expect(plan.actions[0]).toMatchObject({ type: "insert", row: { status: "draft" } });
  });

  it("a retired date is never resurrected, and does not count as a conflict", () => {
    const retired = occasion({
      slug: "makar-sankranti",
      observed_on: "2027-01-15",
      status: "retired",
    });
    const good = occasion({
      slug: "makar-sankranti",
      observed_on: "2027-01-14",
      status: "verified",
    });
    const plan = planImport(
      [retired, good],
      cands(line("2027-01-15", "B", "https://example.org/b")),
    );
    expect(plan.actions).toEqual([]);
    expect(plan.summary.skippedRetired).toBe(1);
  });

  it("only draft rows get their content refreshed; verified content is left alone", () => {
    const draft = occasion({
      slug: "makar-sankranti",
      observed_on: "2027-01-14",
      status: "draft",
      name_en: "Old",
      scope_state_codes: null,
    });
    const plan = planImport([draft], cands(line("2027-01-14")));
    const a = plan.actions[0]!;
    expect(a.type === "update" && a.patch.name_en).toBe("Makar Sankranti");
    const verified = occasion({
      slug: "makar-sankranti",
      observed_on: "2027-01-14",
      status: "verified",
      name_en: "Reviewed name",
    });
    const p2 = planImport([verified], cands(line("2027-01-14", "B", "https://example.org/b")));
    const u = p2.actions[0]!;
    expect(u.type === "update" && u.patch.name_en).toBe("Reviewed name");
  });
});

describe("fixed-date national observances seed", () => {
  it("covers the 16 documented days as draft candidates with no source URL, and no lunar festivals", () => {
    const rows = nationalCandidates(2027);
    expect(rows).toHaveLength(16);
    expect(rows.map((r) => r.slug)).toContain("constitution-day");
    expect(rows.find((r) => r.slug === "republic-day")).toMatchObject({
      observed_on: "2027-01-26",
      name_hi: "गणतंत्र दिवस",
    });
    expect(rows.every((r) => r.source.url === null && r.scope_state_codes === null)).toBe(true);
    const slugs = NATIONAL.map((n) => n[0]);
    for (const lunar of [
      "diwali",
      "holi",
      "eid",
      "dussehra",
      "makar-sankranti",
      "raksha-bandhan",
    ]) {
      expect(slugs).not.toContain(lunar);
    }
  });
});
