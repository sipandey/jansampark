import { clerkEnabled, ensureBridged } from "@/lib/auth/clerk";
import { redirect } from "next/navigation";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import RetryButton from "./retry-button";

export const dynamic = "force-dynamic";

// Admin: failed jobs with a retry action (docs/10 M4). Support and org_admin only.
export default async function AdminJobsPage() {
  const db = await createCookieClient();
  const { data: auth } = await sessionUser();
  await ensureBridged(Boolean(auth.user));
  if (!auth.user) redirect(clerkEnabled() ? "/sign-in" : "/login");
  const { data: roles } = await db.from("org_members").select("role").eq("user_id", auth.user.id);
  if (!(roles ?? []).some((r) => r.role === "org_admin" || r.role === "support")) {
    return <main className="p-8 text-lg">No access.</main>;
  }
  const { data: jobs } = await createServiceClient()
    .from("jobs")
    .select("id, type, key, attempts, last_error, finished_at")
    .eq("status", "failed")
    .order("id", { ascending: false })
    .limit(100);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="mb-4 text-2xl font-bold text-[var(--accent)]">Failed jobs</h1>
      {!jobs?.length ? (
        <p>No failed jobs.</p>
      ) : (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr>
              {["Type", "Key", "Attempts", "Error", ""].map((h) => (
                <th key={h} className="border-b px-2 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className="align-top">
                <td className="border-b px-2 py-2">{j.type}</td>
                <td className="border-b px-2 py-2 break-all">{j.key}</td>
                <td className="border-b px-2 py-2">{j.attempts}</td>
                <td className="border-b px-2 py-2 break-words">{j.last_error}</td>
                <td className="border-b px-2 py-2">
                  <RetryButton id={j.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
