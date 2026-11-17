"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserDb } from "@/lib/db/browser";
import { t } from "@/lib/i18n";

// Staff sign-in by email OTP (D-005). Only existing users can sign in: shouldCreateUser is false.
export default function LoginForm({
  supabaseUrl,
  supabaseKey,
}: {
  supabaseUrl: string;
  supabaseKey: string;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    const db = createBrowserDb(supabaseUrl, supabaseKey);
    if (step === "email") {
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error) setError(true);
      else setStep("code");
    } else {
      const { error } = await db.auth.verifyOtp({ email, token: code.trim(), type: "email" });
      if (error) setError(true);
      else {
        router.push("/");
        router.refresh();
      }
    }
    setBusy(false);
  }

  const field = "h-12 w-full rounded-lg border border-neutral-300 px-3 text-lg";
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-[var(--accent)]">{t("login.title")}</h1>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {step === "email" ? (
          <label className="flex flex-col gap-1 text-base">
            {t("login.email")}
            <input
              className={field}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-base">
            {t("login.code")}
            <input
              className={field}
              inputMode="numeric"
              required
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {t("login.error")}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-12 rounded-lg bg-[var(--accent)] text-lg font-semibold text-white disabled:opacity-60"
        >
          {step === "email" ? t("login.send") : t("login.verify")}
        </button>
      </form>
    </main>
  );
}
