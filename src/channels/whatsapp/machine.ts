import { approveRevision } from "@/core/approvals";
import { createDeviceLink } from "@/core/device-links";
import { ConflictError, ForbiddenError, StaleRevisionError } from "@/core/errors";
import { recordExport } from "@/core/exports";
import { ingestPhotoBytes, PhotoError } from "@/core/photos/ingest";
import { setSkipped } from "@/core/posts";
import type { Database, Json } from "@/lib/db/types";
import { istDate } from "@/lib/clock";
import { log, redactPhone } from "@/lib/log";
import { createRecap, MIN_RECAP_PHOTOS } from "@/core/recaps";
import { createChangeRequest as createRequestCore } from "@/core/requests";
import { sendBriefCards, sendDraftCard, sendFinalPoster } from "./cards";
import {
  isRecapCaption,
  parseButtonId,
  parseCardChoice,
  parseCommand,
  parseMenuButton,
} from "./commands";
import { upcomingOccasions } from "@/core/custom/upcoming";
import { copy } from "./copy";
import { currentLang, detectLang, pick, profileLang, runWithLang } from "./lang";
import type { WaDeps } from "./deps";
import { sendWa, type SendPurpose } from "./send";
import type { InboundEvent } from "./types";

// Conversation state machine (docs/05). One contact = one wa_contacts row; its state lives in the row.

type Contact = Database["public"]["Tables"]["wa_contacts"]["Row"];
const ASK_CHANGE_MINUTES = 30;
const RECAP_IDLE_MINUTES = 10;
const RECENT_CARD_MS = 2 * 3_600_000;
const SHARED_WINDOW_MS = 2 * 3_600_000;
const LOGIN_PER_HOUR = 3;

const nj = (v: unknown) => v as NonNullable<Json>;

async function resolveContact(deps: WaDeps, ev: InboundEvent): Promise<Contact> {
  const { data: profile } = await deps.db
    .from("profiles")
    .select("id")
    .eq("whatsapp_e164", ev.from)
    .eq("active", true)
    .limit(1)
    .maybeSingle();
  let userId: string | null = null;
  if (profile) {
    const { data: owner } = await deps.db
      .from("profile_members")
      .select("user_id")
      .eq("profile_id", profile.id)
      .eq("role", "owner")
      .maybeSingle();
    userId = owner?.user_id ?? null;
  }
  const now = deps.clock().toISOString();
  const { data, error } = await deps.db
    .from("wa_contacts")
    .upsert(
      { e164: ev.from, profile_id: profile?.id ?? null, user_id: userId, last_inbound_at: now },
      { onConflict: "e164" },
    )
    .select("*")
    .single();
  if (error || !data) throw new Error(`wa_contacts upsert failed: ${error?.message}`);
  return data;
}

export async function handleInbound(deps: WaDeps, ev: InboundEvent): Promise<void> {
  // Replies follow the language the owner writes in (Hindi or English commands both work); posts follow the profile's
  // language setting. The chat language is remembered in the conversation state for buttons and digits (D-025).
  const { data: p } = await deps.db
    .from("profiles")
    .select("primary_lang")
    .eq("whatsapp_e164", ev.from)
    .eq("active", true)
    .limit(1)
    .maybeSingle();
  const { data: c } = await deps.db
    .from("wa_contacts")
    .select("state_context")
    .eq("e164", ev.from)
    .maybeSingle();
  const ctx = (c?.state_context ?? {}) as Record<string, unknown>;
  const said = detectLang(
    ev.type === "text"
      ? ev.text
      : ev.type === "button"
        ? ev.title
        : ev.type === "image"
          ? ev.caption
          : null,
  );
  const stored = ctx.ui_lang === "en" || ctx.ui_lang === "hi" ? ctx.ui_lang : null;
  const lang: "hi" | "en" = said ?? stored ?? (p?.primary_lang === "en" ? "en" : "hi");
  if (c && p && said && said !== stored)
    await deps.db
      .from("wa_contacts")
      .update({ state_context: nj({ ...ctx, ui_lang: said }) })
      .eq("e164", ev.from);
  return runWithLang(lang, () => handleInboundInner(deps, ev));
}

async function handleInboundInner(deps: WaDeps, ev: InboundEvent): Promise<void> {
  let contact = await resolveContact(deps, ev);
  const who = redactPhone(ev.from);
  const say = (purpose: SendPurpose, body: string, profileId = contact.profile_id) =>
    sendWa(deps, { to: ev.from, profileId, purpose, payload: { kind: "text", body } });

  if (!contact.profile_id) {
    // Unknown number: one polite message per day, nothing else.
    const today = istDate(deps.clock());
    const ctx = (contact.state_context ?? {}) as { notice_date?: string };
    if (ctx.notice_date !== today) {
      await setState(deps, contact.e164, "idle", { notice_date: today });
      await say(
        "prompt",
        `${runWithLang("hi", () => copy.notRegistered)}\n${runWithLang("en", () => copy.notRegistered)}`,
        null,
      );
    }
    log.info("whatsapp message from an unregistered number", { from: who });
    return;
  }

  // Expire stale conversation state; an idle recap buffer is turned into a recap.
  if (
    contact.state !== "idle" &&
    contact.state_expires_at &&
    Date.parse(contact.state_expires_at) < deps.clock().getTime()
  ) {
    if (contact.state === "collecting_recap") await finalizeRecap(deps, contact);
    else await setState(deps, contact.e164, "idle", {});
    contact = { ...contact, state: "idle", state_context: {}, state_expires_at: null };
  }
  const profileId = contact.profile_id!;
  const userId = contact.user_id;
  const ctx = (contact.state_context ?? {}) as {
    postId?: string;
    revisionId?: string;
    photoIds?: string[];
  };

  // WhatsApp Web / Desktop sometimes delivers a button tap as an error object (code 131000).
  if (ev.type === "error") {
    await say("prompt", copy.webButtonHint);
    return;
  }

  if (ev.type === "button") {
    const parsed = parseButtonId(ev.id);
    if (parsed) return cardAction(deps, contact, ev, parsed.action, parsed.revisionId);
    const menu = parseMenuButton(ev.id);
    if (menu === "brief") return runBrief(deps, contact, ev);
    if (menu === "new") return startNewPost(deps, contact, ev);
    if (menu === "profile") return startProfile(deps, contact, ev);
    if (menu === "scene" || menu === "plain")
      return chooseScene(deps, contact, ev, menu === "scene");
    // quick-reply of the brief_ready template ("आज की पोस्ट देखें")
    if (ev.id === "brief" || parseCommand(ev.title ?? "") === "brief")
      return runBrief(deps, contact, ev);
    return void (await say("help", copy.help));
  }

  if (ev.type === "image") {
    if (contact.state === "profile_photo") return handleProfilePhoto(deps, contact, ev);
    return handleImage(deps, contact, ev);
  }

  if (ev.type === "audio") {
    // AC6: a voice note is a change request for the awaiting / most recent draft; audio is transcribed then deleted.
    const target = await changeTarget(deps, contact, ctx);
    if (!target) return void (await say("help", copy.help));
    return createChangeRequest(deps, contact, ev, target.postId, target.revisionId, {
      audioPath: `wa:${ev.mediaId}`,
    });
  }

  if (ev.type === "other") return void (await say("help", copy.help));

  // ---- text ----
  const command = parseCommand(ev.text);

  // Guided flows (profile setup, new post). "0" / "रद्द" always leaves them.
  if (
    command === "cancel" &&
    [
      "profile_menu",
      "profile_field",
      "profile_photo",
      "newpost_pick",
      "newpost_topic",
      "awaiting_scene",
    ].includes(contact.state)
  ) {
    await setState(deps, contact.e164, "idle", {});
    return void (await say("prompt", copy.cancelled));
  }
  // In the number-menu states an explicit command ("menu", "profile", "new post") leaves the flow and runs.
  if (["profile_menu", "newpost_pick", "awaiting_scene"].includes(contact.state)) {
    if (command === "menu") return sendMenu(deps, contact, ev);
    if (command === "profile") return startProfile(deps, contact, ev);
    if (command === "newpost") return startNewPost(deps, contact, ev);
  }
  if (contact.state === "profile_menu") return profileMenuChoice(deps, contact, ev);
  if (contact.state === "profile_field") return profileFieldValue(deps, contact, ev);
  if (contact.state === "newpost_pick") return newPostPick(deps, contact, ev);
  if (contact.state === "newpost_topic") return newPostTopic(deps, contact, ev);
  if (contact.state === "awaiting_scene") {
    const n = ev.text.trim();
    if (n === "1" || n === "2") return chooseScene(deps, contact, ev, n === "1");
    return void (await say("prompt", copy.chooseNumber));
  }
  if (command === "menu") return sendMenu(deps, contact, ev);
  if (command === "profile") return startProfile(deps, contact, ev);
  if (command === "newpost") return startNewPost(deps, contact, ev);

  if (contact.state === "collecting_recap") {
    if (command === "done") return finalizeRecap(deps, contact, true);
    await say("prompt", copy.recapCollecting((ctx.photoIds ?? []).length));
    return;
  }

  if (command === "login") return sendLogin(deps, contact, ev);
  if (command === "help") return void (await say("help", copy.help));
  if (command === "shared") return markShared(deps, contact, ev);

  if (contact.state === "awaiting_change" && ctx.postId && ctx.revisionId) {
    return createChangeRequest(deps, contact, ev, ctx.postId, ctx.revisionId, { text: ev.text });
  }

  // Typed 1 / 2 / 3 for the most recent card (the workaround for the error-131000 button taps).
  const card = await latestCard(deps, ev.from);
  const choice = parseCardChoice(ev.text);
  if (card && choice)
    return cardAction(
      deps,
      contact,
      ev,
      choice === "approve" ? "appr" : choice === "change" ? "chg" : "skip",
      card,
    );
  if (command === "brief") return runBrief(deps, contact, ev);

  // Any other text is a change request for the most recent draft card (< 2 h), else help.
  if (card) {
    const { data: rev } = await deps.db
      .from("revisions")
      .select("post_id")
      .eq("id", card)
      .maybeSingle();
    if (rev) return createChangeRequest(deps, contact, ev, rev.post_id, card, { text: ev.text });
  }
  void profileId;
  void userId;
  await say("help", copy.help);
}

async function setState(
  deps: WaDeps,
  e164: string,
  state: string,
  context: Record<string, unknown>,
  minutes?: number,
) {
  await deps.db
    .from("wa_contacts")
    .update({
      state,
      state_context: nj({ ...context, ui_lang: currentLang() }), // the chat language survives every state change
      state_expires_at: minutes
        ? new Date(deps.clock().getTime() + minutes * 60_000).toISOString()
        : null,
    })
    .eq("e164", e164);
}

async function latestCard(deps: WaDeps, e164: string): Promise<string | null> {
  const since = new Date(deps.clock().getTime() - RECENT_CARD_MS).toISOString();
  const { data } = await deps.db
    .from("wa_messages")
    .select("ref_revision_id")
    .eq("direction", "out")
    .eq("purpose", "draft_card")
    .eq("e164", e164)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0]?.ref_revision_id ?? null;
}

async function runBrief(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  await sendBriefCards(deps, {
    to: ev.from,
    profileId: contact.profile_id!,
    date: istDate(deps.clock()),
  });
}

async function cardAction(
  deps: WaDeps,
  contact: Contact,
  ev: InboundEvent,
  action: "appr" | "chg" | "skip" | "keep",
  revisionId: string,
) {
  const say = (purpose: SendPurpose, body: string) =>
    sendWa(deps, {
      to: ev.from,
      profileId: contact.profile_id,
      purpose,
      payload: { kind: "text", body },
    });
  const { data: rev } = await deps.db
    .from("revisions")
    .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
    .eq("id", revisionId)
    .maybeSingle();
  const { data: post } = rev
    ? await deps.db
        .from("posts")
        .select("id, profile_id, status, current_revision_id, local_date, occasion_id")
        .eq("id", rev.post_id)
        .single()
    : { data: null };
  // Someone else's (or no) revision: never act on it, never reveal anything about it.
  if (!rev || !post || post.profile_id !== contact.profile_id)
    return void (await say("help", copy.help));

  // AC7: a button for an older revision is rejected with a friendly message and the current draft follows.
  if (post.current_revision_id !== revisionId) {
    await say("stale", copy.stale);
    if (post.current_revision_id) {
      const { data: cur } = await deps.db
        .from("revisions")
        .select("id, post_id, headline, caption, render_status, poster_paths, ai_meta")
        .eq("id", post.current_revision_id)
        .single();
      const { data: occ } = post.occasion_id
        ? await deps.db
            .from("occasions")
            .select("name_hi, name_en")
            .eq("id", post.occasion_id)
            .single()
        : { data: null };
      if (cur && cur.render_status === "done")
        await sendDraftCard(deps, {
          to: ev.from,
          profileId: post.profile_id,
          localDate: post.local_date,
          occasionName: pick(occ?.name_hi ?? "", occ?.name_en),
          revision: cur,
        });
    }
    return;
  }

  if (action === "appr") {
    if (!contact.user_id) return void (await say("error", copy.error));
    try {
      await approveRevision(deps.db, {
        revisionId,
        userId: contact.user_id,
        channel: "whatsapp",
        onBehalf: false,
      });
    } catch (e) {
      if (e instanceof StaleRevisionError) return void (await say("stale", copy.stale));
      if (e instanceof ConflictError)
        return void (await say(
          "prompt",
          e.code === "post_skipped"
            ? copy.postSkipped
            : e.code === "election_review_required"
              ? copy.electionReview
              : copy.postNotReady,
        ));
      if (e instanceof ForbiddenError) return void (await say("help", copy.help));
      throw e;
    }
    await sendFinalPoster(deps, {
      to: ev.from,
      profileId: post.profile_id,
      userId: contact.user_id,
      postId: post.id,
      revision: rev,
    });
    return;
  }

  if (action === "chg") {
    await setState(
      deps,
      contact.e164,
      "awaiting_change",
      { postId: post.id, revisionId },
      ASK_CHANGE_MINUTES,
    );
    await say("ask_change", copy.askChange);
    return;
  }

  if (action === "keep") return void (await say("prompt", copy.keepDone));

  // skip
  try {
    await setSkipped(deps.db, post.id, true);
    await say("prompt", copy.skipDone);
  } catch (e) {
    if (e instanceof ConflictError) return void (await say("prompt", copy.postSkipped));
    throw e;
  }
}

async function changeTarget(
  deps: WaDeps,
  contact: Contact,
  ctx: { postId?: string; revisionId?: string },
): Promise<{ postId: string; revisionId: string } | null> {
  if (contact.state === "awaiting_change" && ctx.postId && ctx.revisionId)
    return { postId: ctx.postId, revisionId: ctx.revisionId };
  const card = await latestCard(deps, contact.e164);
  if (!card) return null;
  const { data: rev } = await deps.db
    .from("revisions")
    .select("post_id")
    .eq("id", card)
    .maybeSingle();
  return rev ? { postId: rev.post_id, revisionId: card } : null;
}

async function createChangeRequest(
  deps: WaDeps,
  contact: Contact,
  ev: InboundEvent,
  postId: string,
  baseRevisionId: string,
  input: { text?: string; audioPath?: string },
) {
  try {
    await createRequestCore(deps.db, deps.enqueue, {
      postId,
      baseRevisionId,
      channel: "whatsapp",
      text: input.text,
      audioPath: input.audioPath,
      userId: contact.user_id,
    });
  } catch (e) {
    if (e instanceof StaleRevisionError)
      return void (await sendWa(deps, {
        to: ev.from,
        profileId: contact.profile_id,
        purpose: "stale",
        payload: { kind: "text", body: copy.stale },
      }));
    throw e;
  }
  await setState(deps, contact.e164, "idle", {});
  await sendWa(deps, {
    to: ev.from,
    profileId: contact.profile_id,
    purpose: "working",
    payload: { kind: "text", body: copy.working },
  });
}

async function sendLogin(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  const since = new Date(deps.clock().getTime() - 3_600_000).toISOString();
  const { count } = await deps.db
    .from("device_links")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", contact.profile_id!)
    .gte("created_at", since);
  if ((count ?? 0) >= LOGIN_PER_HOUR) {
    await sendWa(deps, {
      to: ev.from,
      profileId: contact.profile_id,
      purpose: "prompt",
      payload: { kind: "text", body: copy.loginLimited },
    });
    return;
  }
  const link = await createDeviceLink(deps.db, {
    profileId: contact.profile_id!,
    createdBy: null,
    ttlMinutes: deps.deviceLinkTtlMinutes,
  });
  await sendWa(deps, {
    to: ev.from,
    profileId: contact.profile_id,
    purpose: "login_link",
    payload: {
      kind: "text",
      body: copy.loginLink(`${deps.appUrl}/link/${link.token}`, deps.deviceLinkTtlMinutes),
    },
  });
}

/** "भेज दिया": the user says they shared the final poster (within 2 h) → user_marked_shared (D-007). */
async function markShared(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  const since = new Date(deps.clock().getTime() - SHARED_WINDOW_MS).toISOString();
  const { data } = await deps.db
    .from("wa_messages")
    .select("ref_revision_id")
    .eq("direction", "out")
    .eq("purpose", "final_poster")
    .eq("e164", ev.from)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  const revisionId = data?.[0]?.ref_revision_id;
  const { data: rev } = revisionId
    ? await deps.db.from("revisions").select("post_id").eq("id", revisionId).maybeSingle()
    : { data: null };
  if (!revisionId || !rev)
    return void (await sendWa(deps, {
      to: ev.from,
      profileId: contact.profile_id,
      purpose: "help",
      payload: { kind: "text", body: copy.help },
    }));
  await recordExport(deps.db, {
    postId: rev.post_id,
    revisionId,
    kind: "user_marked_shared",
    channel: "whatsapp",
    ok: true,
    clientEventId: `wa-shared:${ev.wamid}`,
    userId: contact.user_id,
  });
  await sendWa(deps, {
    to: ev.from,
    profileId: contact.profile_id,
    purpose: "prompt",
    payload: { kind: "text", body: copy.sharedThanks },
  });
}

/** AC8: every photo received over WhatsApp lands as `pending` and is never used in a poster until approved. */
async function storePhoto(
  deps: WaDeps,
  contact: Contact,
  mediaId: string,
): Promise<{ id: string; duplicate: boolean } | "too_big" | null> {
  if (!deps.client) return null;
  const { data, mime } = await deps.client.downloadMedia(mediaId);
  try {
    return await ingestPhotoBytes(deps.db, deps.enqueue, {
      profileId: contact.profile_id!,
      data,
      mime,
      source: "whatsapp",
    });
  } catch (e) {
    if (e instanceof PhotoError) return e.code === "too_big" ? "too_big" : null;
    throw e;
  }
}

async function handleImage(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "image" }>,
) {
  const say = (purpose: SendPurpose, body: string) =>
    sendWa(deps, {
      to: ev.from,
      profileId: contact.profile_id,
      purpose,
      payload: { kind: "text", body },
    });
  let stored: Awaited<ReturnType<typeof storePhoto>>;
  try {
    stored = await storePhoto(deps, contact, ev.mediaId);
  } catch (e) {
    log.warn("whatsapp photo ingest failed", {
      from: redactPhone(ev.from),
      err: e instanceof Error ? e.message.slice(0, 100) : "error",
    });
    return void (await say("error", copy.photoFailed));
  }
  if (stored === "too_big") return void (await say("prompt", copy.photoTooBig));
  if (!stored) return void (await say("error", copy.photoFailed));

  const ctx = (contact.state_context ?? {}) as { photoIds?: string[] };
  if (contact.state === "collecting_recap" || isRecapCaption(ev.caption)) {
    const photoIds = [
      ...new Set([
        ...(contact.state === "collecting_recap" ? (ctx.photoIds ?? []) : []),
        stored.id,
      ]),
    ];
    await setState(deps, contact.e164, "collecting_recap", { photoIds }, RECAP_IDLE_MINUTES);
    return void (await say("prompt", copy.recapCollecting(photoIds.length)));
  }
  await say("photo_received", copy.photoReceived);
}

/** Turns the collected recap photos into a `recaps` row (the recap itself is built in M8). */
export async function finalizeRecap(deps: WaDeps, contact: Contact, notify = false) {
  const ctx = (contact.state_context ?? {}) as { photoIds?: string[] };
  const photoIds = ctx.photoIds ?? [];
  await setState(deps, contact.e164, "idle", {});
  if (!photoIds.length || !contact.profile_id) return;
  if (photoIds.length < MIN_RECAP_PHOTOS) {
    await sendWa(deps, {
      to: contact.e164,
      profileId: contact.profile_id,
      purpose: "prompt",
      payload: { kind: "text", body: copy.recapTooFew(photoIds.length) },
    });
    return;
  }
  await createRecap(deps.db, deps.enqueue, {
    profileId: contact.profile_id,
    photoIds,
    userId: contact.user_id,
    notify: "whatsapp",
  }).catch(async (e) => {
    log.warn("recap not created", { err: e instanceof Error ? e.message.slice(0, 80) : "error" });
    await sendWa(deps, {
      to: contact.e164,
      profileId: contact.profile_id,
      purpose: "prompt",
      payload: { kind: "text", body: copy.error },
    });
    return null;
  });
  await sendWa(deps, {
    to: contact.e164,
    profileId: contact.profile_id,
    purpose: "prompt",
    payload: { kind: "text", body: copy.recapCreated(photoIds.length) },
  });
  void notify;
}

/** Tick helper: recap buffers idle for 10 minutes become recaps even if the user sends nothing more. */
export async function finalizeIdleRecaps(deps: WaDeps): Promise<number> {
  const { data } = await deps.db
    .from("wa_contacts")
    .select("*")
    .eq("state", "collecting_recap")
    .lt("state_expires_at", deps.clock().toISOString());
  for (const c of data ?? [])
    await runWithLang(await profileLang(deps.db, c.profile_id), () => finalizeRecap(deps, c));
  return data?.length ?? 0;
}

// ---------------------------------------------------------------------------------------------------------------
// D-024: richer WhatsApp: main menu, profile setup, posts and pictures on demand.

const FLOW_MINUTES = 30;
const DEVANAGARI = /[\u0900-\u097F]/;
const clean = (t: string) =>
  t
    .normalize("NFC")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sayTo = (deps: WaDeps, contact: Contact, to: string, purpose: SendPurpose, body: string) =>
  sendWa(deps, { to, profileId: contact.profile_id, purpose, payload: { kind: "text", body } });

async function sendMenu(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  const { data: p } = await deps.db
    .from("profiles")
    .select("name_hi, name_en")
    .eq("id", contact.profile_id!)
    .single();
  await setState(deps, contact.e164, "idle", {});
  await sendWa(deps, {
    to: ev.from,
    profileId: contact.profile_id,
    purpose: "prompt",
    payload: {
      kind: "buttons",
      body: copy.menuBody(pick(p?.name_hi ?? "", p?.name_en)),
      buttons: [
        { id: "m:brief", title: copy.menuButtons.brief },
        { id: "m:new", title: copy.menuButtons.new },
        { id: "m:profile", title: copy.menuButtons.profile },
      ],
    },
  });
}

async function startProfile(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  const { data: p } = await deps.db
    .from("profiles")
    .select("*")
    .eq("id", contact.profile_id!)
    .single();
  if (!p) return;
  let photo: string = copy.noProfilePhoto;
  if (p.profile_photo_id) {
    const { data: ph } = await deps.db
      .from("photos")
      .select("status")
      .eq("id", p.profile_photo_id)
      .maybeSingle();
    photo = ph?.status === "approved" ? copy.profilePhotoOk : copy.profilePhotoPending;
  }
  await setState(deps, contact.e164, "profile_menu", {}, FLOW_MINUTES);
  await sayTo(
    deps,
    contact,
    ev.from,
    "prompt",
    copy.profileMenu({
      name: pick(p.name_hi || p.name_en || "—", p.name_en || p.name_hi || "—"),
      designation: pick(
        p.designation_hi || p.designation_en || "—",
        p.designation_en || p.designation_hi || "—",
      ),
      constituency: pick(
        p.constituency_hi || p.constituency_en || "—",
        p.constituency_en || p.constituency_hi || "—",
      ),
      lang: p.primary_lang === "en" ? "English" : "हिंदी",
      photo,
    }),
  );
}

const FIELDS = {
  "1": "name",
  "2": "designation",
  "3": "constituency",
  "4": "lang",
  "5": "photo",
} as const;

async function profileMenuChoice(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "text" }>,
) {
  const field = FIELDS[ev.text.trim() as keyof typeof FIELDS];
  if (!field) return void (await sayTo(deps, contact, ev.from, "prompt", copy.chooseNumber));
  await setState(
    deps,
    contact.e164,
    field === "photo" ? "profile_photo" : "profile_field",
    { field },
    FLOW_MINUTES,
  );
  await sayTo(deps, contact, ev.from, "prompt", copy.askField[field]);
}

async function profileFieldValue(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "text" }>,
) {
  const field = ((contact.state_context ?? {}) as { field?: keyof typeof copy.askField }).field;
  const profileId = contact.profile_id!;
  if (field === "lang") {
    const n = ev.text.trim();
    const lang = n === "1" ? "hi" : n === "2" ? "en" : null;
    if (!lang) return void (await sayTo(deps, contact, ev.from, "prompt", copy.langInvalid));
    const { data: p } = await deps.db
      .from("profiles")
      .select("caption_langs")
      .eq("id", profileId)
      .single();
    const langs: ("hi" | "en")[] = [...new Set<"hi" | "en">([lang, ...(p?.caption_langs ?? [])])];
    await deps.db
      .from("profiles")
      .update({ primary_lang: lang, caption_langs: langs })
      .eq("id", profileId);
  } else if (field === "name" || field === "designation" || field === "constituency") {
    const v = clean(ev.text);
    if ([...v].length < 2 || [...v].length > 80 || /https?:\/\//i.test(v))
      return void (await sayTo(deps, contact, ev.from, "prompt", copy.fieldInvalid));
    const hi = DEVANAGARI.test(v);
    const patch =
      field === "name"
        ? hi
          ? { name_hi: v }
          : { name_en: v }
        : field === "designation"
          ? hi
            ? { designation_hi: v }
            : { designation_en: v }
          : hi
            ? { constituency_hi: v }
            : { constituency_en: v };
    await deps.db.from("profiles").update(patch).eq("id", profileId);
  } else {
    return void (await sayTo(deps, contact, ev.from, "help", copy.help));
  }
  await sayTo(deps, contact, ev.from, "prompt", copy.fieldSaved);
  await startProfile(deps, { ...contact, state: "idle" }, ev);
}

async function handleProfilePhoto(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "image" }>,
) {
  let stored: Awaited<ReturnType<typeof storePhoto>>;
  try {
    stored = await storePhoto(deps, contact, ev.mediaId);
  } catch {
    return void (await sayTo(deps, contact, ev.from, "error", copy.photoFailed));
  }
  if (stored === "too_big")
    return void (await sayTo(deps, contact, ev.from, "prompt", copy.photoTooBig));
  if (!stored) return void (await sayTo(deps, contact, ev.from, "error", copy.photoFailed));
  // The photo stays `pending` until approved in the app (AC8); the profile just remembers which one is "me".
  await deps.db
    .from("profiles")
    .update({ profile_photo_id: stored.id })
    .eq("id", contact.profile_id!);
  await setState(deps, contact.e164, "idle", {});
  await sayTo(deps, contact, ev.from, "photo_received", copy.profilePhotoSaved);
  await sendLogin(deps, contact, ev);
}

async function startNewPost(deps: WaDeps, contact: Contact, ev: InboundEvent) {
  const list = await upcomingOccasions(deps.db, contact.profile_id!, istDate(deps.clock()));
  if (!list.length) {
    await setState(deps, contact.e164, "newpost_topic", {}, FLOW_MINUTES);
    await sayTo(deps, contact, ev.from, "prompt", copy.newPostNone);
    return void (await sayTo(deps, contact, ev.from, "prompt", copy.askTopic));
  }
  await setState(
    deps,
    contact.e164,
    "newpost_pick",
    { occasions: list.map((o) => o.id) },
    FLOW_MINUTES,
  );
  const lines = list.map(
    (o, i) =>
      `${i + 1}. ${pick(o.name_hi, o.name_en)} (${o.observed_on.slice(8)}/${o.observed_on.slice(5, 7)})`,
  );
  await sayTo(deps, contact, ev.from, "prompt", copy.newPostIntro(lines));
}

async function newPostPick(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "text" }>,
) {
  const ids = ((contact.state_context ?? {}) as { occasions?: string[] }).occasions ?? [];
  const n = Number(ev.text.trim());
  if (!Number.isInteger(n) || n < 1 || n > ids.length + 1)
    return void (await sayTo(deps, contact, ev.from, "prompt", copy.chooseNumber));
  if (n === ids.length + 1) {
    await setState(deps, contact.e164, "newpost_topic", {}, FLOW_MINUTES);
    return void (await sayTo(deps, contact, ev.from, "prompt", copy.askTopic));
  }
  await askScene(deps, contact, ev, { occasionId: ids[n - 1]! });
}

async function newPostTopic(
  deps: WaDeps,
  contact: Contact,
  ev: Extract<InboundEvent, { type: "text" }>,
) {
  const topic = clean(ev.text);
  if ([...topic].length < 3 || [...topic].length > 400)
    return void (await sayTo(deps, contact, ev.from, "prompt", copy.topicTooLong));
  await askScene(deps, contact, ev, { topic });
}

async function askScene(
  deps: WaDeps,
  contact: Contact,
  ev: InboundEvent,
  what: { occasionId?: string; topic?: string },
) {
  await setState(deps, contact.e164, "awaiting_scene", what, FLOW_MINUTES);
  await sendWa(deps, {
    to: ev.from,
    profileId: contact.profile_id,
    purpose: "prompt",
    payload: {
      kind: "buttons",
      body: `${copy.askScene}\n(1 = ${copy.sceneButtons.scene}, 2 = ${copy.sceneButtons.plain})`,
      buttons: [
        { id: "s:scene", title: copy.sceneButtons.scene },
        { id: "s:plain", title: copy.sceneButtons.plain },
      ],
    },
  });
}

async function chooseScene(deps: WaDeps, contact: Contact, ev: InboundEvent, scene: boolean) {
  const what = (contact.state_context ?? {}) as { occasionId?: string; topic?: string };
  if (contact.state !== "awaiting_scene" || (!what.occasionId && !what.topic))
    return void (await sayTo(deps, contact, ev.from, "help", copy.help));
  await setState(deps, contact.e164, "idle", {});
  await deps.enqueue({
    type: "custom_post",
    key: `custom:${ev.wamid}`,
    payload: {
      profileId: contact.profile_id,
      occasionId: what.occasionId ?? null,
      topic: what.topic ?? null,
      scene,
      userId: contact.user_id,
      ref: ev.wamid,
      notify: "whatsapp",
    },
  });
  await sayTo(deps, contact, ev.from, "working", copy.generating);
}
