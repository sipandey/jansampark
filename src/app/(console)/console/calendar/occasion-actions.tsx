"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { t } from "@/lib/i18n";

interface Source {
  name: string;
  url?: string | null;
}

// Verify / Hold / Retire and add-a-source for one occasion. All rules are enforced server-side;
// this only surfaces the server's error message.
export default function OccasionActions({
  id,
  status,
  sources,
}: {
  id: string;
  status: string;
  sources: Source[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "hold" | "source">("none");
  const [reason, setReason] = useState("");
  const [srcName, setSrcName] = useState("");
  const [srcUrl, setSrcUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/occasions/${id}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      setError(j?.error?.message ?? "Error");
      return;
    }
    setMode("none");
    router.refresh();
  }

  const btn =
    "h-11 rounded-lg border border-neutral-400 px-3 text-sm font-medium disabled:opacity-60";
  const input = "h-11 w-full rounded-lg border border-neutral-300 px-3 text-sm";
  return (
    <div className="flex min-w-48 flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "verified" && (
          <button
            className={`${btn} bg-[var(--accent)] text-white`}
            disabled={busy}
            onClick={() => call("/verify", "POST")}
          >
            {t("cal.verify")}
          </button>
        )}
        {status !== "held" && (
          <button className={btn} disabled={busy} onClick={() => setMode("hold")}>
            {t("cal.hold")}
          </button>
        )}
        <button className={btn} disabled={busy} onClick={() => setMode("source")}>
          {t("cal.addSource")}
        </button>
        <button className={btn} disabled={busy} onClick={() => call("/retire", "POST")}>
          {t("cal.retire")}
        </button>
      </div>
      {mode === "hold" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call("/hold", "POST", { reason });
          }}
        >
          <input
            className={input}
            required
            placeholder={t("cal.reason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button className={btn} disabled={busy} type="submit">
            {t("cal.hold")}
          </button>
        </form>
      )}
      {mode === "source" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call("", "PATCH", { sources: [...sources, { name: srcName, url: srcUrl }] });
          }}
        >
          <input
            className={input}
            required
            placeholder={t("cal.sourceName")}
            value={srcName}
            onChange={(e) => setSrcName(e.target.value)}
          />
          <input
            className={input}
            required
            type="url"
            placeholder={t("cal.sourceUrl")}
            value={srcUrl}
            onChange={(e) => setSrcUrl(e.target.value)}
          />
          <button className={btn} disabled={busy} type="submit">
            {t("cal.save")}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
