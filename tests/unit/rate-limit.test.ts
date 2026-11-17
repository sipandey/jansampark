import { beforeEach, describe, expect, it } from "vitest";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";

describe("rateLimit (M9)", () => {
  beforeEach(resetRateLimits);
  it("allows up to the limit inside a window, then refuses with a retry time", () => {
    for (let i = 0; i < 3; i++) expect(rateLimit("k", 3, 60_000, 1000).ok).toBe(true);
    const r = rateLimit("k", 3, 60_000, 1000);
    expect(r.ok).toBe(false);
    expect(r.retryAfterSeconds).toBe(60);
  });
  it("starts a new window afterwards and keeps keys apart", () => {
    for (let i = 0; i < 4; i++) rateLimit("a", 3, 1000, 0);
    expect(rateLimit("a", 3, 1000, 1001).ok).toBe(true);
    expect(rateLimit("b", 3, 1000, 0).ok).toBe(true);
  });
});
