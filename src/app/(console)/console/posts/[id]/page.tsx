import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPostDetail } from "@/core/posts/detail";
import { signedUrl } from "@/core/storage";
import { ApproveOnBehalf } from "@/components/console/panels";
import { Chip } from "@/components/console/ui";
import { formatDate } from "@/lib/dates";
import { createCookieClient } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import { ct, type ConsoleKey } from "@/lib/i18n/console";

export const dynamic = "force-dynamic";

// Console post view: the poster, every revision, the approvals and exports, and the compliance log (FR12).
export default async function ConsolePostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await createCookieClient();
  const svc = createServiceClient();
  const detail = await loadPostDetail(db, svc, id);
  if (!detail?.current) notFound();
  const { post, current, revisions, occasion } = detail;
  const paths = current.poster_paths as Record<string, string> | null;
  const poster =
    current.render_status === "done" && paths
      ? await signedUrl(svc, "posters", paths.square_jpg ?? paths.square ?? "")
      : null;

  const revIds = revisions.map((r) => r.id);
  const [{ data: events }, { data: approvals }] = await Promise.all([
    svc
      .from("compliance_events")
      .select("id, revision_id, event, details, created_at")
      .in("revision_id", revIds)
      .order("id"),
    db
      .from("approvals")
      .select("revision_id, channel, on_behalf, created_at, user_id")
      .in("revision_id", revIds),
  ]);
  const { data: canApprove } = await db.rpc("can_approve", { p_profile: post.profile_id });
  const nOf = new Map(revisions.map((r) => [r.id, r.n]));

  return (
    <main className="p-4 md:p-8">
      <Link href={`/console/profiles/${post.profile_id}`} className="text-base underline">
        {ct("post.back")}
      </Link>
      <div className="mt-4 grid grid-cols-1 gap-8 lg:grid-cols-[22rem_1fr]">
        <div>
          <div className="aspect-square overflow-hidden rounded-xl border border-neutral-300 bg-neutral-200">
            {poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={poster}
                alt={current.headline ?? ""}
                className="h-full w-full object-contain"
              />
            )}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Chip tone={post.status}>{ct(`common.status.${post.status}` as ConsoleKey)}</Chip>
            {post.status === "draft" && (
              <ApproveOnBehalf
                revisionId={current.id}
                disabled={!canApprove || current.render_status !== "done"}
              />
            )}
          </div>
        </div>
        <div>
          <h1 className="text-2xl font-bold">{occasion?.name_en ?? ct("post.title")}</h1>
          <p className="mt-1 text-sm text-neutral-600">{formatDate(post.local_date, "en")}</p>
          <h2 className="mt-4 text-xl font-semibold">{current.headline}</h2>
          <p className="mt-2 whitespace-pre-line text-lg" data-testid="caption">
            {current.caption}
          </p>

          <h2 className="mt-8 text-lg font-bold">{ct("post.timeline")}</h2>
          <ol className="mt-2 flex flex-col gap-2" data-testid="timeline">
            {revisions.map((r) => (
              <li key={r.id} className="rounded-xl border border-neutral-300 p-3">
                <p className="text-sm text-neutral-600">
                  #{r.n} · {r.source} · {formatDate(r.created_at.slice(0, 10), "en")} ·{" "}
                  {r.template_id}
                  {r.label_ai_generated ? " · AI label" : ""}
                </p>
                <p className="mt-1 whitespace-pre-line">{r.caption}</p>
              </li>
            ))}
          </ol>

          <h2 className="mt-8 text-lg font-bold">{ct("post.approvals")}</h2>
          <ul className="mt-2 text-sm" data-testid="approvals">
            {(approvals ?? []).length === 0 && <li className="text-neutral-600">—</li>}
            {(approvals ?? []).map((a, i) => (
              <li key={i}>
                #{nOf.get(a.revision_id)} approved via {a.channel}
                {a.on_behalf ? " (on behalf)" : ""}
              </li>
            ))}
          </ul>

          <h2 className="mt-8 text-lg font-bold">{ct("post.exports")}</h2>
          <ul className="mt-2 text-sm">
            {detail.exports.length === 0 && <li className="text-neutral-600">—</li>}
            {detail.exports.map((e) => (
              <li key={e.id}>
                #{nOf.get(e.revision_id)} {e.kind} via {e.channel}{" "}
                {e.ok ? "ok" : `failed${e.error ? ` (${e.error})` : ""}`}
              </li>
            ))}
          </ul>

          <h2 className="mt-8 text-lg font-bold">{ct("post.compliance")}</h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm" data-testid="compliance-log">
            {(events ?? []).length === 0 && <li className="text-neutral-600">—</li>}
            {(events ?? []).map((e) => (
              <li key={e.id} className="rounded-md bg-neutral-50 px-3 py-2">
                #{nOf.get(e.revision_id)} <strong>{e.event}</strong>{" "}
                <span className="text-neutral-600">{JSON.stringify(e.details).slice(0, 200)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}
