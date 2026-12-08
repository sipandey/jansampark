// Local sign-in without Clerk (D-036). Prints a one-time device link for a profile, for use with DEV_SKIP_CLERK=1 and
// `pnpm dev`. Defaults to the fictional demo profile from `pnpm db:seed`; pass another profile's English name to pick
// it. Usage: `pnpm dev:link` or `pnpm dev:link "Sunita Devi"`.
import { existsSync } from "node:fs";
import { createDeviceLink } from "../src/core/device-links";
import { createServiceClient } from "../src/lib/db/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const name = process.argv[2] ?? "Rajesh Kumar";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(appUrl))
    throw new Error(`dev:link is for a local dev server only; NEXT_PUBLIC_APP_URL is ${appUrl}`);
  if (process.env.DEV_SKIP_CLERK !== "1")
    console.warn("DEV_SKIP_CLERK is not 1 in .env.local: with Clerk on, the link will end at the Clerk sign-in.");

  const db = createServiceClient();
  const { data: profiles, error } = await db
    .from("profiles")
    .select("id, name_en, created_at")
    .eq("name_en", name)
    .order("created_at")
    .limit(1);
  if (error) throw new Error(error.message);
  const profile = profiles?.[0];
  if (!profile) throw new Error(`no profile named "${name}" (run pnpm db:seed for the demo profiles)`);

  const link = await createDeviceLink(db, { profileId: profile.id, createdBy: null, ttlMinutes: 30 });
  console.log(`Open within 30 minutes, once: ${appUrl}/link/${link.token}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
