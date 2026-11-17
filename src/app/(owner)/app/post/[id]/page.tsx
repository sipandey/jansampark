import { notFound } from "next/navigation";
import { loadPostDetail } from "@/core/posts/detail";
import { signedUrl } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { loadOwnerContext } from "../../context";
import PostView from "./post-view";

export const dynamic = "force-dynamic";

// Screens 3-5 — Post detail, approved state, change sheet.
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
      />
    </I18nProvider>
  );
}
