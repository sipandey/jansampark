"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { stepIndex } from "@/core/profiles/schemas";
import { ct, type ConsoleKey } from "@/lib/i18n/console";
import { cn } from "@/lib/utils";
import { api } from "./api";
import { PhotoUploader } from "./photo-uploader";
import {
  BasicsFields,
  RegionsFields,
  type BasicsValue,
  type RegionOption,
  type RegionsValue,
} from "./profile-forms";
import { Field, field, primaryBtn, secondaryBtn } from "./ui";

const STEPS = ["basics", "regions", "photos", "style", "whatsapp", "review"] as const;
type Step = (typeof STEPS)[number];

export interface WizardProfile {
  id: string;
  onboarding_step: string;
  basics: BasicsValue;
  regions: RegionsValue;
  whatsapp_e164: string;
  sampleCount: number;
  approvedPhotos: number;
  pendingPhotos: number;
}

const EMPTY_BASICS: BasicsValue = {
  name_hi: "",
  name_en: "",
  designation_hi: "",
  designation_en: "",
  constituency_hi: "",
  constituency_en: "",
  primary_lang: "hi",
  brief_time: "06:30",
};
const DEFAULT_CATEGORIES = ["festival", "national", "commemoration", "local"];

/** The step after the furthest one saved: this is where a resumed wizard opens (FR1: resumable). */
export function resumeStep(saved: string | undefined): Step {
  if (!saved) return "basics";
  const next = STEPS[Math.min(stepIndex(saved) + 1, STEPS.length - 1)];
  return saved === "done" ? "review" : (next ?? "basics");
}

/** New profile wizard (wireframe 15): a stepper plus one form per step. Every step saves, so nothing is lost on leaving. */
export function Wizard({
  profile,
  regions,
  supabaseUrl,
  supabaseKey,
  initialStep,
}: {
  profile: WizardProfile | null;
  regions: RegionOption[];
  supabaseUrl: string;
  supabaseKey: string;
  initialStep?: Step;
}) {
  const router = useRouter();
  const [profileId, setProfileId] = useState<string | null>(profile?.id ?? null);
  const [step, setStep] = useState<Step>(initialStep ?? resumeStep(profile?.onboarding_step));
  const [basics, setBasics] = useState<BasicsValue>(profile?.basics ?? EMPTY_BASICS);
  const [regionsV, setRegionsV] = useState<RegionsValue>(
    profile?.regions ?? {
      region_ids: [],
      occasion_categories: DEFAULT_CATEGORIES,
      election_mode_from: "",
      election_mode_to: "",
    },
  );
  const [samples, setSamples] = useState("");
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp_e164 ?? "");
  const [counts, setCounts] = useState({
    approved: profile?.approvedPhotos ?? 0,
    pending: profile?.pendingPhotos ?? 0,
    samples: profile?.sampleCount ?? 0,
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginMsg, setLoginMsg] = useState<string | null>(null);
  const reached = useMemo(() => (profile ? stepIndex(profile.onboarding_step) : -1), [profile]);
  const idx = STEPS.indexOf(step);

  const fail = (msg?: string) => {
    setError(msg ?? ct("common.error"));
    setBusy(false);
  };
  const advance = (to: Step) => {
    setSaved(true);
    setError(null);
    setBusy(false);
    setStep(to);
  };

  async function saveAndContinue() {
    setBusy(true);
    setError(null);
    const next = STEPS[idx + 1];
    const nullable = (s: string) => (s.trim() ? s.trim() : null);

    if (step === "basics") {
      const body = {
        ...basics,
        designation_hi: nullable(basics.designation_hi),
        designation_en: nullable(basics.designation_en),
        constituency_hi: nullable(basics.constituency_hi),
        constituency_en: nullable(basics.constituency_en),
      };
      if (!profileId) {
        const res = await api<{ profile: { id: string } }>("POST", "/api/profiles", body);
        if (!res.ok || !res.data) return fail(res.error?.message);
        setProfileId(res.data.profile.id);
        window.history.replaceState(
          null,
          "",
          `/console/profiles/${res.data.profile.id}/onboarding`,
        );
      } else {
        const res = await api("PATCH", `/api/profiles/${profileId}`, { ...body, step: "basics" });
        if (!res.ok) return fail(res.error?.message);
      }
      return advance("regions");
    }
    if (!profileId) return fail();

    if (step === "regions") {
      const res = await api("PATCH", `/api/profiles/${profileId}`, {
        region_ids: regionsV.region_ids,
        occasion_categories: regionsV.occasion_categories,
        election_mode_from: nullable(regionsV.election_mode_from),
        election_mode_to: nullable(regionsV.election_mode_to),
        step: "regions",
      });
      if (!res.ok) return fail(res.error?.message);
      return advance("photos");
    }
    if (step === "photos") {
      const res = await api("PATCH", `/api/profiles/${profileId}`, { step: "photos" });
      return res.ok ? advance("style") : fail(res.error?.message);
    }
    if (step === "style") {
      const list = samples
        .split(/\n\s*\n/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10);
      if (list.length) {
        const res = await api("POST", `/api/profiles/${profileId}/style-samples`, {
          samples: list.slice(0, 20),
        });
        if (!res.ok) return fail(res.error?.message);
        setCounts((c) => ({ ...c, samples: list.length }));
      }
      const res = await api("PATCH", `/api/profiles/${profileId}`, { step: "style" });
      return res.ok ? advance("whatsapp") : fail(res.error?.message);
    }
    if (step === "whatsapp") {
      const res = await api("PATCH", `/api/profiles/${profileId}`, {
        whatsapp_e164: whatsapp.trim() ? whatsapp.trim() : null,
        step: "whatsapp",
      });
      return res.ok ? advance("review") : fail(res.error?.message);
    }
    if (step === "review") {
      const res = await api("PATCH", `/api/profiles/${profileId}`, { step: "done" });
      if (!res.ok) return fail(res.error?.message);
      router.push(`/console/profiles/${profileId}`);
      return;
    }
    void next;
  }

  async function sendLogin() {
    if (!profileId) return;
    setLoginMsg(null);
    if (whatsapp.trim())
      await api("PATCH", `/api/profiles/${profileId}`, { whatsapp_e164: whatsapp.trim() });
    const res = await api<{ sent: boolean; reason?: string; devLink?: string }>(
      "POST",
      "/api/device-links",
      { profileId },
    );
    if (!res.ok || !res.data) return setLoginMsg(res.error?.message ?? ct("common.error"));
    setLoginMsg(
      res.data.sent
        ? ct("wa.sent")
        : ct("wa.notSent", { reason: res.data.reason ?? "unknown" }) +
            (res.data.devLink ? ` ${ct("wa.devLink", { url: res.data.devLink })}` : ""),
    );
  }

  async function refreshCounts() {
    if (!profileId) return;
    const [a, p] = await Promise.all([
      api<{ photos: unknown[] }>("GET", `/api/profiles/${profileId}/photos?status=approved`),
      api<{ photos: unknown[] }>("GET", `/api/profiles/${profileId}/photos?status=pending`),
    ]);
    setCounts((c) => ({
      ...c,
      approved: a.data?.photos.length ?? c.approved,
      pending: p.data?.photos.length ?? c.pending,
    }));
  }
  async function approveAllPending() {
    if (!profileId) return;
    const p = await api<{ photos: { id: string }[] }>(
      "GET",
      `/api/profiles/${profileId}/photos?status=pending`,
    );
    for (const ph of p.data?.photos ?? [])
      await api("PATCH", `/api/photos/${ph.id}`, { status: "approved" });
    await refreshCounts();
  }

  const canContinue =
    step === "basics"
      ? basics.name_hi.trim() && basics.name_en.trim() && basics.brief_time
      : step === "regions"
        ? regionsV.region_ids.length > 0 && regionsV.occasion_categories.length > 0
        : true;

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-bold text-[var(--accent)]">
        {profile ? ct("wizard.resume") : ct("wizard.title")}
      </h1>

      <ol className="mt-6 flex items-center gap-2" aria-label="steps" data-testid="stepper">
        {STEPS.map((s, i) => {
          const clickable = profileId !== null && i <= Math.max(idx, reached + 1);
          return (
            <li key={s} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                disabled={!clickable}
                aria-current={s === step ? "step" : undefined}
                onClick={() => setStep(s)}
                className={cn(
                  "flex min-h-12 flex-1 items-center gap-2 rounded-lg border px-3 text-left text-sm font-semibold",
                  s === step
                    ? "border-[var(--accent)] bg-orange-50 text-[var(--accent)]"
                    : i < idx
                      ? "border-emerald-600 text-emerald-800"
                      : "border-neutral-300 text-neutral-600",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs",
                    s === step
                      ? "bg-[var(--accent)] text-white"
                      : i < idx
                        ? "bg-emerald-600 text-white"
                        : "bg-neutral-200",
                  )}
                >
                  {i < idx ? "✓" : i + 1}
                </span>
                {ct(`step.${s}` as ConsoleKey)}
              </button>
            </li>
          );
        })}
      </ol>

      <section
        className="mt-8 rounded-xl border border-neutral-300 p-6"
        data-testid={`step-${step}`}
      >
        {step === "basics" && <BasicsFields value={basics} onChange={setBasics} />}
        {step === "regions" && (
          <RegionsFields value={regionsV} regions={regions} onChange={setRegionsV} />
        )}
        {step === "photos" && profileId && (
          <div className="flex flex-col gap-4">
            <PhotoUploader
              profileId={profileId}
              supabaseUrl={supabaseUrl}
              supabaseKey={supabaseKey}
              onDone={() => void refreshCounts()}
            />
            <p className="text-sm text-neutral-700" data-testid="photo-counts">
              {ct("review.photos", { n: counts.approved })} ·{" "}
              {ct("review.pendingPhotos", { n: counts.pending })}
            </p>
            {counts.pending > 0 && (
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => void approveAllPending()}
                data-testid="approve-all"
              >
                {ct("photos.approveAll")}
              </button>
            )}
          </div>
        )}
        {step === "style" && (
          <Field label={ct("field.samples")} hint={ct("style.hint")}>
            <textarea
              className={cn(field, "h-64 py-3")}
              lang="hi"
              value={samples}
              onChange={(e) => setSamples(e.target.value)}
              data-testid="samples"
            />
          </Field>
        )}
        {step === "whatsapp" && (
          <div className="flex flex-col gap-4">
            <Field label={ct("field.whatsapp")} hint={ct("wa.hint")}>
              <input
                className={field}
                inputMode="tel"
                placeholder="+919876543210"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                data-testid="whatsapp"
              />
            </Field>
            <div>
              <button
                type="button"
                className={secondaryBtn}
                onClick={() => void sendLogin()}
                data-testid="send-login"
              >
                {ct("wa.send")}
              </button>
              {loginMsg && (
                <p className="mt-2 text-sm text-neutral-800" data-testid="login-msg">
                  {loginMsg}
                </p>
              )}
            </div>
          </div>
        )}
        {step === "review" && (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-base" data-testid="review">
            <dt className="text-neutral-600">{ct("field.nameEn")}</dt>
            <dd className="font-semibold">
              {basics.name_en} / {basics.name_hi}
            </dd>
            <dt className="text-neutral-600">{ct("field.designation")}</dt>
            <dd>
              {[basics.designation_en, basics.constituency_en].filter(Boolean).join(" – ") || "—"}
            </dd>
            <dt className="text-neutral-600">{ct("field.regions")}</dt>
            <dd>
              {regionsV.region_ids
                .map((r) => regions.find((x) => x.id === r)?.name_en ?? r)
                .join(", ") || "—"}
            </dd>
            <dt className="text-neutral-600">{ct("field.briefTime")}</dt>
            <dd>{basics.brief_time}</dd>
            <dt className="text-neutral-600">{ct("step.photos")}</dt>
            <dd>{ct("review.photos", { n: counts.approved })}</dd>
            <dt className="text-neutral-600">{ct("step.style")}</dt>
            <dd>{counts.samples}</dd>
            <dt className="text-neutral-600">{ct("field.whatsapp")}</dt>
            <dd>{whatsapp || "—"}</dd>
          </dl>
        )}
      </section>

      {error && (
        <p role="alert" className="mt-4 text-red-700" data-testid="wizard-error">
          {error}
        </p>
      )}
      <div className="mt-6 flex items-center gap-4">
        {idx > 0 && (
          <button type="button" className={secondaryBtn} onClick={() => setStep(STEPS[idx - 1]!)}>
            {ct("wizard.back")}
          </button>
        )}
        <button
          type="button"
          className={primaryBtn}
          disabled={busy || !canContinue}
          onClick={() => void saveAndContinue()}
          data-testid="save-continue"
        >
          {step === "review" ? ct("wizard.finish") : ct("wizard.save")}
        </button>
        {saved && (
          <span className="text-sm text-neutral-600" data-testid="saved-note">
            {ct("wizard.saved")}
          </span>
        )}
      </div>
    </main>
  );
}
