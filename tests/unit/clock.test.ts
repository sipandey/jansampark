import { describe, expect, it } from "vitest";
import { addDays, isIsoDate, istDate } from "@/lib/clock";

describe("IST date helpers (docs/11 'IST boundary')", () => {
  it("uses Asia/Kolkata, not UTC: 18:29Z is still today, 18:31Z is tomorrow in IST", () => {
    expect(istDate(new Date("2026-11-17T18:29:00Z"))).toBe("2026-11-17"); // 23:59 IST
    expect(istDate(new Date("2026-11-17T18:31:00Z"))).toBe("2026-11-18"); // 00:01 IST
  });
  it("adds days across month/year/leap boundaries", () => {
    expect(addDays("2026-12-31", 2)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("validates dates strictly", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("26-1-1")).toBe(false);
  });
});
