// Demo data (M9): for each fictional demo profile, 3 rendered drafts for "today" (computed now, IST) and 2 past posts
// for History (one approved, one shared). Idempotent. Demo data only: fictional profiles, synthetic silhouette photos,
// clearly labelled demo occasions. Usage: `pnpm db:demo` (after `pnpm db:seed`).
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { prepareDrafts } from "../src/core/drafting/prepare";
import { renderRevision } from "../src/core/rendering/service";
import { enqueueJob } from "../src/jobs/queue";
import { addDays, istDate } from "../src/lib/clock";
import { createServiceClient } from "../src/lib/db/service";
import { syntheticPortrait } from "../tests/fixtures/images/synthetic";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const db = createServiceClient();
const CATEGORIES = [
  { slug: "greeting", category: "national", hi: "डेमो शुभकामना", en: "Demo greeting" },
  { slug: "festival", category: "festival", hi: "डेमो त्योहार", en: "Demo festival" },
  { slug: "local", category: "local", hi: "डेमो स्थानीय कार्यक्रम", en: "Demo local event" },
] as const;

async function occasion(day: string, c: (typeof CATEGORIES)[number]) {
  const { data } = await db
    .from("occasions")
    .upsert(
      {
        slug: `demo-${c.slug}-${day}`,
        category: c.category,
        name_hi: c.hi,
        name_en: c.en,
        observed_on: day,
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "Demo (fictional)", url: "https://example.org/demo" }],
      },
      { onConflict: "slug,observed_on" },
    )
    .select("id")
    .single();
  return data!.id;
}

async function ensurePhotos(profileId: string) {
  const { count } = await db
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .eq("status", "approved");
  for (let i = count ?? 0; i < 3; i++) {
    const path = `${profileId}/${randomUUID()}/demo.png`;
    await db.storage
      .from("photos")
      .upload(path, await syntheticPortrait((i % 2) as 0 | 1, 800 + i, 1000), {
        contentType: "image/png",
      });
    await db
      .from("photos")
      .insert({
        profile_id: profileId,
        storage_path: path,
        sha256: `demo-${randomUUID()}`,
        source: "console",
        status: "approved",
        quality: 0.7 + i / 20,
      });
  }
}

async function main() {
  const today = istDate(new Date());
  const { data: profiles } = await db
    .from("profiles")
    .select("id, name_en")
    .in("name_en", ["Rajesh Kumar", "Sunita Devi"]);
  if (!profiles?.length) throw new Error("demo profiles not found; run pnpm db:seed first");
  for (const c of CATEGORIES) await occasion(today, c);
  for (const p of profiles) {
    await ensurePhotos(p.id);
    const res = await prepareDrafts(
      { db, enqueue: (j) => enqueueJob(db, j), ai: null },
      p.id,
      today,
    );
    const { data: posts } = await db
      .from("posts")
      .select("id, current_revision_id")
      .eq("profile_id", p.id)
      .eq("local_date", today);
    for (const post of posts ?? [])
      if (post.current_revision_id) await renderRevision(db, post.current_revision_id);

    // History: two past days, one approved, one shared (approvals and exports through the normal tables).
    const { data: owner } = await db
      .from("profile_members")
      .select("user_id")
      .eq("profile_id", p.id)
      .eq("role", "owner")
      .maybeSingle();
    for (const [i, status] of (["approved", "shared"] as const).entries()) {
      const day = addDays(today, -(i + 1));
      const occId = await occasion(day, CATEGORIES[i]!);
      const { data: exists } = await db
        .from("posts")
        .select("id")
        .eq("profile_id", p.id)
        .eq("occasion_id", occId)
        .maybeSingle();
      if (exists) continue;
      const r = await prepareDrafts({ db, enqueue: (j) => enqueueJob(db, j), ai: null }, p.id, day);
      const { data: past } = await db
        .from("posts")
        .select("id, current_revision_id")
        .eq("profile_id", p.id)
        .eq("local_date", day);
      for (const post of past ?? []) {
        if (!post.current_revision_id || !owner) continue;
        await renderRevision(db, post.current_revision_id);
        await db
          .from("approvals")
          .insert({
            revision_id: post.current_revision_id,
            user_id: owner.user_id,
            channel: "pwa",
            on_behalf: false,
          });
        await db.from("posts").update({ status }).eq("id", post.id);
        if (status === "shared")
          await db
            .from("export_events")
            .insert({
              post_id: post.id,
              revision_id: post.current_revision_id,
              kind: "share_sheet",
              channel: "pwa",
              ok: true,
              client_event_id: `demo-${randomUUID()}`,
              user_id: owner.user_id,
            });
      }
      void r;
    }
    console.log(`${p.name_en}: today's drafts`, res);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
