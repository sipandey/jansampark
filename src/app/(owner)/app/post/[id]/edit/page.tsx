import { notFound } from "next/navigation";
import { loadPostDetail } from "@/core/posts/detail";
import { signedUrl } from "@/core/storage";
import { createServiceClient } from "@/lib/db/service";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";
import { loadOwnerContext } from "../../../context";
import EditForm from "./edit-form";

export const dynamic = "force-dynamic";

// Screen 7 — Edit caption (FR6): the poster stays visible, only the caption changes.
export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await loadOwnerContext();
  const locale = await getLocale();
  if (!ctx || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const svc = createServiceClient();
  const detail = await loadPostDetail(ctx.db, svc, id);
  if (!detail?.current) notFound();
  const role = ctx.profiles.find((p) => p.id === detail.post.profile_id)?.role;
  if (role !== "owner" && role !== "editor") notFound();
  const paths = detail.current.poster_paths as Record<string, string> | null;
  const thumb = paths
    ? await signedUrl(svc, "posters", paths.square_thumb ?? paths.square_jpg ?? paths.square ?? "")
    : null;
  return (
    <I18nProvider locale={locale}>
      <EditForm
        postId={detail.post.id}
        baseRevisionId={detail.current.id}
        initialCaption={detail.current.caption}
        thumbUrl={thumb}
      />
    </I18nProvider>
  );
}
