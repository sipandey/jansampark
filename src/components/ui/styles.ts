import { cn } from "@/lib/utils";

// Button class strings live in a plain module so server components can use them too: importing a constant from a
// "use client" file into a server component yields a client reference, not the string (the cause of unstyled
// buttons on the server-rendered Today and Photos screens).
// Stitch tokens: 12 px radius, >= 52 px primary targets, navy primary, outlined secondary.
export const btn =
  "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition active:scale-[0.98] disabled:opacity-50";
export const btnPrimary = cn(btn, "bg-[var(--accent)] text-white shadow-sm active:opacity-90");
export const btnSecondary = cn(
  btn,
  "border-2 border-slate-500 bg-white text-slate-900 active:bg-slate-100",
);
/** Amber "सुनें" pill from the design system (audio help beside key text). */
export const audioPill =
  "inline-flex min-h-9 items-center gap-1 rounded-full border border-amber-300 bg-[var(--audio-pill)] px-3 text-sm font-semibold text-[var(--on-audio-pill)]";
export const card = "rounded-2xl border-2 border-slate-300 bg-white p-4";
export const noteBox = "flex items-start gap-2 rounded-xl border p-3 text-sm";
