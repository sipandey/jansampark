import { cn } from "@/lib/utils";

// Button class strings live in a plain module so server components can use them too: importing a constant from a
// "use client" file into a server component yields a client reference, not the string (the cause of unstyled
// buttons on the server-rendered Today and Photos screens).
export const btn =
  "inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-base font-semibold transition-colors disabled:opacity-50";
export const btnPrimary = cn(btn, "bg-[var(--accent)] text-white active:brightness-90");
export const btnSecondary = cn(
  btn,
  "border border-neutral-400 bg-white text-neutral-900 active:bg-neutral-100",
);
