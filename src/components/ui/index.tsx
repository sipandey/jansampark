"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";

// Low-fidelity design system from the wireframes: greyscale + one saffron accent, 48 px minimum targets,
// icons always with text labels.

export const btn =
  "inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-base font-semibold transition-colors disabled:opacity-50";
export const btnPrimary = cn(btn, "bg-[var(--accent)] text-white active:brightness-90");
export const btnSecondary = cn(
  btn,
  "border border-neutral-400 bg-white text-neutral-900 active:bg-neutral-100",
);

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-neutral-200 text-neutral-800",
  approved: "bg-emerald-100 text-emerald-900",
  shared: "bg-emerald-600 text-white",
  skipped: "bg-neutral-100 text-neutral-500 line-through",
  published: "bg-emerald-600 text-white",
};

export function StatusChip({ status }: { status: string }) {
  const { t } = useT();
  return (
    <span
      data-testid="status-chip"
      className={cn(
        "inline-block rounded-full px-3 py-1 text-sm font-medium",
        STATUS_STYLE[status] ?? STATUS_STYLE.draft,
      )}
    >
      {t(`status.${status}` as MessageKey)}
    </span>
  );
}

/** Toast that clears itself; `role=status` so screen readers announce it. */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(id);
  }, [msg]);
  const node = msg ? (
    <div
      role="status"
      data-testid="toast"
      className="fixed inset-x-4 bottom-28 z-50 mx-auto max-w-md rounded-xl bg-neutral-900 px-4 py-3 text-center text-base text-white shadow-lg"
    >
      {msg}
    </div>
  ) : null;
  return { show: setMsg, node };
}
