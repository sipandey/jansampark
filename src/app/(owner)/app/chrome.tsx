"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { ClockIcon, HomeIcon, ImageIcon, UserIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";

const NAV: { href: string; key: MessageKey; Icon: () => React.JSX.Element }[] = [
  { href: "/app", key: "nav.today", Icon: HomeIcon },
  { href: "/app/history", key: "nav.history", Icon: ClockIcon },
  { href: "/app/photos", key: "nav.photos", Icon: ImageIcon },
  { href: "/app/settings", key: "nav.profile", Icon: UserIcon },
];

/** Bottom navigation on the main screens only; the post screens have their own sticky action bar. */
export function BottomNav() {
  const path = usePathname();
  const { t } = useT();
  // The recap flow has its own sticky action bar too: with the nav on top of it, "create" could not be tapped.
  if (
    path.startsWith("/app/post/") ||
    path.startsWith("/app/setup") ||
    path.startsWith("/app/new") ||
    path.startsWith("/app/recap")
  )
    return null;
  return (
    <nav
      aria-label="main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#efece5] bg-white px-2 pt-1.5 pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-md">
        {NAV.map((n) => {
          const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
          return (
            <li key={n.href} className="flex-1">
              <Link
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm",
                  active ? "font-bold text-[var(--accent)]" : "text-[var(--muted)]",
                )}
              >
                {/* D-035: the active tab also gets a pill behind its icon, so it never depends on colour alone. */}
                <span
                  className={cn(
                    "flex h-8 w-14 items-center justify-center rounded-full",
                    active && "bg-[var(--accent-soft)]",
                  )}
                >
                  <n.Icon />
                </span>
                {t(n.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Staff with several profiles switch here (FR11). The choice is a cookie read by the server. */
export function ProfileSwitcher({
  profiles,
  current,
}: {
  profiles: { id: string; name: string }[];
  current: string;
}) {
  const router = useRouter();
  const { t } = useT();
  return (
    <label className="sticky top-0 z-30 flex items-center gap-2 border-b border-[#efece5] bg-white px-4 py-2 text-sm">
      <span className="text-stone-500">{t("profile.switch")}</span>
      <select
        className="h-12 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-base"
        value={current}
        onChange={(e) => {
          document.cookie = `js_profile=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
      >
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
