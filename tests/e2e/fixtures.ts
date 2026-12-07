import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createDeviceLink, ensureOwnerUser } from "@/core/device-links";
import { renderRevision } from "@/core/rendering/service";
import { createServiceClient } from "@/lib/db/service";
import { istDate } from "@/lib/clock";
import { syntheticPortrait } from "../fixtures/images/synthetic";

// Test world for the browser tests: one organisation, one profile + owner + approved photo + one rendered draft
// per call. Everything is created through the service role and removed by `cleanup`.
export const db = () => createServiceClient();
const created = { orgs: [] as string[], occasions: [] as string[], users: [] as string[] };

export interface E2eWorld {
  orgId: string;
  profileId: string;
  ownerId: string;
  postId: string;
  revisionId: string;
  caption: string;
}

export async function makeWorld(label: string): Promise<E2eWorld> {
  const admin = db();
  const tag = randomUUID().slice(0, 8);
  const org = (
    await admin
      .from("organizations")
      .insert({ name: `e2e-${label}-${tag}` })
      .select("id")
      .single()
  ).data!.id;
  created.orgs.push(org);
  const profileId = (
    await admin
      .from("profiles")
      .insert({
        org_id: org,
        name_hi: "राजेश कुमार",
        name_en: "Rajesh Kumar",
        designation_hi: "विधायक",
        designation_en: "MLA",
        constituency_hi: "लखनऊ मध्य",
        constituency_en: "Lucknow Central",
        region_ids: ["IN-UP-LKO"],
        onboarding_step: "done",
      })
      .select("id")
      .single()
  ).data!.id;
  const ownerId = await ensureOwnerUser(admin, profileId);
  created.users.push(ownerId);

  const photoPath = `${profileId}/${randomUUID()}/p.png`;
  await admin.storage
    .from("photos")
    .upload(photoPath, await syntheticPortrait(0), { contentType: "image/png" });
  const photo = (
    await admin
      .from("photos")
      .insert({
        profile_id: profileId,
        storage_path: photoPath,
        sha256: `e2e-${tag}`,
        source: "console",
        status: "approved",
      })
      .select("id")
      .single()
  ).data!.id;

  const today = istDate(new Date());
  const occasion = (
    await admin
      .from("occasions")
      .insert({
        slug: `e2e${tag}`,
        category: "national",
        name_hi: "संविधान दिवस",
        name_en: "Constitution Day",
        observed_on: today,
        status: "verified",
        verified_at: new Date().toISOString(),
        sources: [{ name: "e2e", url: "https://example.org" }],
      })
      .select("id")
      .single()
  ).data!.id;
  created.occasions.push(occasion);

  const post = (
    await admin
      .from("posts")
      .insert({
        profile_id: profileId,
        kind: "occasion",
        occasion_id: occasion,
        local_date: today,
        rank: 0.8,
      })
      .select("id")
      .single()
  ).data!.id;
  const caption =
    "संविधान दिवस की हार्दिक शुभकामनाएं। आइए, संविधान के मूल्यों का पालन करने का संकल्प लें।\n\n— राजेश कुमार";
  const rev = (
    await admin
      .from("revisions")
      .insert({
        post_id: post,
        n: 1,
        headline: "संविधान दिवस की शुभकामनाएं",
        caption,
        lang: "hi",
        template_id: "national-tricolour-01",
        template_version: 1,
        photo_id: photo,
        source: "template",
      })
      .select("id")
      .single()
  ).data!.id;
  await admin.from("posts").update({ current_revision_id: rev }).eq("id", post);
  await renderRevision(admin, rev);
  return { orgId: org, profileId, ownerId, postId: post, revisionId: rev, caption };
}

/** Sign the owner in through a one-time device link, exactly like a WhatsApp link would (CH5). */
export async function signInOwner(page: Page, world: E2eWorld) {
  const link = await createDeviceLink(db(), {
    profileId: world.profileId,
    createdBy: null,
    ttlMinutes: 30,
  });
  await page.goto(`/link/${link.token}`);
  await expect(page).toHaveURL(/\/app$/);
}

/** navigator.share / clipboard stubs: records calls; `__shareMode` = ok | cancel | fail. */
export async function stubShare(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[]; __shareMode: string };
    w.__shared = [];
    w.__copied = [];
    w.__shareMode = "ok";
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: { files?: File[]; text?: string }) => {
        if (w.__shareMode === "cancel") throw new DOMException("cancelled", "AbortError");
        if (w.__shareMode === "fail") throw new Error("share failed");
        w.__shared.push({
          files: (data.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })),
          text: data.text,
        });
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => void w.__copied.push(t) },
    });
  });
}

export async function cleanup() {
  const admin = db();
  for (const org of created.orgs) {
    const { data: profiles } = await admin.from("profiles").select("id").eq("org_id", org);
    for (const p of profiles ?? []) {
      const { data: owners } = await admin
        .from("profile_members")
        .select("user_id")
        .eq("profile_id", p.id)
        .eq("role", "owner");
      for (const o of owners ?? [])
        if (!created.users.includes(o.user_id)) created.users.push(o.user_id); // owners made by device links

      for (const bucket of ["photos", "posters"] as const) {
        const { data: top } = await admin.storage.from(bucket).list(p.id);
        const paths: string[] = [];
        for (const f of top ?? []) {
          const { data: inner } = await admin.storage.from(bucket).list(`${p.id}/${f.name}`);
          if (inner?.length) paths.push(...inner.map((i) => `${p.id}/${f.name}/${i.name}`));
          else paths.push(`${p.id}/${f.name}`);
        }
        if (paths.length) await admin.storage.from(bucket).remove(paths);
      }
      const { data: posts } = await admin.from("posts").select("id").eq("profile_id", p.id);
      const { data: revs } = posts?.length
        ? await admin
            .from("revisions")
            .select("id")
            .in(
              "post_id",
              posts.map((x) => x.id),
            )
        : { data: [] };
      const keys = (revs ?? []).flatMap((r) => [`render:${r.id}`, `compliance:${r.id}`]);
      if (keys.length) await admin.from("jobs").delete().in("key", keys);
      await admin.from("jobs").delete().like("key", `prepare:${p.id}:%`);
      await admin.from("jobs").delete().like("key", `style:${p.id}:%`);
      const { data: photos } = await admin.from("photos").select("id").eq("profile_id", p.id);
      for (const ph of photos ?? [])
        await admin
          .from("jobs")
          .delete()
          .in("key", [`tag:${ph.id}`, `cutout:${ph.id}`]);
    }
    const { error } = await admin.from("organizations").delete().eq("id", org);
    if (error) throw new Error(`e2e cleanup: ${error.message}`);
  }
  if (created.occasions.length) await admin.from("occasions").delete().in("id", created.occasions);
  for (const u of created.users) await admin.auth.admin.deleteUser(u);
}

// ---------- consultant console ----------

export async function makeOrg(label: string): Promise<string> {
  const { data } = await db()
    .from("organizations")
    .insert({ name: `e2e-${label}-${randomUUID().slice(0, 8)}` })
    .select("id")
    .single();
  created.orgs.push(data!.id);
  return data!.id;
}

export interface Staff {
  id: string;
  email: string;
  password: string;
}

/** A staff user with a password (only tests use passwords; real staff sign in by email OTP). */
export async function makeStaff(
  orgId: string,
  role: "org_admin" | "editor" | "approver" | "support",
): Promise<Staff> {
  const admin = db();
  const email = `e2e-${role}-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  created.users.push(data.user.id);
  await admin.from("org_members").insert({ org_id: orgId, user_id: data.user.id, role });
  return { id: data.user.id, email, password };
}

/** Sign in with a password in Node and hand the resulting Supabase session cookies to the browser context. */
export async function signInStaff(
  context: BrowserContext,
  staff: Staff,
  baseURL = "http://localhost:3100",
) {
  let captured: { name: string; value: string }[] = [];
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: (list) => void (captured = list.map(({ name, value }) => ({ name, value }))),
      },
    },
  );
  for (let attempt = 0; ; attempt++) {
    const { error } = await client.auth.signInWithPassword({
      email: staff.email,
      password: staff.password,
    });
    if (!error) break;
    if (attempt < 8 && /rate limit/i.test(error.message))
      await new Promise((r) => setTimeout(r, 15_000));
    else throw new Error(`staff sign-in: ${error.message}`);
  }
  for (let i = 0; i < 20 && !captured.length; i++) await new Promise((r) => setTimeout(r, 100));
  if (!captured.length) throw new Error("no session cookies were produced");
  await context.addCookies(captured.map((c) => ({ name: c.name, value: c.value, url: baseURL })));
}
