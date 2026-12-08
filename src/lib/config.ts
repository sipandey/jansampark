import { z } from "zod";

// Empty strings in .env files mean "unset".
const optional = z
  .string()
  .optional()
  .transform((v) => (v === "" ? undefined : v));

export const envSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().default("http://127.0.0.1:54321"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  SUPABASE_DB_PASSWORD: optional,

  // LLM provider (D-026): switch by env only. Text tasks use LLM_PROVIDER; voice and scene pictures may use another
  // provider (Claude has neither). Model ids override the provider defaults in src/ai/providers/index.ts.
  LLM_PROVIDER: z.enum(["gemini", "openai", "anthropic"]).default("gemini"),
  LLM_TRANSCRIBE_PROVIDER: optional.pipe(z.enum(["gemini", "openai", "anthropic"]).optional()),
  LLM_IMAGE_PROVIDER: optional.pipe(z.enum(["gemini", "openai", "anthropic"]).optional()),
  LLM_MODEL_TEXT: optional,
  LLM_MODEL_TEXT_LITE: optional,
  LLM_MODEL_TRANSCRIBE: optional,
  LLM_MODEL_IMAGE: optional,
  OPENAI_API_KEY: optional,
  OPENAI_BASE_URL: optional,
  ANTHROPIC_API_KEY: optional,

  GEMINI_API_KEY: optional,
  GEMINI_MODEL_TEXT: z.string().min(1).default("gemini-3.8-flash"),
  GEMINI_MODEL_TEXT_LITE: z.string().min(1).default("gemini-3.1-flash-lite"),
  GEMINI_MODEL_TRANSCRIBE: z.string().min(1).default("gemini-3.5-transcribe"),
  GEMINI_MODEL_IMAGE: z.string().min(1).default("gemini-nano-banana-2.1"),
  AI_BUDGET_DEFAULT_PAISE: z.coerce.number().int().nonnegative().default(15000),

  WA_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default("v26.0"),
  WA_PHONE_NUMBER_ID: optional,
  WA_BUSINESS_ACCOUNT_ID: optional,
  WA_ACCESS_TOKEN: optional,
  WA_APP_SECRET: optional,
  WA_VERIFY_TOKEN: optional,
  WA_BRIEF_TEMPLATE: optional,
  WA_LOGIN_TEMPLATE: optional,
  WA_TEMPLATE_LANG: z.string().min(1).default("hi"),
  WA_ALLOWED_NUMBERS: optional.transform((v) =>
    v
      ? v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
  ),

  VAPID_PUBLIC_KEY: optional,
  VAPID_PRIVATE_KEY: optional,
  VAPID_SUBJECT: optional,

  VERCEL_ENV: optional,
  // D-036: "1" turns Clerk off under `pnpm dev` only (see src/lib/auth/clerk.ts); never set it on Vercel.
  DEV_SKIP_CLERK: optional,
  CRON_SECRET: optional,
  DEVICE_LINK_TTL_MIN: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type Config = z.infer<typeof envSchema>;

export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Report variable names only, never values (secrets rule).
    const names = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${names}`);
  }
  return result.data;
}

let cached: Config | undefined;

/** The only place application code reads process.env (CLAUDE.md rule 5). */
export function getConfig(): Config {
  cached ??= parseConfig(process.env);
  return cached;
}
