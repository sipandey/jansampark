import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderRevision } from "@/core/rendering/service";
import { loadTemplateFiles } from "@/core/rendering/spec";
import { syncTemplates } from "@/core/rendering/templates-sync";
import { syntheticPortrait } from "../fixtures/images/synthetic";
import { buildWorld, live, type World } from "./world";

// M3: render service against the hosted dev project: storage upload, hash reuse (FR6), approved-photo rule.
describe.skipIf(!live)("render service (hosted dev project)", () => {
  let w: World;
  let tag: string;
  let occasionId: string;
  let photoId: string;
  let postId: string;
  let r1: string;
  const png = () => syntheticPortrait(0);

  beforeAll(async () => {
    w = await buildWorld({ signIn: [] });
    tag = randomUUID().slice(0, 8);
    // Use a real starter template spec under the test template's id (no change to shared reference rows).
    const warm = loadTemplateFiles(path.join(process.cwd(), "assets", "templates")).find(
      (t) => t.id === "festival-warm-01",
    )!;
    await w.admin
      .from("templates")
      .update({ spec: { ...warm, id: w.templateId } as never })
      .eq("id", w.templateId);
    await w.admin
      .from("profiles")
      .update({ designation_hi: "विधायक", constituency_hi: "लखनऊ मध्य" })
      .eq("id", w.A1);

    const occ = await w.admin
      .from("occasions")
      .insert({
        slug: `it${tag}-render`,
        category: "festival",
        name_hi: "संविधान दिवस",
        name_en: "Constitution Day",
        observed_on: "2099-11-26",
        status: "verified",
        verified_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    occasionId = occ.data!.id;

    const path1 = `${w.A1}/${randomUUID()}/p.png`;
    await w.admin.storage.from("photos").upload(path1, await png(), { contentType: "image/png" });
    photoId = (
      await w.admin
        .from("photos")
        .insert({
          profile_id: w.A1,
          storage_path: path1,
          sha256: `sha-${tag}`,
          source: "console",
          status: "approved",
        })
        .select("id")
        .single()
    ).data!.id;

    const post = await w.admin
      .from("posts")
      .insert({
        profile_id: w.A1,
        kind: "occasion",
        occasion_id: occasionId,
        local_date: "2099-11-26",
      })
      .select("id")
      .single();
    postId = post.data!.id;
    r1 = await mkRevision(1, { headline: "संविधान दिवस की हार्दिक शुभकामनाएं", photo_id: photoId });
  });
  afterAll(async () => {
    await w?.cleanup();
    await w?.admin.from("occasions").delete().like("slug", `it${tag}-%`);
  });

  async function mkRevision(n: number, over: Record<string, unknown> = {}) {
    const { data, error } = await w.admin
      .from("revisions")
      .insert({
        post_id: postId,
        n,
        caption: `caption ${n}`,
        headline: "शीर्षक",
        lang: "hi",
        template_id: w.templateId,
        template_version: 1,
        source: "template",
        ...over,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data!.id;
  }
  const size = async (p: string) => {
    const { data, error } = await w.admin.storage.from("posters").download(p);
    expect(error).toBeNull();
    const m = await sharp(Buffer.from(await data!.arrayBuffer())).metadata();
    return [m.width, m.height, m.format];
  };

  it("renders both formats, uploads PNG and JPEG, and records the hash and a compliance event", async () => {
    const res = await renderRevision(w.admin, r1);
    expect(res.status).toBe("rendered");
    expect(res.posterPaths.square).toBe(`${w.A1}/${r1}/square.png`);
    expect(await size(res.posterPaths.square!)).toEqual([1080, 1080, "png"]);
    expect(await size(res.posterPaths.story!)).toEqual([1080, 1920, "png"]);
    expect(await size(res.posterPaths.square_jpg!)).toEqual([1080, 1080, "jpeg"]);

    const rev = (
      await w.admin
        .from("revisions")
        .select("render_status, render_inputs_hash, poster_paths")
        .eq("id", r1)
        .single()
    ).data!;
    expect(rev).toMatchObject({
      render_status: "done",
      render_inputs_hash: res.hash,
      poster_paths: res.posterPaths,
    });
    const ev = (
      await w.admin.from("compliance_events").select("event, details").eq("revision_id", r1)
    ).data!;
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      event: "rendered",
      details: { template_id: w.templateId, hash: res.hash, ai_label: false },
    });
  });

  it("is idempotent: a second call reuses and does not render again", async () => {
    const again = await renderRevision(w.admin, r1);
    expect(again.status).toBe("reused");
    expect(
      (await w.admin.from("compliance_events").select("id").eq("revision_id", r1)).data,
    ).toHaveLength(1);
  });

  it("FR6: a caption-only revision reuses the parent's poster files without rendering", async () => {
    const r2 = await mkRevision(2, {
      headline: "संविधान दिवस की हार्दिक शुभकामनाएं",
      photo_id: photoId,
      caption: "a different caption",
      parent_revision_id: r1,
      source: "user",
    });
    await w.admin.from("posts").update({ current_revision_id: r2 }).eq("id", postId);
    const parent = (await w.admin.from("revisions").select("poster_paths").eq("id", r1).single())
      .data!;
    const res = await renderRevision(w.admin, r2);
    expect(res.status).toBe("reused_from_parent");
    expect(res.posterPaths).toEqual(parent.poster_paths);
    const rev = (
      await w.admin.from("revisions").select("poster_paths, render_status").eq("id", r2).single()
    ).data!;
    expect(rev).toEqual({ poster_paths: parent.poster_paths, render_status: "done" });
    expect(
      (await w.admin.from("compliance_events").select("id").eq("revision_id", r2)).data,
    ).toEqual([]); // no render event
    expect((await w.admin.storage.from("posters").list(`${w.A1}/${r2}`)).data).toEqual([]); // no new files
  });

  it("a changed headline renders fresh files under the new revision", async () => {
    const r3 = await mkRevision(3, {
      headline: "नया शीर्षक",
      photo_id: photoId,
      parent_revision_id: r1,
      source: "user",
    });
    await w.admin.from("posts").update({ current_revision_id: r3 }).eq("id", postId);
    const res = await renderRevision(w.admin, r3);
    expect(res.status).toBe("rendered");
    expect(res.posterPaths.square).toBe(`${w.A1}/${r3}/square.png`);
    expect(res.hash).not.toBe(
      (await w.admin.from("revisions").select("render_inputs_hash").eq("id", r1).single()).data!
        .render_inputs_hash,
    );
  });

  it("the election label flag produces a different image and is recorded", async () => {
    const r4 = await mkRevision(4, {
      headline: "संविधान दिवस की हार्दिक शुभकामनाएं",
      photo_id: photoId,
      parent_revision_id: r1,
      source: "ai",
      label_ai_generated: true,
    });
    await w.admin.from("posts").update({ current_revision_id: r4 }).eq("id", postId);
    const res = await renderRevision(w.admin, r4);
    expect(res.status).toBe("rendered");
    const ev = (await w.admin.from("compliance_events").select("details").eq("revision_id", r4))
      .data!;
    expect(ev[0]!.details).toMatchObject({ ai_label: true });
  });

  it("only an approved photo of the same profile may be used (hard rule)", async () => {
    const mkPhoto = async (profileId: string, status: "pending" | "retired" | "approved") => {
      const p = `${profileId}/${randomUUID()}/p.png`;
      await w.admin.storage.from("photos").upload(p, await png(), { contentType: "image/png" });
      return (
        await w.admin
          .from("photos")
          .insert({
            profile_id: profileId,
            storage_path: p,
            sha256: `sha-${randomUUID()}`,
            source: "console",
            status,
          })
          .select("id")
          .single()
      ).data!.id;
    };
    for (const [profile, status] of [
      [w.A1, "pending"],
      [w.A1, "retired"],
      [w.A2, "approved"],
    ] as const) {
      const rid = await mkRevision(10 + Math.floor(Math.random() * 1000), {
        photo_id: await mkPhoto(profile, status),
      });
      await expect(
        renderRevision(w.admin, rid),
        `${profile === w.A2 ? "other profile" : status}`,
      ).rejects.toMatchObject({ code: "photo_not_approved" });
      expect(
        (await w.admin.from("revisions").select("render_status").eq("id", rid).single()).data!
          .render_status,
      ).toBe("pending");
    }
  });

  it("fails clearly when the template is not synced", async () => {
    const rid = await mkRevision(2000, { photo_id: photoId });
    await w.admin.from("revisions").update({ render_status: "pending" }).eq("id", rid);
    const spec = (await w.admin.from("templates").select("spec").eq("id", w.templateId).single())
      .data!.spec;
    await w.admin.from("templates").update({ spec: {} }).eq("id", w.templateId);
    await expect(renderRevision(w.admin, rid)).rejects.toThrow();
    await w.admin
      .from("templates")
      .update({ spec: spec as never })
      .eq("id", w.templateId);
    expect(
      (await w.admin.from("revisions").select("render_status").eq("id", rid).single()).data!
        .render_status,
    ).not.toBe("done");
  });
});

describe.skipIf(!live)("templates:sync against the database", () => {
  it("planning against the real table is consistent with syncTemplates (dry check on a throwaway id)", async () => {
    const { svc } = await import("./world");
    const admin = svc();
    const base = loadTemplateFiles(path.join(process.cwd(), "assets", "templates"))[0]!;
    const id = `it-sync-${randomUUID().slice(0, 8)}`;
    const t = { ...base, id };
    try {
      expect((await syncTemplates(admin, [t]))[0]!.type).toBe("insert");
      expect((await syncTemplates(admin, [t]))[0]!.type).toBe("unchanged");
      const changed = { ...t, tone: "solemn" as const };
      expect((await syncTemplates(admin, [changed]))[0]).toMatchObject({ type: "error" });
      expect((await admin.from("templates").select("tone").eq("id", id).single()).data!.tone).toBe(
        t.tone,
      ); // untouched
      expect((await syncTemplates(admin, [{ ...changed, version: t.version + 1 }]))[0]!.type).toBe(
        "update",
      );
      const row = (
        await admin.from("templates").select("version, tone, formats, active").eq("id", id).single()
      ).data!;
      expect(row).toEqual({
        version: t.version + 1,
        tone: "solemn",
        formats: ["square", "story"],
        active: true,
      });
    } finally {
      await admin.from("templates").delete().eq("id", id);
    }
  });
});
