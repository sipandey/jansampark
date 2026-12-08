import { afterEach, describe, expect, it, vi } from "vitest";
import { clerkEnabled, devSkipClerk } from "@/lib/auth/clerk";

// D-036: the local Clerk bypass must never switch on outside `next dev`.
describe("DEV_SKIP_CLERK (D-036)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const keys = () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_x");
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_x");
    vi.stubEnv("VERCEL_ENV", "");
  };

  it("turns Clerk off under next dev when set to 1", () => {
    keys();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_SKIP_CLERK", "1");
    expect(devSkipClerk()).toBe(true);
    expect(clerkEnabled()).toBe(false);
  });

  it("is ignored in a production build", () => {
    keys();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_SKIP_CLERK", "1");
    expect(clerkEnabled()).toBe(true);
  });

  it("is ignored on Vercel, even in a development build", () => {
    keys();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("DEV_SKIP_CLERK", "1");
    expect(clerkEnabled()).toBe(true);
  });

  it("needs exactly 1, and leaves Clerk on when unset", () => {
    keys();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_SKIP_CLERK", "true");
    expect(clerkEnabled()).toBe(true);
    vi.stubEnv("DEV_SKIP_CLERK", "");
    expect(clerkEnabled()).toBe(true);
  });
});
