import { log } from "@/lib/log";
import type { WaDeps } from "./deps";
import { handleInbound } from "./machine";
import { toInboundEvent } from "./webhook";
import type { WaMessage } from "./types";

/** `wa_inbound` job body: load the persisted message by wamid and run it through the state machine. */
export async function processInbound(
  deps: WaDeps,
  wamid: string,
): Promise<"processed" | "skipped"> {
  const { data: row } = await deps.db
    .from("wa_messages")
    .select("id, payload, status")
    .eq("wamid", wamid)
    .eq("direction", "in")
    .maybeSingle();
  if (!row) throw new Error("inbound message not found");
  if (row.status === "processed") return "skipped"; // idempotent per wamid
  await handleInbound(deps, toInboundEvent(row.payload as unknown as WaMessage));
  await deps.db.from("wa_messages").update({ status: "processed" }).eq("id", row.id);
  log.info("whatsapp message processed");
  return "processed";
}
