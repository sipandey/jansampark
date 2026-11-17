// Idempotent demo seed (docs/10 M1): "Demo Consultancy", 2 fictional profiles in different districts,
// 1 editor, 1 support user, 1 org admin, and owner users. Uses the service role against .env.local's project.
// Demo data only: names are fictional. Staff sign in with email OTP; owners via device link.
import { existsSync } from "node:fs";
import { importCandidates } from "../src/core/calendar/service";
import { nationalCandidates } from "../src/core/calendar/national";
import { ensureOwnerUser } from "../src/core/device-links";
import { createServiceClient } from "../src/lib/db/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const db = createServiceClient();

// Pilot-region seed for the human to confirm; ids may be replaced by official LGD codes (docs/09).
const REGIONS = [
  { id: "IN-UP-LKO", name_hi: "लखनऊ", name_en: "Lucknow", state_code: "UP" },
  {
    id: "IN-UP-GBN",
    name_hi: "नोएडा (गौतम बुद्ध नगर)",
    name_en: "Noida (Gautam Buddh Nagar)",
    state_code: "UP",
  },
  { id: "IN-HR-GGN", name_hi: "गुरुग्राम", name_en: "Gurugram", state_code: "HR" },
  { id: "IN-DL-NDL", name_hi: "नई दिल्ली", name_en: "New Delhi", state_code: "DL" },
  { id: "IN-MH-PUN", name_hi: "पुणे", name_en: "Pune", state_code: "MH" },
];

const STAFF = [
  { email: "demo-admin@example.invalid", role: "org_admin" },
  { email: "demo-editor@example.invalid", role: "editor" },
  { email: "demo-support@example.invalid", role: "support" },
] as const;

const PROFILES = [
  {
    name_hi: "राजेश कुमार",
    name_en: "Rajesh Kumar",
    designation_hi: "विधायक",
    designation_en: "MLA",
    constituency_hi: "लखनऊ मध्य",
    constituency_en: "Lucknow Central",
    region_ids: ["IN-UP-LKO"],
  },
  {
    name_hi: "सुनीता देवी",
    name_en: "Sunita Devi",
    designation_hi: "पार्षद",
    designation_en: "Councillor",
    constituency_hi: "कोथरूड वार्ड",
    constituency_en: "Kothrud Ward",
    region_ids: ["IN-MH-PUN"],
  },
];

async function userId(email: string): Promise<string> {
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  const found = data.users.find((u) => u.email === email);
  if (found) return found.id;
  const { data: created, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error || !created.user) throw new Error(`createUser ${email}: ${error?.message}`);
  return created.user.id;
}

async function main() {
  await db.from("regions").upsert(REGIONS);

  let { data: org } = await db
    .from("organizations")
    .select("id")
    .eq("name", "Demo Consultancy")
    .maybeSingle();
  if (!org) {
    const { data, error } = await db
      .from("organizations")
      .insert({ name: "Demo Consultancy" })
      .select("id")
      .single();
    if (error) throw error;
    org = data;
  }

  const adminIds: Record<string, string> = {};
  for (const s of STAFF) {
    const id = await userId(s.email);
    adminIds[s.role] = id;
    await db.from("org_members").upsert({ org_id: org.id, user_id: id, role: s.role });
  }

  // Fixed-date national observances for this and next year. Demo-only shortcut: marked verified by the
  // seed admin so the fictional org has drafts to show. Real data goes through `pnpm calendar:import`
  // as drafts, verified by a human with a source URL (docs/09). Lunar festivals are never seeded.
  const year = new Date().getUTCFullYear();
  const candidates = [...nationalCandidates(year), ...nationalCandidates(year + 1)];
  await importCandidates(db, candidates);
  await db
    .from("occasions")
    .update({
      status: "verified",
      verified_by: adminIds.org_admin!,
      verified_at: new Date().toISOString(),
    })
    .in(
      "slug",
      candidates.map((c) => c.slug),
    )
    .eq("status", "draft");

  for (const p of PROFILES) {
    let { data: profile } = await db
      .from("profiles")
      .select("id")
      .eq("org_id", org.id)
      .eq("name_en", p.name_en)
      .maybeSingle();
    if (!profile) {
      const { data, error } = await db
        .from("profiles")
        .insert({ org_id: org.id, ...p })
        .select("id")
        .single();
      if (error) throw error;
      profile = data;
    }
    await ensureOwnerUser(db, profile.id);
  }
  console.log("Seeded: Demo Consultancy, 2 profiles, 3 staff users, 2 owner users.");
}

main().catch((e) => {
  console.error("seed failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
