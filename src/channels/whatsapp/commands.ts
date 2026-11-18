// Text commands (docs/05). Matching is on the whole trimmed message, case-insensitive, ignoring punctuation.

const norm = (s: string) => {
  const t = s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  return t.replace(/[.!?।,\s]+$/g, "") || t; // a lone "?" stays "?"
};

const BRIEF = new Set([
  "brief",
  "today",
  "todays posts",
  "today's posts",
  "show today",
  "posts",
  "आज",
  "आज की पोस्ट",
  "आज की पोस्ट देखें",
  "1",
]);
const LOGIN = new Set(["login", "लॉगिन", "लॉग इन", "लोगिन"]);
const HELP = new Set(["help", "commands", "what can you do", "मदद", "सहायता", "?"]);
const SHARED = new Set([
  "shared",
  "sent",
  "i shared it",
  "posted",
  "भेज दिया",
  "शेयर कर दिया",
  "भेज दी",
  "शेयर हो गया",
]);
const DONE = new Set(["done", "finished", "that's all", "हो गया", "बस", "खत्म", "ख़त्म"]);
const APPROVE = new Set(["1", "approve", "मंज़ूर", "मंजूर", "ok", "ओके"]);
const CHANGE = new Set(["2", "change", "बदलें", "बदलो", "बदलाव"]);
const SKIP = new Set(["3", "skip", "छोड़ें", "छोड़ो", "छोड़ दें"]);

const MENU = new Set(["menu", "मेनू", "मेन्यू", "hi", "hello", "hey", "नमस्ते", "नमस्कार", "start"]);
const PROFILE = new Set([
  "profile",
  "my profile",
  "edit profile",
  "प्रोफ़ाइल",
  "प्रोफाइल",
  "सेटअप",
  "setup",
  "मेरी प्रोफ़ाइल",
  "मेरी प्रोफाइल",
]);
const NEWPOST = new Set([
  "new post",
  "create post",
  "make a post",
  "create a post",
  "नई पोस्ट",
  "पोस्ट बनाओ",
  "पोस्ट बनाएं",
  "पोस्ट बनाएँ",
  "create",
  "बनाओ",
  "newpost",
]);
const CANCEL = new Set(["cancel", "रद्द", "रद्द करें", "वापस", "back", "0"]);

export type Command =
  "brief" | "login" | "help" | "shared" | "done" | "menu" | "profile" | "newpost" | "cancel" | null;
export type CardChoice = "approve" | "change" | "skip" | null;

export function parseCommand(text: string): Command {
  const t = norm(text);
  if (LOGIN.has(t)) return "login";
  if (HELP.has(t)) return "help";
  if (SHARED.has(t)) return "shared";
  if (DONE.has(t)) return "done";
  if (MENU.has(t)) return "menu";
  if (PROFILE.has(t)) return "profile";
  if (NEWPOST.has(t)) return "newpost";
  if (CANCEL.has(t)) return "cancel";
  if (BRIEF.has(t)) return "brief";
  return null;
}

/** Typed 1 / 2 / 3 (the WhatsApp Web workaround for the error-131000 button taps). */
export function parseCardChoice(text: string): CardChoice {
  const t = norm(text);
  if (t === "1") return "approve";
  if (t === "2") return "change";
  if (t === "3") return "skip";
  if (APPROVE.has(t)) return "approve";
  if (CHANGE.has(t)) return "change";
  if (SKIP.has(t)) return "skip";
  return null;
}

export const isRecapCaption = (caption: string | undefined): boolean =>
  /recap|रिकैप/i.test(caption ?? "");

/** Button ids carry the revision id: `appr:{rev}`, `chg:{rev}`, `skip:{rev}` (docs/05). */
export function parseButtonId(
  id: string,
): { action: "appr" | "chg" | "skip" | "keep"; revisionId: string } | null {
  const m = /^(appr|chg|skip|keep):([0-9a-f-]{36})$/.exec(id);
  return m ? { action: m[1] as "appr" | "chg" | "skip" | "keep", revisionId: m[2]! } : null;
}

export const buttonId = (action: "appr" | "chg" | "skip" | "keep", revisionId: string) =>
  `${action}:${revisionId}`;

/** Menu button ids: `m:brief`, `m:new`, `m:profile`; scene choice `s:scene` / `s:plain`. */
export function parseMenuButton(
  id: string,
): "brief" | "new" | "profile" | "scene" | "plain" | null {
  const m = /^[ms]:(brief|new|profile|scene|plain)$/.exec(id);
  return m ? (m[1] as "brief" | "new" | "profile" | "scene" | "plain") : null;
}
