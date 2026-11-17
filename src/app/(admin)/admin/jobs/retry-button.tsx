"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RetryButton({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="h-11 rounded-lg border border-neutral-400 px-3 font-medium disabled:opacity-60"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/admin/jobs/${id}/retry`, { method: "POST" });
        setBusy(false);
        router.refresh();
      }}
    >
      Retry
    </button>
  );
}
