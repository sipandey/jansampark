import { describe, expect, it } from "vitest";
import { holdPatch, isMaterialChange, retirePatch, verifyPatch } from "@/core/calendar/status";
import { CalendarError } from "@/core/calendar/types";
import { occasion } from "./calendar-fixtures";

const now = new Date("2026-11-17T00:00:00Z");

describe("occasion status machine (docs/09)", () => {
  it("verify needs at least one source with a URL", () => {
    const noUrl = occasion({ status: "draft", sources: [{ name: "GoI — fixed observance" }] });
    expect(() => verifyPatch(noUrl, "u1", now)).toThrow(CalendarError);
    expect(() => verifyPatch(occasion({ status: "draft", sources: [] }), "u1", now)).toThrow(
      /source/i,
    );
    const ok = verifyPatch(occasion({ status: "draft" }), "u1", now);
    expect(ok).toMatchObject({ status: "verified", verified_by: "u1", hold_reason: null });
    expect(ok.verified_at).toBe(now.toISOString());
  });

  it("held -> verified is allowed and clears the hold reason", () => {
    const p = verifyPatch(occasion({ status: "held", hold_reason: "conflict" }), "u1", now);
    expect(p).toMatchObject({ status: "verified", hold_reason: null });
  });

  it("cannot verify a retired or already verified occasion", () => {
    expect(() => verifyPatch(occasion({ status: "retired" }), "u", now)).toThrow(/retired/i);
    expect(() => verifyPatch(occasion({ status: "verified" }), "u", now)).toThrow(/already/i);
  });

  it("hold needs a reason, clears verification, and bumps rule_version only from verified", () => {
    expect(() => holdPatch(occasion(), "  ")).toThrow(/reason/i);
    const fromVerified = holdPatch(
      occasion({ status: "verified", rule_version: 2 }),
      " two sources disagree ",
    );
    expect(fromVerified).toMatchObject({
      status: "held",
      hold_reason: "two sources disagree",
      verified_at: null,
      rule_version: 3,
    });
    const fromDraft = holdPatch(occasion({ status: "draft" }), "check");
    expect(fromDraft.rule_version).toBeUndefined();
    expect(() => holdPatch(occasion({ status: "retired" }), "x")).toThrow(/retired/i);
  });

  it("retire is terminal", () => {
    expect(retirePatch(occasion({ status: "held" })).status).toBe("retired");
    expect(() => retirePatch(occasion({ status: "retired" }))).toThrow(/already/i);
  });

  it("date or scope changes are material; names, tone and re-ordered scope are not", () => {
    const o = occasion({ scope_state_codes: ["UP", "DL"], scope_region_ids: null });
    expect(isMaterialChange(o, { observed_on: "2026-11-18" })).toBe(true);
    expect(isMaterialChange(o, { observed_on: o.observed_on })).toBe(false);
    expect(isMaterialChange(o, { scope_state_codes: ["UP"] })).toBe(true);
    expect(isMaterialChange(o, { scope_state_codes: ["DL", "UP"] })).toBe(false);
    expect(isMaterialChange(o, { scope_region_ids: ["IN-UP-LKO"] })).toBe(true);
    expect(isMaterialChange(o, {})).toBe(false);
  });
});
