import { describe, expect, it } from "vitest";
import { createLogger, redactPhone } from "@/lib/log";

function capture() {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger({}, { level: "debug", write: (l) => lines.push(JSON.parse(l)) });
  return { lines, logger };
}

describe("logger redaction", () => {
  it("masks phone numbers to the last 4 digits", () => {
    expect(redactPhone("+919876543210")).toBe("****3210");
  });

  it("redacts secrets, phone numbers and photo URLs, including nested", () => {
    const { lines, logger } = capture();
    logger.info("evt", {
      phone: "+919876543210",
      access_token: "abc",
      nested: { photo_url: "https://x/y.jpg", ok: 1 },
    });
    expect(lines[0]).toMatchObject({
      phone: "****3210",
      access_token: "[redacted]",
      nested: { photo_url: "[redacted]", ok: 1 },
    });
  });

  it("respects level and child bindings", () => {
    const lines: string[] = [];
    const logger = createLogger({}, { level: "warn", write: (l) => lines.push(l) });
    logger.info("hidden");
    logger.child({ jobId: "j1" }).warn("shown");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ msg: "shown", jobId: "j1" });
  });
});
