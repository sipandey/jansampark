import { describe, expect, it } from "vitest";
import { parseConfig } from "@/lib/config";

describe("config (Zod env)", () => {
  it("applies documented defaults from an empty env", () => {
    const c = parseConfig({});
    expect(c.WA_GRAPH_VERSION).toBe("v26.0");
    expect(c.AI_BUDGET_DEFAULT_PAISE).toBe(15000);
    expect(c.DEVICE_LINK_TTL_MIN).toBe(30);
    expect(c.WA_ALLOWED_NUMBERS).toEqual([]);
  });

  it("treats empty strings as unset and parses allowlist", () => {
    const c = parseConfig({ GEMINI_API_KEY: "", WA_ALLOWED_NUMBERS: "9199, 9188 ," });
    expect(c.GEMINI_API_KEY).toBeUndefined();
    expect(c.WA_ALLOWED_NUMBERS).toEqual(["9199", "9188"]);
  });

  it("names invalid variables without leaking their values", () => {
    expect(() => parseConfig({ WA_GRAPH_VERSION: "secret-bad-value" })).toThrow(/WA_GRAPH_VERSION/);
    try {
      parseConfig({ WA_GRAPH_VERSION: "secret-bad-value" });
    } catch (e) {
      expect(String(e)).not.toContain("secret-bad-value");
    }
  });
});
