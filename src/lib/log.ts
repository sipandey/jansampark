// Structured JSON logger with redaction (CLAUDE.md rule 5, docs/02 observability).
type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_KEY = /token|secret|password|authorization|api[_-]?key|service[_-]?role|cookie/i;
const PHOTO_URL_KEY = /photo.*url|image.*url|signed.*url/i;
const PHONE_KEY = /phone|msisdn|wa_?id|^from$|^to$/i;

export function redactPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length <= 4 ? "****" : `****${digits.slice(-4)}`;
}

export function redact(value: unknown, key = ""): unknown {
  if (SECRET_KEY.test(key) || PHOTO_URL_KEY.test(key)) return "[redacted]";
  if (PHONE_KEY.test(key) && typeof value === "string") return redactPhone(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, key));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  }
  return value;
}

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export function createLogger(
  bindings: Record<string, unknown> = {},
  opts: { level?: Level; write?: (line: string) => void } = {},
): Logger {
  const min = ORDER[opts.level ?? ((process.env.LOG_LEVEL as Level | undefined) || "info")] ?? 20;
  const write = opts.write ?? ((line: string) => console.log(line));
  const emit = (level: Level, msg: string, fields: Record<string, unknown> = {}) => {
    if (ORDER[level] < min) return;
    write(
      JSON.stringify({
        level,
        time: new Date().toISOString(),
        msg,
        ...(redact({ ...bindings, ...fields }) as Record<string, unknown>),
      }),
    );
  };
  return {
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (b) => createLogger({ ...bindings, ...b }, opts),
  };
}

export const log = createLogger();
