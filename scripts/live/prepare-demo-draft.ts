// LIVE-TEST HELPER (human-run): gives the demo profile "Rajesh Kumar" a WhatsApp number and one rendered draft for
// today, so that sending "आज" to the test number returns a card. Usage:
//   pnpm tsx scripts/live/prepare-demo-draft.ts +91XXXXXXXXXX
// Writes demo data only (fictional profile, synthetic silhouette photo, a clearly labelled demo occasion).
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { prepareDrafts } from "../../src/core/drafting/prepare";
import { renderRevision } from "../../src/core/rendering/service";
import { enqueueJob } from "../../src/jobs/queue";
import { istDate } from "../../src/lib/clock";
import { createServiceClient } from "../../src/lib/db/service";
import { syntheticPortrait } from "../../tests/fixtures/images/synthetic";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const phone = process.argv[2];
  if (!phone || !/^\+[1-9][0-9]{7,14}$/.test(phone))
    throw new Error("usage: prepare-demo-draft.ts +91XXXXXXXXXX");
  const db = createServiceClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id")
    .eq("name_en", "Rajesh Kumar")
    .limit(1)
    .single();
  if (!profile) throw new Error("demo profile not found; run pnpm db:seed");
  await db.from("profiles").update({ whatsapp_e164: phone }).eq("id", profile.id);

  const { count } = await db
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profile.id)
    .eq("status", "approved");
  if (!count) {
    const path = `${profile.id}/${randomUUID()}/demo.png`;
    await db.storage
      .from("photos")
      .upload(path, await syntheticPortrait(0), { contentType: "image/png" });
    await db
      .from("photos")
      .insert({
        profile_id: profile.id,
        storage_path: path,
        sha256: `demo-${randomUUID()}`,
        source: "console",
        status: "approved",
        quality: 0.8,
      });
  }

  const today = istDate(new Date());
  const slug = `demo-live-test-${today}`;
  await db
    .from("occasions")
    .upsert(
      {
        slug,
        category: "national",
        name_hi: "डेमो पोस्ट",
        name_en: "Demo post",
        observed_on: today,
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "Demo (fictional)", url: "https://example.org/demo" }],
      },
      { onConflict: "slug,observed_on" },
    );
  const res = await prepareDrafts(
    { db, enqueue: (j) => enqueueJob(db, j), ai: null },
    profile.id,
    today,
  );
  const { data: posts } = await db
    .from("posts")
    .select("current_revision_id")
    .eq("profile_id", profile.id)
    .eq("local_date", today);
  for (const p of posts ?? [])
    if (p.current_revision_id) await renderRevision(db, p.current_revision_id);
  console.log(`demo draft ready for ${today}`, res);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
