// Cost estimation for the per-profile AI budget (docs/06). 👤 These rates are PLACEHOLDERS: the Gemini
// pricing page must be checked and `verifiedOn` filled in before real budgets mean anything. They err high.
export const INR_PER_USD = 90; // approximate; update with the rates

export type Tier = "text" | "lite" | "transcribe" | "image";

export interface Rate {
  /** USD per million tokens. */
  inPerMTok: number;
  outPerMTok: number;
  /** ISO date the numbers were checked against the pricing page; null = never verified. */
  verifiedOn: string | null;
}

export const RATES: Record<Tier, Rate> = {
  text: { inPerMTok: 0.5, outPerMTok: 3.0, verifiedOn: null },
  lite: { inPerMTok: 0.15, outPerMTok: 0.6, verifiedOn: null },
  transcribe: { inPerMTok: 1.0, outPerMTok: 2.0, verifiedOn: null },
  image: { inPerMTok: 0.5, outPerMTok: 30.0, verifiedOn: null },
};

/** Estimated cost in whole paise (rounded up, minimum 1 for any real call). */
export function estimatePaise(tier: Tier, inputTokens: number, outputTokens: number): number {
  const r = RATES[tier];
  const usd = (inputTokens * r.inPerMTok + outputTokens * r.outPerMTok) / 1_000_000;
  return Math.max(1, Math.ceil(usd * INR_PER_USD * 100));
}

/** Rough token estimate before a call (Devanagari is token-heavy, so use a conservative divisor). */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 2.5);
