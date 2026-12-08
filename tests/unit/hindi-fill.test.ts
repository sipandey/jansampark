import { describe, expect, it, vi } from "vitest";
import { hindiOutput } from "@/ai/tasks/hindi";
import { fillHindi } from "@/core/profiles/hindi";

// D-034: the welcome form asks in English only; Hindi poster text is filled from fixed lists, then AI, then English.
const fakeAi = (data: unknown, ok = true) => ({
  runTask: vi.fn(async () => (ok ? { ok: true, data, model: "fake" } : { ok: false, reason: "error" })),
});
const regions = [{ name_en: "Bikaner", name_hi: "बीकानेर" }];

describe("fillHindi (D-034)", () => {
  it("uses the fixed title list and the region's Hindi name; AI only for the name", async () => {
    const ai = fakeAi({ name: "सिद्धार्थ", designation: "", area: "" });
    const hi = await fillHindi(ai as never, {
      profileId: "p",
      name: "Siddharth",
      designation: "M.L.A.",
      area: " bikaner ",
      regions,
    });
    expect(hi).toEqual({ name_hi: "सिद्धार्थ", designation_hi: "विधायक", constituency_hi: "बीकानेर" });
    expect(ai.runTask).toHaveBeenCalledOnce();
    const spec = (ai.runTask.mock.calls[0] as unknown as [{ input: unknown; tier: string }])[0];
    expect(spec.input).toEqual({ name: "Siddharth", designation: "", area: "" });
    expect(spec.tier).toBe("lite");
  });

  it("makes no AI call when everything is known or already in Devanagari", async () => {
    const ai = fakeAi({});
    const hi = await fillHindi(ai as never, {
      profileId: "p",
      name: "रमेश कुमार",
      designation: "MP",
      area: "",
      regions,
    });
    expect(hi).toEqual({ name_hi: "रमेश कुमार", designation_hi: "सांसद", constituency_hi: null });
    expect(ai.runTask).not.toHaveBeenCalled();
  });

  it("keeps the English when AI is off or fails, so sign-up never blocks", async () => {
    const input = { profileId: "p", name: "Siddharth", designation: "Ward member", area: "Nokha" };
    const expected = { name_hi: "Siddharth", designation_hi: "Ward member", constituency_hi: "Nokha" };
    expect(await fillHindi(null, input)).toEqual(expected);
    expect(await fillHindi(fakeAi(null, false) as never, input)).toEqual(expected);
  });

  it("rejects AI output that is not Devanagari (so the client retries, then falls back)", () => {
    expect(hindiOutput.safeParse({ name: "Siddharth", designation: "", area: "" }).success).toBe(false);
    expect(hindiOutput.safeParse({ name: "सिद्धार्थ", designation: "", area: "" }).success).toBe(true);
  });
});
