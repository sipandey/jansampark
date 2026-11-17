import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";

export type Db = SupabaseClient<Database>;

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** Integration tests run only when the hosted dev project's credentials are present (D-013). */
export const live = Boolean(URL && PUBLISHABLE && SECRET);

const opts = { auth: { persistSession: false, autoRefreshToken: false } } as const;
export const svc = (): Db => createClient<Database>(URL!, SECRET!, opts);
export const anonClient = (): Db => createClient<Database>(URL!, PUBLISHABLE!, opts);

export interface TestUser {
  id: string;
  client: Db; // signed in as this user; RLS applies
  jwt: string;
}

export async function makeUser(admin: Db, label: string): Promise<TestUser> {
  const email = `it-${label}-${randomUUID()}@example.invalid`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  const client = anonClient();
  const { data: session, error: signInErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !session.session) throw new Error(`signIn: ${signInErr?.message}`);
  return { id: data.user.id, client, jwt: session.session.access_token };
}

export interface World {
  admin: Db;
  orgA: string;
  orgB: string;
  A1: string;
  A2: string;
  B1: string;
  templateId: string;
  users: {
    adminA: TestUser; // org_admin, org A
    editorA: TestUser; // org editor, org A (no approval delegation)
    supportA: TestUser; // support, org A
    editorB: TestUser; // org editor, org B
    ownerA1: TestUser; // owner of profile A1
    ownerA2: TestUser; // owner of profile A2 (same org, different profile)
    approverA1: TestUser; // delegated approver of A1
    delegatedA1: TestUser; // profile editor of A1 with can_approve
  };
  newPost(profileId: string): Promise<{ postId: string; revisionId: string }>;
  newRevision(postId: string, n: number): Promise<string>;
  cleanup(): Promise<void>;
}

export async function buildWorld(): Promise<World> {
  const admin = svc();
  const tag = randomUUID().slice(0, 8);
  const created: TestUser[] = [];
  const user = async (label: string) => {
    const u = await makeUser(admin, label);
    created.push(u);
    return u;
  };
  const one = async <T>(q: PromiseLike<{ data: T; error: { message: string } | null }>) => {
    const { data, error } = await q;
    if (error || !data) throw new Error(error?.message ?? "no row");
    return data as NonNullable<T>;
  };

  const orgA = (
    await one(
      admin
        .from("organizations")
        .insert({ name: `it-A-${tag}` })
        .select("id")
        .single(),
    )
  ).id;
  const orgB = (
    await one(
      admin
        .from("organizations")
        .insert({ name: `it-B-${tag}` })
        .select("id")
        .single(),
    )
  ).id;
  const profile = async (org: string, name: string) =>
    (
      await one(
        admin
          .from("profiles")
          .insert({ org_id: org, name_hi: name, name_en: name, region_ids: ["IN-UP-LKO"] })
          .select("id")
          .single(),
      )
    ).id;
  const [A1, A2, B1] = [
    await profile(orgA, `A1-${tag}`),
    await profile(orgA, `A2-${tag}`),
    await profile(orgB, `B1-${tag}`),
  ];

  const users = {
    adminA: await user("adminA"),
    editorA: await user("editorA"),
    supportA: await user("supportA"),
    editorB: await user("editorB"),
    ownerA1: await user("ownerA1"),
    ownerA2: await user("ownerA2"),
    approverA1: await user("approverA1"),
    delegatedA1: await user("delegatedA1"),
  };
  await admin.from("org_members").insert([
    { org_id: orgA, user_id: users.adminA.id, role: "org_admin" },
    { org_id: orgA, user_id: users.editorA.id, role: "editor" },
    { org_id: orgA, user_id: users.supportA.id, role: "support" },
    { org_id: orgB, user_id: users.editorB.id, role: "editor" },
  ]);
  await admin.from("profile_members").insert([
    { profile_id: A1, user_id: users.ownerA1.id, role: "owner", can_approve: true },
    { profile_id: A2, user_id: users.ownerA2.id, role: "owner", can_approve: true },
    { profile_id: A1, user_id: users.approverA1.id, role: "approver", can_approve: true },
    { profile_id: A1, user_id: users.delegatedA1.id, role: "editor", can_approve: true },
  ]);

  const templateId = `it-template-${tag}`;
  await admin
    .from("templates")
    .insert({ id: templateId, categories: ["festival"], tone: "celebratory", spec: {} });

  const newRevision = async (postId: string, n: number) => {
    const rev = await one(
      admin
        .from("revisions")
        .insert({
          post_id: postId,
          n,
          caption: `caption ${n}`,
          headline: `headline ${n}`,
          lang: "hi",
          template_id: templateId,
          template_version: 1,
          source: "template",
        })
        .select("id")
        .single(),
    );
    await one(
      admin
        .from("posts")
        .update({ current_revision_id: rev.id })
        .eq("id", postId)
        .select("id")
        .single(),
    );
    return rev.id;
  };
  const newPost = async (profileId: string) => {
    const post = await one(
      admin
        .from("posts")
        .insert({ profile_id: profileId, kind: "recap", local_date: "2026-11-17" })
        .select("id")
        .single(),
    );
    return { postId: post.id, revisionId: await newRevision(post.id, 1) };
  };

  const cleanup = async () => {
    for (const bucket of ["photos", "posters", "audio"]) {
      for (const p of [A1, A2, B1]) {
        const { data: top } = await admin.storage.from(bucket).list(p);
        const paths: string[] = [];
        for (const f of top ?? []) {
          const { data: inner } = await admin.storage.from(bucket).list(`${p}/${f.name}`);
          if (inner?.length) paths.push(...inner.map((i) => `${p}/${f.name}/${i.name}`));
          else paths.push(`${p}/${f.name}`);
        }
        if (paths.length) await admin.storage.from(bucket).remove(paths);
      }
    }
    // Cascades profiles, posts, revisions... Must succeed: a failure here means profile deletion is broken (0009).
    const { error: delErr } = await admin.from("organizations").delete().in("id", [orgA, orgB]);
    if (delErr) throw new Error(`test cleanup failed: ${delErr.message}`);
    await admin.from("templates").delete().eq("id", templateId);
    await admin.from("jobs").delete().like("key", `it-${tag}-%`);
    for (const u of created) await admin.auth.admin.deleteUser(u.id);
  };

  return { admin, orgA, orgB, A1, A2, B1, templateId, users, newPost, newRevision, cleanup };
}
