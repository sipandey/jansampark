// Text commands (docs/05). Matching is on the whole trimmed message, case-insensitive, ignoring punctuation.

const norm = (s: string) => {
  const t = s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  return t.replace(/[.!?।,\s]+$/g, "") || t; // a lone "?" stays "?"
};

const BRIEF = new Set(["brief", "आज", "आज की पोस्ट", "आज की पोस्ट देखें", "1"]);
const LOGIN = new Set(["login", "लॉगिन", "लॉग इन", "लोगिन"]);
const HELP = new Set(["help", "मदद", "सहायता", "?"]);
const SHARED = new Set(["shared", "भेज दिया", "शेयर कर दिया", "भेज दी", "शेयर हो गया"]);
const DONE = new Set(["done", "हो गया", "बस", "खत्म", "ख़त्म"]);
const APPROVE = new Set(["1", "approve", "मंज़ूर", "मंजूर", "ok", "ओके"]);
const CHANGE = new Set(["2", "change", "बदलें", "बदलो", "बदलाव"]);
const SKIP = new Set(["3", "skip", "छोड़ें", "छोड़ो", "छोड़ दें"]);

export type Command = "brief" | "login" | "help" | "shared" | "done" | null;
export type CardChoice = "approve" | "change" | "skip" | null;

export function parseCommand(text: string): Command {
  const t = norm(text);
  if (LOGIN.has(t)) return "login";
  if (HELP.has(t)) return "help";
  if (SHARED.has(t)) return "shared";
  if (DONE.has(t)) return "done";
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
