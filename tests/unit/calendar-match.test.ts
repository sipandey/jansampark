import { describe, expect, it } from "vitest";
import { matchOccasions, type MatchProfile } from "@/core/calendar/match";
import { occasion } from "./calendar-fixtures";

const lucknow: MatchProfile = {
  region_ids: ["IN-UP-LKO"],
  state_codes: ["UP"],
  occasion_categories: ["festival", "national", "commemoration", "local"],
};
const pune: MatchProfile = {
  region_ids: ["IN-MH-PUN"],
  state_codes: ["MH"],
  occasion_categories: ["festival", "national"],
};
const D = "2026-11-17";
const slugs = (m: ReturnType<typeof matchOccasions>) => m.map((x) => x.occasion.slug);

describe("calendar matching (FR2, docs/09)", () => {
  it("window is D..D+2 inclusive", () => {
    const rows = [
      occasion({ slug: "yesterday", observed_on: "2026-11-16" }),
      occasion({ slug: "d0", observed_on: "2026-11-17" }),
      occasion({ slug: "d2", observed_on: "2026-11-19" }),
      occasion({ slug: "d3", observed_on: "2026-11-20" }),
    ];
    expect(slugs(matchOccasions(lucknow, rows, [], D))).toEqual(["d0", "d2"]);
  });

  it("window crosses month and year boundaries", () => {
    const rows = [
      occasion({ slug: "ny", observed_on: "2027-01-01" }),
      occasion({ slug: "late", observed_on: "2027-01-02" }),
    ];
    expect(slugs(matchOccasions(lucknow, rows, [], "2026-12-31"))).toEqual(["ny", "late"]);
    expect(slugs(matchOccasions(lucknow, rows, [], "2027-01-01"))).toEqual(["ny", "late"]);
    expect(slugs(matchOccasions(lucknow, rows, [], "2027-01-03"))).toEqual([]);
  });

  it("only verified occasions match (AC4): draft, held and retired never do", () => {
    const rows = (["draft", "held", "retired"] as const).map((status) =>
      occasion({ slug: status, status, hold_reason: status === "held" ? "conflict" : null }),
    );
    expect(matchOccasions(lucknow, rows, [], D)).toEqual([]);
    // not even with an explicit include override
    const overrides = rows.map((r) => ({ occasion_id: r.id, include: true }));
    expect(matchOccasions(lucknow, rows, overrides, D)).toEqual([]);
  });

  it("condolence and congratulation are same-day only", () => {
    const profile = { ...lucknow, occasion_categories: ["condolence", "congratulation"] };
    const rows = [
      occasion({ slug: "today", category: "condolence", observed_on: D }),
      occasion({ slug: "tomorrow", category: "condolence", observed_on: "2026-11-18" }),
      occasion({ slug: "cong-tomorrow", category: "congratulation", observed_on: "2026-11-18" }),
    ];
    expect(slugs(matchOccasions(profile, rows, [], D))).toEqual(["today"]);
  });

  it("category must be enabled for the profile", () => {
    const rows = [
      occasion({ slug: "fest", category: "festival" }),
      occasion({ slug: "loc", category: "local" }),
    ];
    expect(slugs(matchOccasions(pune, rows, [], D))).toEqual(["fest"]);
  });

  it("state scope: null is everywhere; a list must intersect (AC4: correct for two districts)", () => {
    const rows = [
      occasion({ slug: "all-india", scope_state_codes: null }),
      occasion({ slug: "up-only", scope_state_codes: ["UP", "DL"] }),
      occasion({ slug: "mh-only", scope_state_codes: ["MH"] }),
    ];
    expect(slugs(matchOccasions(lucknow, rows, [], D))).toEqual(["all-india", "up-only"]);
    expect(slugs(matchOccasions(pune, rows, [], D))).toEqual(["all-india", "mh-only"]);
  });

  it("region scope narrows further; both scopes must pass", () => {
    const rows = [
      occasion({
        slug: "lko-mela",
        category: "local",
        scope_state_codes: ["UP"],
        scope_region_ids: ["IN-UP-LKO"],
      }),
      occasion({
        slug: "noida-mela",
        category: "local",
        scope_state_codes: ["UP"],
        scope_region_ids: ["IN-UP-GBN"],
      }),
      occasion({
        slug: "wrong-state",
        category: "local",
        scope_state_codes: ["MH"],
        scope_region_ids: ["IN-UP-LKO"],
      }),
    ];
    expect(slugs(matchOccasions(lucknow, rows, [], D))).toEqual(["lko-mela"]);
  });

  it("an empty scope list matches nothing (fail safe, never everyone)", () => {
    const rows = [
      occasion({ slug: "bad", scope_state_codes: [] }),
      occasion({ slug: "bad2", scope_region_ids: [] }),
    ];
    expect(matchOccasions(lucknow, rows, [], D)).toEqual([]);
  });

  it("exclude override removes an otherwise matching occasion", () => {
    const o = occasion({ slug: "fest" });
    expect(matchOccasions(lucknow, [o], [{ occasion_id: o.id, include: false }], D)).toEqual([]);
  });

  it("include override adds an out-of-scope occasion, still inside the window, and is audited", () => {
    const outOfScope = occasion({ slug: "mh-fest", scope_state_codes: ["MH"] });
    const outOfWindow = occasion({
      slug: "far",
      scope_state_codes: ["MH"],
      observed_on: "2026-12-25",
    });
    const m = matchOccasions(
      lucknow,
      [outOfScope, outOfWindow],
      [
        { occasion_id: outOfScope.id, include: true },
        { occasion_id: outOfWindow.id, include: true },
      ],
      D,
    );
    expect(slugs(m)).toEqual(["mh-fest"]);
    expect(m[0]!.audit).toMatchObject({
      via_override: true,
      scope_state_codes: ["MH"],
      rule_version: 1,
    });
  });

  it("an include override on an already-matching occasion is not flagged as via_override", () => {
    const o = occasion();
    const m = matchOccasions(lucknow, [o], [{ occasion_id: o.id, include: true }], D);
    expect(m[0]!.audit.via_override).toBe(false);
  });

  it("orders by date then slug and records the rule version", () => {
    const rows = [
      occasion({ slug: "b", observed_on: "2026-11-18", rule_version: 3 }),
      occasion({ slug: "a", observed_on: "2026-11-18" }),
      occasion({ slug: "z", observed_on: "2026-11-17" }),
    ];
    const m = matchOccasions(lucknow, rows, [], D);
    expect(slugs(m)).toEqual(["z", "a", "b"]);
    expect(m[2]!.audit.rule_version).toBe(3);
  });
});
