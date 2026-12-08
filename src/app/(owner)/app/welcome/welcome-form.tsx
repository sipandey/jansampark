"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary } from "@/components/ui/styles";
import { Note, ScreenHeader } from "@/components/ui/screen";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const field =
  "min-h-[52px] w-full rounded-xl border-2 border-stone-300 bg-white px-4 text-base focus:border-[var(--accent)] focus:outline-none";

export default function WelcomeForm({ regions }: { regions: { id: string; name: string }[] }) {
  const { t } = useT();
  const router = useRouter();
  const [v, setV] = useState({
    // D-034: English only; the Hindi for Hindi posters is written by the server (editable later in Profile).
    name_en: "",
    designation_en: "",
    constituency_en: "",
    region_id: regions[0]?.id ?? "",
    primary_lang: "hi" as "hi" | "en",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ready = v.name_en.trim().length >= 2 && v.region_id;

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

  const input = (
    k: "name_en" | "designation_en" | "constituency_en",
    label: string,
    placeholder: string,
    required = false,
  ) => (
    <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
      {label}
      <input
        id={`welcome-${k}`}
        className={field}
        lang="en"
        placeholder={placeholder}
        autoCapitalize="words"
        required={required}
        maxLength={80}
        value={v[k]}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
      />
    </label>
  );

  return (
    <main className="pb-16">
      <ScreenHeader
        kicker={t("welcome.step", { n: 1 })}
        title={t("welcome.basics")}
        help={t("welcome.lede")}
      />
      <div className="px-4 pt-5">
        <div className="rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-5 text-center">
          <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold">
            {t("welcome.badge")}
          </span>
          <h1 className="mt-3 text-2xl font-bold">{t("welcome.hero")}</h1>
          <p className="mt-1 text-base text-stone-700">{t("welcome.heroBody")}</p>
        </div>
        <p className="mt-4 text-stone-700">
          {t("welcome.title")}. {t("welcome.lede")}
        </p>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-4" data-testid="welcome-form">
          {input("name_en", t("welcome.name"), "Ramesh Kumar", true)}
          {input("designation_en", t("welcome.designation"), "MLA")}
          {input("constituency_en", t("welcome.area"), "Bikaner")}
          <p className="-mt-2 text-sm text-stone-600">{t("welcome.hindiAuto")}</p>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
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
            <span className="text-stone-600">{t("welcome.regionHint")}</span>
          </label>
          <fieldset>
            <legend className="text-base font-semibold">{t("profile.postLang")}</legend>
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
                  onClick={() => setV({ ...v, primary_lang: l })}
                >
                  {l === "hi" ? "हिंदी" : "English"}
                </button>
              ))}
            </div>
          </fieldset>
          <Note>{t("welcome.privacy")}</Note>
          <Note tone="warn" title={t("welcome.safeTitle")}>
            {t("welcome.safe")}
          </Note>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">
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
      </div>
    </main>
  );
}
