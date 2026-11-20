import { notFound } from "next/navigation";
import { loadPostDetail } from "@/core/posts/detail";
import { signedUrl } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../../context";
import PostView from "./post-view";

export const dynamic = "force-dynamic";

// Stitch 06/09/11 — review, approved + download, saved post with versions and activity.
export default async function PostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  const ctx = await loadOwnerContext();
  const { locale } = await getT();
  if (!ctx || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const svc = createServiceClient();
  const detail = await loadPostDetail(ctx.db, svc, id); // RLS-scoped: another profile's post is simply not found (AC1)
  if (!detail || !detail.current) notFound();
  const { post, current, occasion } = detail;
  const paths = current.poster_paths as Record<string, string> | null;
  const ready = current.render_status === "done" && !!paths;
  const [square, story] = ready
    ? await Promise.all([
        signedUrl(svc, "posters", paths!.square_jpg ?? paths!.square ?? ""),
        signedUrl(svc, "posters", paths!.story_jpg ?? paths!.story ?? ""),
      ])
    : [null, null];
  const { data: canApprove } = await ctx.db.rpc("can_approve", { p_profile: post.profile_id });
  // Stitch 11: earlier versions and a plain activity log (created / approved / downloaded / shared). RLS-scoped reads;
  // these are display-only, so a failed read just hides the section. No engagement numbers are invented.
  const [revs, approvals, exportsLog] = await Promise.all([
    ctx.db
      .from("revisions")
      .select("id, n, created_at, source")
      .eq("post_id", post.id)
      .order("n", { ascending: false }),
    ctx.db.from("approvals").select("created_at").eq("revision_id", current.id).limit(1),
    ctx.db
      .from("export_events")
      .select("kind, created_at")
      .eq("post_id", post.id)
      .eq("ok", true)
      .in("kind", ["download", "share_sheet", "user_marked_shared"])
      .order("created_at", { ascending: true }),
  ]);
  const activity: { kind: "created" | "approved" | "downloaded" | "shared"; at: string }[] = [
    { kind: "created", at: (revs.data ?? []).at(-1)?.created_at ?? new Date().toISOString() },
    ...(approvals.data ?? []).map((a) => ({ kind: "approved" as const, at: a.created_at })),
    ...(exportsLog.data ?? []).map((e) => ({
      kind: e.kind === "download" ? ("downloaded" as const) : ("shared" as const),
      at: e.created_at,
    })),
  ];
  const versions = (revs.data ?? []).map((r) => ({ id: r.id, n: r.n, at: r.created_at }));
  const role = ctx.profiles.find((p) => p.id === post.profile_id)?.role;

  return (
    <I18nProvider locale={locale}>
      <PostView
        postId={post.id}
        initialStatus={post.status}
        revision={{
          id: current.id,
          headline: current.headline,
          caption: current.caption,
          lang: current.lang,
          n: current.n,
        }}
        ready={ready}
        urls={{ square, story }}
        occasionLabel={
          locale === "hi"
            ? `${occasion?.name_hi ?? ""} (${occasion?.name_en ?? ""})`
            : (occasion?.name_en ?? "")
        }
        flags={detail.flags}
        canApprove={Boolean(canApprove)}
        canEdit={role === "owner" || role === "editor"}
        savedToast={saved === "1"}
        versions={versions}
        activity={activity}
      />
    </I18nProvider>
  );
}
