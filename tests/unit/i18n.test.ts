import { describe, expect, it } from "vitest";
import hi from "@/lib/i18n/hi.json";
import en from "@/lib/i18n/en.json";
import { t } from "@/lib/i18n";

describe("i18n", () => {
  it("hi and en define identical keys", () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
  });
  it("defaults to Hindi", () => {
    expect(t("app.name")).toBe("जनसंपर्क");
    expect(t("app.name", "en")).toBe("Jansampark");
  });
});
