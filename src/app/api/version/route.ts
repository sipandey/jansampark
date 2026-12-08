import { BUILD_ID } from "@/lib/build";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/version — the deployment now serving this domain (D-033). The installed app compares it with its own
// BUILD_ID when it comes back to the screen. Public: it reveals only a deployment id.
export function GET() {
  return Response.json({ buildId: BUILD_ID }, { headers: { "cache-control": "no-store, max-age=0" } });
}
