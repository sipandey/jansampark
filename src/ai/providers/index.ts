import type { Config } from "@/lib/config";
import type { Db } from "@/lib/db/service";
import { AiClient, type AiClientDeps, type AiTransport } from "../client";
import { PROVIDER_RATES, type Rate, type Tier } from "../pricing";
import { anthropicTransport } from "./anthropic";
import { geminiTransport } from "./gemini";
import { openaiTransport } from "./openai";

// D-026: the AI provider is chosen by env only. LLM_PROVIDER runs the text tasks (ranking, captions, requests, recaps,
// tagging, compliance, style); voice notes and scene pictures use LLM_TRANSCRIBE_PROVIDER / LLM_IMAGE_PROVIDER, which
// default to LLM_PROVIDER. A capability nobody can serve is simply absent: the features fall back as they do without AI.

export type Provider = "gemini" | "openai" | "anthropic";

interface ProviderModels {
  text: string;
  lite: string;
  transcribe?: string;
  image?: string;
}

/** Provider default models. 👤 Check the OpenAI ids against your account; override any of them with LLM_MODEL_*. */
export function defaultModels(p: Provider, cfg: Config): ProviderModels {
  switch (p) {
    case "gemini":
      return {
        text: cfg.GEMINI_MODEL_TEXT,
        lite: cfg.GEMINI_MODEL_TEXT_LITE,
        transcribe: cfg.GEMINI_MODEL_TRANSCRIBE,
        image: cfg.GEMINI_MODEL_IMAGE,
      };
    case "openai":
      return {
        text: "gpt-5",
        lite: "gpt-5-mini",
        transcribe: "gpt-4o-transcribe",
        image: "gpt-image-1",
      };
    case "anthropic":
      return { text: "claude-opus-5-5", lite: "claude-haiku-5-5" }; // no audio input, no image generation
  }
}

function transportFor(p: Provider, cfg: Config): AiTransport | null {
  switch (p) {
    case "gemini":
      return cfg.GEMINI_API_KEY ? geminiTransport(cfg.GEMINI_API_KEY) : null;
    case "openai":
      return cfg.OPENAI_API_KEY
        ? openaiTransport({ apiKey: cfg.OPENAI_API_KEY, baseURL: cfg.OPENAI_BASE_URL })
        : null;
    case "anthropic":
      return cfg.ANTHROPIC_API_KEY ? anthropicTransport({ apiKey: cfg.ANTHROPIC_API_KEY }) : null;
  }
}

export interface ResolvedAi {
  transport: AiTransport;
  models: AiClientDeps["models"];
  rates: Partial<Record<Tier, Rate>>;
  providers: { text: Provider; transcribe: Provider | null; image: Provider | null };
}

/** Build the transport mix from env. `null` when the text provider has no key (deterministic fallbacks everywhere). */
export function resolveAi(
  cfg: Config,
  make: typeof transportFor = transportFor,
): ResolvedAi | null {
  const textP = cfg.LLM_PROVIDER;
  const text = make(textP, cfg);
  if (!text) return null;
  const pick = (p: Provider) => (p === textP ? text : make(p, cfg));

  const trP = cfg.LLM_TRANSCRIBE_PROVIDER ?? textP;
  const tr = pick(trP);
  const transcribe = tr?.transcribe ? tr : null;
  const imgP = cfg.LLM_IMAGE_PROVIDER ?? textP;
  const img = pick(imgP);
  const image = img?.generateImage ? img : null;

  const tm = defaultModels(textP, cfg);
  const trm = defaultModels(trP, cfg);
  const im = defaultModels(imgP, cfg);
  const transport: AiTransport = {
    provider: textP,
    generate: (req) => text.generate(req),
    ...(transcribe ? { transcribe: (req) => transcribe.transcribe!(req) } : {}),
    ...(image ? { generateImage: (req) => image.generateImage!(req) } : {}),
  };
  const models: AiClientDeps["models"] = {
    text: cfg.LLM_MODEL_TEXT ?? tm.text,
    lite: cfg.LLM_MODEL_TEXT_LITE ?? tm.lite,
    transcribe: cfg.LLM_MODEL_TRANSCRIBE ?? trm.transcribe ?? "",
    ...(image ? { image: cfg.LLM_MODEL_IMAGE ?? im.image } : {}),
    // Gemini's lite model also hears audio: a second chance when the transcription model is busy.
    ...(transcribe && trP === "gemini"
      ? { transcribeFallback: defaultModels("gemini", cfg).lite }
      : {}),
  };
  const rates: Partial<Record<Tier, Rate>> = {
    text: PROVIDER_RATES[textP]?.text,
    lite: PROVIDER_RATES[textP]?.lite,
    transcribe: PROVIDER_RATES[trP]?.transcribe,
    image: PROVIDER_RATES[imgP]?.image,
  };
  for (const k of Object.keys(rates) as Tier[]) if (!rates[k]) delete rates[k];
  return {
    transport,
    models,
    rates,
    providers: { text: textP, transcribe: transcribe ? trP : null, image: image ? imgP : null },
  };
}

export function createAiClient(db: Db, cfg: Config): AiClient | null {
  const r = resolveAi(cfg);
  return r ? new AiClient({ db, transport: r.transport, models: r.models, rates: r.rates }) : null;
}
