"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary } from "@/components/ui/styles";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const field = "h-12 w-full rounded-lg border border-neutral-300 px-3 text-lg";

export default function WelcomeForm({ regions }: { regions: { id: string; name: string }[] }) {
  const { t } = useT();
  const router = useRouter();
  const [v, setV] = useState({
    name_hi: "",
    name_en: "",
    designation_hi: "",
    designation_en: "",
    constituency_hi: "",
    constituency_en: "",
    region_id: regions[0]?.id ?? "",
    primary_lang: "hi" as "hi" | "en",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ready = v.name_hi.trim().length >= 2 && v.name_en.trim().length >= 2 && v.region_id;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    const res = await fetch("/api/me/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(v),
    }).catch(() => null);
    if (res?.ok || res?.status === 409) {
      router.push("/app/photos?welcome=1");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(true);
  }

  const input = (k: keyof typeof v, label: string, lang: "hi" | "en", required = false) => (
    <label className="flex flex-col gap-1 text-sm text-neutral-700">
      {label}
      <input
        id={`welcome-${k}`}
        className={field}
        lang={lang}
        required={required}
        maxLength={80}
        value={v[k]}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
      />
    </label>
  );

  return (
    <main className="px-4 pb-16 pt-8">
      <h1 className="text-2xl font-bold text-[var(--accent)]">{t("welcome.title")}</h1>
      <p className="mt-2 text-neutral-700">{t("welcome.lede")}</p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4" data-testid="welcome-form">
        {input("name_hi", t("profile.nameHi"), "hi", true)}
        {input("name_en", t("profile.nameEn"), "en", true)}
        {input("designation_hi", t("profile.designationHi"), "hi")}
        {input("designation_en", t("profile.designationEn"), "en")}
        {input("constituency_hi", t("profile.areaHi"), "hi")}
        {input("constituency_en", t("profile.areaEn"), "en")}
        <label className="flex flex-col gap-1 text-sm text-neutral-700">
          {t("welcome.region")}
          <select
            id="welcome-region"
            className={field}
            value={v.region_id}
            onChange={(e) => setV({ ...v, region_id: e.target.value })}
          >
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <span className="text-neutral-600">{t("welcome.regionHint")}</span>
        </label>
        <fieldset>
          <legend className="text-base font-semibold">{t("profile.postLang")}</legend>
          <div className="mt-2 inline-flex overflow-hidden rounded-xl border border-neutral-400">
            {(["hi", "en"] as const).map((l) => (
              <button
                type="button"
                key={l}
                aria-pressed={v.primary_lang === l}
                className={cn(
                  "min-h-12 px-6 text-base font-medium",
                  v.primary_lang === l ? "bg-[var(--accent)] text-white" : "bg-white",
                )}
                onClick={() => setV({ ...v, primary_lang: l })}
              >
                {l === "hi" ? "हिंदी" : "English"}
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="rounded-lg bg-neutral-100 p-3">
            {t("welcome.error")}
          </p>
        )}
        <button
          type="submit"
          disabled={!ready || busy}
          className={cn(btnPrimary, "min-h-14 text-lg")}
        >
          {busy ? t("profile.saving") : t("welcome.submit")}
        </button>
      </form>
    </main>
  );
}
