"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import { CheckCircleIcon, HourglassIcon, ShareIcon } from "./icons";

// Stitch design system: navy primary, amber accent, 52 px targets, icons always with text labels.

export { btn, btnPrimary, btnSecondary } from "./styles";

// Status pills: always icon + text, never colour alone. Marigold = waiting on you, green = done (D-035).
const STATUS_STYLE: Record<string, string> = {
  draft: "border-[#f5c98a] bg-[var(--soft)] text-[var(--on-soft)]",
  approved: "border-green-300 bg-green-50 text-green-800",
  shared: "border-[#c5cdeb] bg-[var(--accent-soft)] text-[var(--accent)]",
  skipped: "border-stone-300 bg-stone-100 text-stone-500 line-through",
  published: "border-[#c5cdeb] bg-[var(--accent-soft)] text-[var(--accent)]",
};
const STATUS_ICON: Record<string, () => React.JSX.Element> = {
  draft: () => <HourglassIcon size={14} />,
  approved: () => <CheckCircleIcon size={14} />,
  shared: () => <ShareIcon size={14} />,
  skipped: () => <HourglassIcon size={14} />,
  published: () => <ShareIcon size={14} />,
};

export function StatusChip({ status }: { status: string }) {
  const { t } = useT();
  const Icon = STATUS_ICON[status] ?? STATUS_ICON.draft!;
  return (
    <span
      data-testid="status-chip"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold",
        STATUS_STYLE[status] ?? STATUS_STYLE.draft,
      )}
    >
      <Icon />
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
      className="fixed inset-x-4 bottom-28 z-50 mx-auto max-w-md rounded-xl bg-stone-900 px-4 py-3 text-center text-base text-white shadow-lg"
    >
      {msg}
    </div>
  ) : null;
  return { show: setMsg, node };
}
