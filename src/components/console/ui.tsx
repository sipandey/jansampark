"use client";
import { cn } from "@/lib/utils";

export const field = "h-12 w-full rounded-lg border border-neutral-300 px-3 text-base";
export const primaryBtn =
  "inline-flex min-h-12 items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-base font-semibold text-white disabled:opacity-50";
export const secondaryBtn =
  "inline-flex min-h-12 items-center justify-center rounded-lg border border-neutral-400 bg-white px-5 text-base font-medium text-neutral-900 disabled:opacity-50";

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold text-neutral-800">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-neutral-600">{hint}</span>}
    </label>
  );
}

const CHIP: Record<string, string> = {
  draft: "bg-neutral-200 text-neutral-800",
  approved: "bg-emerald-100 text-emerald-900",
  shared: "bg-emerald-600 text-white",
  skipped: "bg-neutral-100 text-neutral-500 line-through",
  verified: "bg-emerald-100 text-emerald-900",
  held: "bg-orange-100 text-orange-900",
};
export const Chip = ({
  children,
  tone = "draft",
}: {
  children: React.ReactNode;
  tone?: string;
}) => (
  <span
    className={cn(
      "inline-block rounded-full px-3 py-1 text-sm font-medium",
      CHIP[tone] ?? CHIP.draft,
    )}
  >
    {children}
  </span>
);

export const Stat = ({ label, value }: { label: string; value: number | string }) => (
  <div className="flex-1 rounded-xl border border-neutral-300 p-5">
    <p className="text-sm text-neutral-600">{label}</p>
    <p className="mt-1 text-3xl font-bold">{value}</p>
  </div>
);
