"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { ArrowLeftIcon, InfoIcon, SpeakerIcon } from "./icons";
import { audioPill } from "./styles";

/** "सुनें" pill: reads a short help text aloud when a voice for the language exists; hidden otherwise (FR5). */
export function ListenPill({ text, lang }: { text: string; lang?: "hi" | "en" }) {
  const { t, locale } = useT();
  const l = lang ?? locale;
  const [can, setCan] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const check = () =>
      setCan(speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(l)));
    check();
    speechSynthesis.addEventListener("voiceschanged", check);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", check);
      speechSynthesis.cancel();
    };
  }, [l]);
  if (!can) return null;
  return (
    <button
      type="button"
      className={audioPill}
      aria-label={t("ui.listen")}
      onClick={() => {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = l === "hi" ? "hi-IN" : "en-IN";
        speechSynthesis.speak(u);
      }}
    >
      <SpeakerIcon />
      {t("ui.listen")}
    </button>
  );
}

/** Sticky top bar used by the sub-screens: back arrow, small kicker, title, optional listen help. */
export function ScreenHeader({
  title,
  kicker,
  back,
  help,
}: {
  title: string;
  kicker?: string;
  back?: string;
  help?: string;
}) {
  const { t } = useT();
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[#efece5] bg-[var(--ground)]/95 px-4 py-3 backdrop-blur">
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <Link
            href={back}
            aria-label={t("post.back")}
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-700 active:bg-stone-100"
          >
            <ArrowLeftIcon />
          </Link>
        )}
        <div className="min-w-0">
          {kicker && <span className="block text-xs text-stone-500">{kicker}</span>}
          <h1 className="truncate text-lg font-bold leading-tight">{title}</h1>
        </div>
      </div>
      {help && <ListenPill text={help} />}
    </header>
  );
}

const TONES = {
  // D-035: info is indigo, warn is marigold (the "waiting" colour), neutral sits as a white card on the ground.
  info: "border-[#c5cdeb] bg-[var(--accent-soft)] text-[#1e2a66]",
  warn: "border-[#f5c98a] bg-[var(--soft)] text-[var(--on-soft)]",
  neutral: "border-[#efece5] bg-white text-stone-700",
  error: "border-red-200 bg-red-50 text-red-900",
} as const;

/** Callout box with an info icon; the design uses these for "this does not publish", "profile changes affect future posts". */
export function Note({
  tone = "neutral",
  title,
  children,
  role,
}: {
  tone?: keyof typeof TONES;
  title?: string;
  children: React.ReactNode;
  role?: "status" | "alert";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex items-start gap-2 rounded-xl border p-3 text-sm leading-relaxed",
        TONES[tone],
      )}
    >
      <span className="mt-0.5 shrink-0">
        <InfoIcon />
      </span>
      <div>
        {title && <strong className="block">{title}</strong>}
        {children}
      </div>
    </div>
  );
}
