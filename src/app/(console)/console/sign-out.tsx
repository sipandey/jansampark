"use client";
import { UserButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { createBrowserDb } from "@/lib/db/browser";
import { ct } from "@/lib/i18n/console";

/** Browser client built from the public env baked into the page (never the secret key). */
export function SignOutButton({ clerk = false }: { clerk?: boolean }) {
  const router = useRouter();
  if (clerk)
    return (
      <div className="mt-4 flex items-center gap-3 px-2">
        <UserButton />
        <span className="text-sm text-neutral-600">{ct("settings.account")}</span>
      </div>
    );
  return (
    <button
      className="mt-4 min-h-12 rounded-lg border border-neutral-400 px-4 text-base font-medium"
      onClick={async () => {
        await createBrowserDb(
          process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
        ).auth.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      {ct("settings.signOut")}
    </button>
  );
}
