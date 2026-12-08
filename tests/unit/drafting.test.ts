import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AiClient } from "@/ai/client";
import {
  chooseVariant,
  fillTemplate,
  loadCaptionSet,
  captionFileSchema,
  PLACEHOLDERS,
} from "@/core/drafting/captions";
import { choosePhoto } from "@/core/drafting/photos";
import { BRIEF_CAP, CATEGORY_WEIGHTS, fallbackRank, rankCandidates } from "@/core/drafting/rank";
import { chooseTemplate, type TemplateRow } from "@/core/drafting/templates";
import { NATIONAL } from "@/core/calendar/national";
import { allObservances } from "@/core/calendar/panchang/observances";
import { loadTemplateFiles } from "@/core/rendering/spec";
import { dailyPlanDue, istMinutes } from "@/jobs/schedule";
import { retryDelayMinutes, MAX_ATTEMPTS } from "@/jobs/runner";
import { monthStartIst } from "@/ai/client";
import { estimatePaise } from "@/ai/pricing";
import { jsonReply } from "../fixtures/gemini/fake";
import type { RankCandidate } from "@/ai/tasks/rank";

const ASSETS = path.join(process.cwd(), "assets");
const CAPTIONS = path.join(ASSETS, "templates", "captions");
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe("reviewed template captions (docs/06)", () => {
  const files = readdirSync(CAPTIONS).filter((f) => f.endsWith(".json"));

  it("exist in hi and en for every seeded occasion and every category", () => {
    const keys = [
      ...NATIONAL.map((n) => n[0]),
      "festival",
      "national",
      "commemoration",
      "local",
      "condolence",
      "congratulation",
      "vrat",
      ...allObservances().map((o) => o.slug), // D-032: one reviewed file per tithi observance
    ];
    for (const k of keys)
      for (const l of ["hi", "en"]) expect(files, `${k}.${l}`).toContain(`${k}.${l}.json`);
    expect(files).toHaveLength(keys.length * 2);
  });

  it.each(files)(
    "%s is valid: 3-5 variants, headline <= 40 chars, known placeholders only, unique ids",
    (f) => {
      const parsed = captionFileSchema.parse(
        JSON.parse(readFileSync(path.join(CAPTIONS, f), "utf8")),
      );
      const key = f.replace(/\.(hi|en)\.json$/, "");
      const lang = f.includes(".hi.") ? "hi" : "en";
      expect(new Set(parsed.variants.map((v) => v.id)).size).toBe(parsed.variants.length);
      for (const v of parsed.variants) {
        expect(v.id.startsWith(`${key}-${lang}-`)).toBe(true);
        const used = [...(v.headline + v.caption).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
        for (const p of used) expect(PLACEHOLDERS as readonly string[]).toContain(p);
        expect(v.caption).toContain("{name}"); // signed off with the representative's name
        if (lang === "hi") expect(v.caption).toMatch(/[ऀ-ॿ]/);
      }
    },
  );

  it("solemn and respectful files carry no emoji (and none of the files do)", () => {
    for (const f of files)
      expect(EMOJI.test(readFileSync(path.join(CAPTIONS, f), "utf8")), f).toBe(false);
  });

  it("never name a party, claim an achievement or make a promise (guardrail words)", () => {
    const banned =
      /\b(BJP|INC|Congress|AAP|SP|BSP|vote|election|promise|will build)\b|वोट|चुनाव|वादा|पार्टी/i;
    for (const f of files)
      expect(banned.test(readFileSync(path.join(CAPTIONS, f), "utf8")), f).toBe(false);
  });

  it("falls back from occasion slug to category, and fails clearly when neither exists", () => {
    expect(loadCaptionSet("republic-day", "national", "hi").source).toBe("occasion");
    const fb = loadCaptionSet("some-local-mela", "local", "hi");
    expect(fb).toMatchObject({ source: "category", key: "local" });
    expect(() => loadCaptionSet("x", "unknown-category", "hi")).toThrow(/no caption file/);
  });

  it("fills placeholders and tidies empty ones", () => {
    expect(
      fillTemplate("{occasion} पर शुभकामनाएं\n\n— {name}", {
        occasion: "संविधान दिवस",
        name: "राजेश कुमार",
      }),
    ).toBe("संविधान दिवस पर शुभकामनाएं\n\n— राजेश कुमार");
    expect(fillTemplate("Hello {designation} , {name}", { name: "A" })).toBe("Hello, A");
  });

  it("chooseVariant avoids recently used variants, is deterministic, and restarts when all are used", () => {
    const set = loadCaptionSet("republic-day", "national", "en").variants;
    const used = new Set([set[0]!.id, set[1]!.id]);
    for (const seed of ["a", "b", "c", "d"])
      expect(chooseVariant(set, used, seed).id).toBe(set[2]!.id);
    expect(chooseVariant(set, new Set(), "seed").id).toBe(chooseVariant(set, new Set(), "seed").id);
    expect(set.map((v) => v.id)).toContain(
      chooseVariant(set, new Set(set.map((v) => v.id)), "x").id,
    );
  });
});

describe("template choice", () => {
  const rows: TemplateRow[] = loadTemplateFiles(path.join(ASSETS, "templates")).map((t) => ({
    id: t.id,
    version: t.version,
    spec: t,
    active: true,
    background_ai_generated: t.backgroundAiGenerated,
  }));
  const pick = (category: string, tone = "celebratory", seed = "s", slug = "x") =>
    chooseTemplate(rows, { slug, category, tone }, seed)?.id;

  it("matches by category and never picks a recap-only template for an occasion", () => {
    expect(pick("condolence", "solemn")).toBe("condolence-01");
    expect(pick("national")).toBe("national-tricolour-01");
    expect(pick("commemoration", "respectful")).toBe("commemoration-portrait-01");
    expect(pick("congratulation")).toBe("congratulation-01");
    for (let i = 0; i < 20; i++)
      expect(pick("local", "celebratory", `seed${i}`)).toBe("local-event-01"); // never recap-cover-01
  });

  it("is deterministic per seed but varies between seeds for festivals", () => {
    expect(pick("festival", "celebratory", "same")).toBe(pick("festival", "celebratory", "same"));
    const seen = new Set(
      Array.from({ length: 30 }, (_, i) => pick("festival", "celebratory", `s${i}`)),
    );
    expect([...seen].sort()).toEqual(["festival-light-01", "festival-warm-01"]);
  });

  it("an occasion-slug match beats a category match; inactive and unparseable specs are ignored", () => {
    const special: TemplateRow = {
      id: "diwali-special",
      version: 1,
      active: true,
      background_ai_generated: false,
      spec: {
        ...(rows[0]!.spec as object),
        id: "diwali-special",
        occasionSlugs: ["diwali"],
        categories: ["festival"],
      },
    };
    expect(
      chooseTemplate(
        [...rows, special],
        { slug: "diwali", category: "festival", tone: "celebratory" },
        "z",
      )?.id,
    ).toBe("diwali-special");
    expect(
      chooseTemplate(
        [{ ...special, active: false }],
        { slug: "diwali", category: "festival", tone: "celebratory" },
        "z",
      ),
    ).toBeNull();
    expect(
      chooseTemplate(
        [{ ...special, spec: {} }],
        { slug: "diwali", category: "festival", tone: "celebratory" },
        "z",
      ),
    ).toBeNull();
  });
});

describe("photo choice (code, not AI)", () => {
  const p = (id: string, tags: Record<string, unknown> = {}, quality: number | null = 0.5) => ({
    id,
    tags,
    quality,
    created_at: "2026-01-01",
  });

  it("prefers category fit, then quality, then least recently used", () => {
    const trad = p("trad", { attire: "traditional", mood: "celebratory" }, 0.4);
    const formal = p("formal", { attire: "formal", mood: "solemn", event_type: "portrait" }, 0.4);
    const plain = p("plain", {}, 0.9);
    expect(choosePhoto([plain, formal, trad], "festival", new Map())?.id).toBe("trad");
    expect(choosePhoto([plain, formal, trad], "condolence", new Map())?.id).toBe("formal");
    expect(choosePhoto([p("lo", {}, 0.3), p("hi", {}, 0.8)], "local", new Map())?.id).toBe("hi");
    expect(choosePhoto([p("a"), p("b")], "local", new Map([["a", "2026-05-01"]]))?.id).toBe("b"); // a was used
    expect(
      choosePhoto(
        [p("a"), p("b")],
        "local",
        new Map([
          ["a", "2026-05-01"],
          ["b", "2026-06-01"],
        ]),
      )?.id,
    ).toBe("a");
  });

  it("penalises photos with known issues and returns null when there are none", () => {
    expect(
      choosePhoto([p("blurry", { issues: ["blurry"] }, 0.9), p("ok", {}, 0.6)], "local", new Map())
        ?.id,
    ).toBe("ok");
    expect(choosePhoto([], "local", new Map())).toBeNull();
  });
});

describe("ranking (AI1 with fallback)", () => {
  const cand = (id: string, category: string): RankCandidate => ({
    id,
    name: id,
    category,
    scope_state_codes: null,
    scope_region_ids: null,
    tone: "celebratory",
    days_until: 0,
  });
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";
  const C = "00000000-0000-4000-8000-00000000000c";
  const stub = (res: unknown) =>
    ({
      calls: 0,
      runTask: async function () {
        (this as { calls: number }).calls++;
        return res;
      },
    }) as unknown as AiClient & { calls: number };
  const base = {
    profileId: "p",
    profile: { designation: "", constituency: "", regions: [], languages: [], categories: [] },
    recent: [],
  };

  it("fallback weights follow docs/06: local > condolence > national > festival > commemoration", () => {
    const r = fallbackRank([cand(A, "commemoration"), cand(B, "local"), cand(C, "festival")]);
    expect(r.map((x) => x.occasionId)).toEqual([B, C, A]);
    expect(CATEGORY_WEIGHTS.local).toBeGreaterThan(CATEGORY_WEIGHTS.condolence!);
    expect(BRIEF_CAP).toBe(5);
  });

  it("skips the paid call for one candidate or when there is no AI", async () => {
    const ai = stub({ ok: true, data: { items: [] }, model: "m" });
    expect((await rankCandidates({ ...base, ai, candidates: [cand(A, "local")] })).source).toBe(
      "fallback",
    );
    expect(ai.calls).toBe(0);
    expect(
      (
        await rankCandidates({
          ...base,
          ai: null,
          candidates: [cand(A, "local"), cand(B, "festival")],
        })
      ).source,
    ).toBe("fallback");
  });

  it("uses AI scores, drops invented occasions, and keeps omitted ones at their fallback score", async () => {
    const ai = stub({
      ok: true,
      model: "m",
      data: {
        items: [
          {
            occasionId: "00000000-0000-4000-8000-00000000dead",
            score: 1,
            include: true,
            reason: "invented",
          },
          { occasionId: C, score: 0.99, include: true, reason: "x" },
          { occasionId: B, score: 0.1, include: false, reason: "out of scope" },
        ],
      },
    });
    const r = await rankCandidates({
      ...base,
      ai,
      candidates: [cand(A, "local"), cand(B, "festival"), cand(C, "commemoration")],
    });
    expect(r.source).toBe("ai");
    expect(r.ranked.map((x) => x.occasionId)).toEqual(
      [C, A, B].sort(
        (x, y) =>
          r.ranked.find((q) => q.occasionId === y)!.score -
          r.ranked.find((q) => q.occasionId === x)!.score,
      ),
    );
    expect(r.ranked.find((x) => x.occasionId === B)).toMatchObject({ include: false, via: "ai" });
    expect(r.ranked.find((x) => x.occasionId === A)).toMatchObject({
      via: "fallback",
      include: true,
    }); // omitted by the model
    expect(r.ranked.some((x) => x.occasionId.endsWith("dead"))).toBe(false);
  });

  it("falls back when the AI fails for any reason", async () => {
    for (const reason of ["budget", "invalid", "error"]) {
      const r = await rankCandidates({
        ...base,
        ai: stub({ ok: false, reason }),
        candidates: [cand(A, "local"), cand(B, "festival")],
      });
      expect(r).toMatchObject({ source: "fallback", reason });
    }
  });
});

describe("scheduling in IST (docs/11 'IST boundary')", () => {
  it("daily plan is due from 03:30 IST on, for the IST date", () => {
    expect(dailyPlanDue(new Date("2026-11-17T18:29:00Z"))).toBe("2026-11-17"); // 23:59 IST
    expect(dailyPlanDue(new Date("2026-11-17T18:31:00Z"))).toBeNull(); // 00:01 IST on the 18th: not yet
    expect(dailyPlanDue(new Date("2026-11-17T21:59:00Z"))).toBeNull(); // 03:29 IST
    expect(dailyPlanDue(new Date("2026-11-17T22:00:00Z"))).toBe("2026-11-18"); // 03:30 IST
    expect(istMinutes(new Date("2026-11-17T18:30:00Z"))).toBe(0);
  });
});

describe("retry backoff (docs/02)", () => {
  it("1 m, 5 m, 25 m, 2 h, then give up after 5 attempts", () => {
    expect([1, 2, 3, 4].map(retryDelayMinutes)).toEqual([1, 5, 25, 120]);
    expect(MAX_ATTEMPTS).toBe(5);
  });
});

describe("AI budget helpers", () => {
  it("the budget month starts at 00:00 IST on the 1st", () => {
    expect(monthStartIst(new Date("2026-11-17T10:00:00Z"))).toBe("2026-10-31T18:30:00.000Z");
    expect(monthStartIst(new Date("2026-11-30T19:00:00Z"))).toBe("2026-11-30T18:30:00.000Z"); // 00:30 IST on Dec 1
  });
  it("estimates cost in paise, at least 1", () => {
    expect(estimatePaise("lite", 1, 1)).toBe(1);
    expect(estimatePaise("text", 1_000_000, 0)).toBeGreaterThan(
      estimatePaise("lite", 1_000_000, 0),
    );
  });
  it("fixtures build valid replies", () => {
    expect(JSON.parse((jsonReply({ a: 1 }) as { text: string }).text)).toEqual({ a: 1 });
  });
});
