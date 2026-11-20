"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ct } from "@/lib/i18n/console";
import { cn } from "@/lib/utils";
import { api } from "./api";
import {
  BasicsFields,
  RegionsFields,
  type BasicsValue,
  type RegionOption,
  type RegionsValue,
} from "./profile-forms";
import { Field, field, primaryBtn, secondaryBtn } from "./ui";

/** Home: queue prepare_drafts for every visible profile (org_admin only; the API enforces it). */
export function RunPlanButton({ profileIds }: { profileIds: string[] }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {msg && (
        <span className="text-sm text-neutral-700" data-testid="plan-msg">
          {msg}
        </span>
      )}
      <button
        className={primaryBtn}
        disabled={busy || !profileIds.length}
        data-testid="run-plan"
        onClick={async () => {
          setBusy(true);
          let ok = 0;
          for (const profileId of profileIds)
            if ((await api("POST", "/api/admin/run-plan", { profileId })).ok) ok++;
          setBusy(false);
          setMsg(ok ? ct("home.runPlanDone", { n: ok }) : ct("common.error"));
        }}
      >
        {ct("home.runPlan")}
      </button>
    </div>
  );
}

/** Profile header (D-027): who can sign in as the owner, and a way to give a representative access by email. */
export function OwnerAccess({ profileId, emails }: { profileId: string; emails: string[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-2 md:items-end" data-testid="owner-access">
      <p className="text-sm text-neutral-700">
        {ct("owner.title")}: {emails.length ? emails.join(", ") : ct("owner.none")}
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await api("POST", `/api/profiles/${profileId}/owner`, { email });
          setMsg(res.ok ? ct("owner.saved") : (res.error?.message ?? ct("common.error")));
          if (res.ok) {
            setEmail("");
            router.refresh();
          }
        }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          className="h-12 rounded-lg border border-neutral-300 px-3"
          data-testid="owner-email-add"
        />
        <button className={secondaryBtn}>{ct("owner.save")}</button>
      </form>
      {msg && (
        <p className="max-w-xs text-right text-sm text-neutral-700" data-testid="owner-msg">
          {msg}
        </p>
      )}
    </div>
  );
}

/** Today tab: approve on behalf (core approval path, channel `console`). */
export function ApproveOnBehalf({
  revisionId,
  disabled,
}: {
  revisionId: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <button
        className={primaryBtn}
        disabled={disabled || busy}
        data-testid="approve-behalf"
        onClick={async () => {
          setBusy(true);
          const res = await api("POST", `/api/revisions/${revisionId}/approve`);
          setBusy(false);
          if (res.ok) router.refresh();
          else setErr(res.error?.message ?? ct("common.error"));
        }}
      >
        {ct("today.approve")}
      </button>
      {err && <p className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** Settings tab: the same fields as onboarding, saved with PATCH. */
export function SettingsForm({
  profileId,
  basics: b0,
  regions: r0,
  regionOptions,
  active: a0,
  budget: bud0,
  canAdmin,
}: {
  profileId: string;
  basics: BasicsValue;
  regions: RegionsValue;
  regionOptions: RegionOption[];
  active: boolean;
  budget: number;
  canAdmin: boolean;
}) {
  const [basics, setBasics] = useState(b0);
  const [regions, setRegions] = useState(r0);
  const [active, setActive] = useState(a0);
  const [budget, setBudget] = useState(bud0);
  const [msg, setMsg] = useState<string | null>(null);
  const nullable = (s: string) => (s.trim() ? s.trim() : null);

  async function save() {
    const res = await api("PATCH", `/api/profiles/${profileId}`, {
      ...basics,
      designation_hi: nullable(basics.designation_hi),
      designation_en: nullable(basics.designation_en),
      constituency_hi: nullable(basics.constituency_hi),
      constituency_en: nullable(basics.constituency_en),
      region_ids: regions.region_ids,
      occasion_categories: regions.occasion_categories,
      election_mode_from: nullable(regions.election_mode_from),
      election_mode_to: nullable(regions.election_mode_to),
      ...(canAdmin ? { active, ai_budget_paise: budget } : {}),
    });
    setMsg(res.ok ? ct("common.saved") : (res.error?.message ?? ct("common.error")));
  }

  return (
    <div className="flex max-w-4xl flex-col gap-8" data-testid="settings-form">
      <BasicsFields value={basics} onChange={setBasics} />
      <RegionsFields value={regions} regions={regionOptions} onChange={setRegions} />
      {canAdmin && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex min-h-12 items-center gap-3 text-base font-semibold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            {ct("field.active")}
          </label>
          <Field label={ct("field.budget")}>
            <input
              className={field}
              type="number"
              min={0}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </Field>
        </div>
      )}
      <div className="flex items-center gap-4">
        <button className={primaryBtn} onClick={() => void save()} data-testid="save-settings">
          {ct("common.save")}
        </button>
        {msg && (
          <span className="text-sm text-neutral-700" data-testid="settings-msg">
            {msg}
          </span>
        )}
      </div>
    </div>
  );
}

interface Member {
  userId: string;
  role: string;
  canApprove: boolean;
  email: string | null;
}

/** Members tab: list, invite staff by email, remove (org_admin only; the API enforces it). */
export function MembersPanel({
  profileId,
  initial,
  canAdmin,
}: {
  profileId: string;
  initial: Member[];
  canAdmin: boolean;
}) {
  const router = useRouter();
  const [members, setMembers] = useState(initial);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "approver">("editor");
  const [canApprove, setCanApprove] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function reload() {
    const res = await api<{ members: Member[] }>("GET", `/api/profiles/${profileId}/members`);
    if (res.data) setMembers(res.data.members);
    router.refresh();
  }
  return (
    <div className="max-w-3xl">
      <ul className="flex flex-col gap-2" data-testid="members">
        {members.length === 0 && <li className="text-neutral-600">{ct("members.empty")}</li>}
        {members.map((m) => (
          <li
            key={m.userId}
            className="flex items-center justify-between rounded-xl border border-neutral-300 px-4 py-3"
          >
            <div>
              <p className="font-semibold">{m.email ?? ct("members.owner")}</p>
              <p className="text-sm text-neutral-600">
                {m.role}
                {m.canApprove ? " · can approve" : ""}
              </p>
            </div>
            {canAdmin && m.role !== "owner" && (
              <button
                className={secondaryBtn}
                onClick={async () => {
                  await api("DELETE", `/api/profiles/${profileId}/members`, { userId: m.userId });
                  await reload();
                }}
              >
                {ct("members.remove")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {canAdmin ? (
        <form
          className="mt-6 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await api("POST", `/api/profiles/${profileId}/members`, {
              email,
              role,
              canApprove,
            });
            setMsg(res.ok ? ct("common.saved") : (res.error?.message ?? ct("common.error")));
            if (res.ok) {
              setEmail("");
              await reload();
            }
          }}
        >
          <Field label={ct("members.email")}>
            <input
              className={field}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="member-email"
            />
          </Field>
          <Field label={ct("members.role")}>
            <select
              className={field}
              value={role}
              onChange={(e) => setRole(e.target.value as "editor" | "approver")}
            >
              <option value="editor">editor</option>
              <option value="approver">approver</option>
            </select>
          </Field>
          <label className="flex min-h-12 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={canApprove}
              onChange={(e) => setCanApprove(e.target.checked)}
            />
            {ct("members.canApprove")}
          </label>
          <button className={primaryBtn} type="submit" data-testid="add-member">
            {ct("members.add")}
          </button>
          {msg && <p className="col-span-4 text-sm text-neutral-700">{msg}</p>}
        </form>
      ) : (
        <p className="mt-6 text-sm text-neutral-600">{ct("members.adminOnly")}</p>
      )}
    </div>
  );
}

interface OverrideRow {
  id: string;
  name: string;
  date: string;
  category: string;
  matches: boolean;
  value: "auto" | "include" | "exclude";
}

/** Calendar tab: per-profile include/exclude overrides for upcoming verified occasions (PUT replaces the set). */
export function CalendarOverrides({
  profileId,
  rows: initial,
}: {
  profileId: string;
  rows: OverrideRow[];
}) {
  const [rows, setRows] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  if (!rows.length) return <p className="text-neutral-600">{ct("cal.empty")}</p>;
  return (
    <div className="max-w-4xl">
      <div className="overflow-x-auto">
        <table className="min-w-[40rem] w-full border-collapse text-left text-base">
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className={cn(
                  "border-b border-neutral-200",
                  r.value === "exclude" && "text-neutral-500",
                )}
              >
                <td className="py-3 pr-4">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-sm text-neutral-600">
                    {r.date} · {r.category}
                  </p>
                </td>
                <td className="py-3 pr-4 text-sm">
                  {r.matches ? ct("cal.matches") : ct("cal.noMatch")}
                </td>
                <td className="py-3">
                  <select
                    className={field}
                    value={r.value}
                    aria-label={r.name}
                    onChange={(e) =>
                      setRows((cur) =>
                        cur.map((x) =>
                          x.id === r.id
                            ? { ...x, value: e.target.value as OverrideRow["value"] }
                            : x,
                        ),
                      )
                    }
                  >
                    <option value="auto">{ct("cal.auto")}</option>
                    <option value="include">{ct("cal.include")}</option>
                    <option value="exclude">{ct("cal.exclude")}</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <button
          className={primaryBtn}
          data-testid="save-overrides"
          onClick={async () => {
            const overrides = rows
              .filter((r) => r.value !== "auto")
              .map((r) => ({ occasionId: r.id, include: r.value === "include" }));
            const res = await api("PUT", `/api/profiles/${profileId}/occasion-overrides`, {
              overrides,
            });
            setMsg(res.ok ? ct("cal.saved") : (res.error?.message ?? ct("common.error")));
          }}
        >
          {ct("cal.save")}
        </button>
        {msg && <span className="text-sm text-neutral-700">{msg}</span>}
      </div>
    </div>
  );
}
