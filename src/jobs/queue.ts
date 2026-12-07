import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";

export type JobType =
  | "daily_plan"
  | "prepare_drafts"
  | "render_revision"
  | "compliance_check"
  | "send_brief"
  | "wa_inbound"
  | "apply_request"
  | "transcribe"
  | "build_recap"
  | "custom_post"
  | "tag_photo"
  | "prepare_photo"
  | "refresh_style";

export interface NewJob {
  type: JobType;
  /** Unique idempotency key (docs/02): enqueueing the same key twice is a no-op. */
  key: string;
  payload?: Record<string, unknown>;
  runAfter?: Date;
}

/** INSERT ... ON CONFLICT (key) DO NOTHING. Returns true when a new job was created. */
export async function enqueueJob(db: Db, job: NewJob): Promise<boolean> {
  const { data, error } = await db
    .from("jobs")
    .upsert(
      {
        type: job.type,
        key: job.key,
        payload: (job.payload ?? {}) as NonNullable<Json>,
        ...(job.runAfter ? { run_after: job.runAfter.toISOString() } : {}),
      },
      { onConflict: "key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(`enqueue ${job.key}: ${error.message}`);
  return (data ?? []).length > 0;
}

export type Enqueue = (job: NewJob) => Promise<boolean>;
