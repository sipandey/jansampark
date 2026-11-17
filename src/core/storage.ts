import type { Db } from "@/lib/db/service";

/** Private buckets are only ever served through short-lived signed URLs created after an access check (docs/03). */
export const SIGNED_URL_TTL_SECONDS = 600; // <= 10 minutes

export async function signedUrl(
  db: Db,
  bucket: "posters" | "photos",
  path: string,
  ttl = SIGNED_URL_TTL_SECONDS,
): Promise<string | null> {
  const { data, error } = await db.storage
    .from(bucket)
    .createSignedUrl(path, Math.min(ttl, SIGNED_URL_TTL_SECONDS));
  return error || !data ? null : data.signedUrl;
}

export async function signedUrls(
  db: Db,
  bucket: "posters" | "photos",
  paths: string[],
  ttl = SIGNED_URL_TTL_SECONDS,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(paths)];
  if (!unique.length) return out;
  const { data } = await db.storage
    .from(bucket)
    .createSignedUrls(unique, Math.min(ttl, SIGNED_URL_TTL_SECONDS));
  for (const r of data ?? []) if (r.path && r.signedUrl) out.set(r.path, r.signedUrl);
  return out;
}
