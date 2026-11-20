import { redirect } from "next/navigation";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import { ct } from "@/lib/i18n/console";

export const dynamic = "force-dynamic";

// Console settings: who is signed in and which organisation(s) they belong to. Profile settings live on each profile.
export default async function ConsoleSettings() {
  const db = await createCookieClient();
  const { data: auth } = await sessionUser();
  const user = auth.user;
  if (!user) redirect("/login"); // the layout redirects too, but pages render in parallel with it
  const { data: memberships } = await db
    .from("org_members")
    .select("role, organizations(name)")
    .eq("user_id", user.id);
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-2xl font-bold text-[var(--accent)]">{ct("settings.title")}</h1>
      <p className="mt-6 text-sm text-neutral-600">{ct("settings.signedIn")}</p>
      <p className="text-lg font-semibold" data-testid="me">
        {auth.user?.email}
      </p>
      <h2 className="mt-8 text-lg font-bold">{ct("settings.org")}</h2>
      <ul className="mt-2 flex flex-col gap-1">
        {(memberships ?? []).map((m, i) => (
          <li key={i}>
            {(m.organizations as unknown as { name: string } | null)?.name} · {m.role}
          </li>
        ))}
      </ul>
    </main>
  );
}
