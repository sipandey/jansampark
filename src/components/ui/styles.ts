import { cn } from "@/lib/utils";

// Button class strings live in a plain module so server components can use them too: importing a constant from a
// "use client" file into a server component yields a client reference, not the string (the cause of unstyled
// buttons on the server-rendered Today and Photos screens).
// Tokens (D-035): 12 px radius, >= 52 px primary targets, indigo primary, indigo-outlined secondary.
export const btn =
  "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition active:scale-[0.98] disabled:opacity-50";
export const btnPrimary = cn(btn, "bg-[var(--accent)] text-white shadow-sm active:opacity-90");
export const btnSecondary = cn(
  btn,
  "border-2 border-[var(--accent)] bg-white text-[var(--accent)] active:bg-[var(--accent-soft)]",
);
/** Amber "सुनें" pill from the design system (audio help beside key text). */
export const audioPill =
  "inline-flex min-h-11 items-center gap-1 rounded-full bg-[var(--audio-pill)] px-3 text-sm font-semibold text-[var(--on-audio-pill)]";
/** White card on the warm ground: a light shadow, no outline (D-035). */
export const surface = "rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)]";
export const card = cn(surface, "p-4");
export const noteBox = "flex items-start gap-2 rounded-xl border p-3 text-sm";
