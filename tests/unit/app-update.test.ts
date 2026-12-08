import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/version/route";
import { AUTO_RELOAD_AFTER_HIDDEN_MS, BUILD_ID, isNewBuild, shouldAutoReload } from "@/lib/build";

// D-033: an installed app notices a newer deployment and reloads without being re-added to the home screen.
describe("app update (D-033)", () => {
  it("flags only a different, real deployment", () => {
    expect(isNewBuild("dpl_a", "dpl_b")).toBe(true);
    expect(isNewBuild("dpl_a", "dpl_a")).toBe(false);
    expect(isNewBuild("dpl_a", null)).toBe(false);
    expect(isNewBuild("dpl_a", "")).toBe(false);
    expect(isNewBuild("dev", "dpl_b")).toBe(false);
    expect(isNewBuild("dpl_a", "dev")).toBe(false);
  });

  it("reloads by itself only after a long time away, so typing is never lost", () => {
    expect(shouldAutoReload(0)).toBe(false);
    expect(shouldAutoReload(30_000)).toBe(false);
    expect(shouldAutoReload(AUTO_RELOAD_AFTER_HIDDEN_MS)).toBe(true);
    expect(shouldAutoReload(Number.POSITIVE_INFINITY)).toBe(true);
  });

  it("GET /api/version returns this build and is never cached", async () => {
    const res = GET();
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ buildId: BUILD_ID });
  });
});
