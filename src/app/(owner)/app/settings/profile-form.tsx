"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary } from "@/components/ui";
import { ImageIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export interface OwnerProfile {
  id: string;
  name_hi: string;
  name_en: string;
  designation_hi: string;
  designation_en: string;
  constituency_hi: string;
  constituency_en: string;
  primary_lang: "hi" | "en";
  brief_time: string;
  photoUrl: string | null;
  photoPending: boolean;
}

const field =
  "min-h-[52px] w-full rounded-xl border-2 border-stone-300 bg-white px-4 text-base focus:border-[var(--accent)] focus:outline-none";

/** What appears on the posters, editable by the owner (web parity with the old WhatsApp profile menu). */
export default function ProfileForm({ profile }: { profile: OwnerProfile }) {
  const { t } = useT();
  const router = useRouter();
  const [v, setV] = useState(profile);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const set = (k: keyof OwnerProfile) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV({ ...v, [k]: e.target.value });
    setState("idle");
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const res = await fetch(`/api/profiles/${profile.id}/me`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name_hi: v.name_hi.trim(),
        name_en: v.name_en.trim(),
        designation_hi: v.designation_hi.trim() || null,
        designation_en: v.designation_en.trim() || null,
        constituency_hi: v.constituency_hi.trim() || null,
        constituency_en: v.constituency_en.trim() || null,
        primary_lang: v.primary_lang,
        brief_time: v.brief_time,
      }),
    }).catch(() => null);
    setState(res?.ok ? "saved" : "error");
    if (res?.ok) router.refresh();
  }

  const text = (k: keyof OwnerProfile, label: string, lang: "hi" | "en") => (
    <label className="flex flex-col gap-1 text-sm text-stone-700">
      {label}
      <input
        id={`profile-${k}`}
        className={field}
        lang={lang}
        value={v[k] as string}
        onChange={set(k)}
        maxLength={80}
      />
    </label>
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-5" data-testid="profile-form">
      <div className="flex items-center gap-4 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--accent)] bg-stone-200 text-stone-400">
          {v.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-semibold">{t("profile.photo")}</span>
          {v.photoPending && (
            <span className="text-sm text-stone-600">{t("profile.photoPending")}</span>
          )}
          <Link href="/app/photos" className="text-base text-[var(--accent)] underline">
            {t("profile.changePhoto")}
          </Link>
        </div>
      </div>

      <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {text("name_hi", t("profile.nameHi"), "hi")}
        {text("name_en", t("profile.nameEn"), "en")}
        {text("designation_hi", t("profile.designationHi"), "hi")}
        {text("designation_en", t("profile.designationEn"), "en")}
        {text("constituency_hi", t("profile.areaHi"), "hi")}
        {text("constituency_en", t("profile.areaEn"), "en")}
      </fieldset>

      <fieldset>
        <legend className="text-base font-semibold">{t("profile.postLang")}</legend>
        <p className="text-sm text-stone-600">{t("profile.postLangHint")}</p>
        <div className="mt-2 grid grid-cols-2 overflow-hidden rounded-xl border-2 border-[var(--accent)]">
          {(["hi", "en"] as const).map((l) => (
            <button
              type="button"
              key={l}
              aria-pressed={v.primary_lang === l}
              className={cn(
                "min-h-12 px-6 text-base font-medium",
                v.primary_lang === l ? "bg-[var(--accent)] text-white" : "bg-white",
              )}
              onClick={() => {
                setV({ ...v, primary_lang: l });
                setState("idle");
              }}
            >
              {l === "hi" ? "हिंदी" : "English"}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="text-base font-semibold">{t("settings.briefTime")}</span>
        <input
          id="profile-brief-time"
          type="time"
          className={cn(field, "w-40")}
          value={v.brief_time}
          onChange={set("brief_time")}
        />
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          className={cn(btnPrimary, "min-h-12 px-8")}
          disabled={state === "saving"}
        >
          {state === "saving" ? t("profile.saving") : t("profile.save")}
        </button>
        <span role="status" className="text-sm">
          {state === "saved" ? t("profile.saved") : state === "error" ? t("profile.error") : ""}
        </span>
      </div>
    </form>
  );
}
