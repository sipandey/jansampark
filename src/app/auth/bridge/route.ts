import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { homeFor, linkClerkUser, sessionTokenFor } from "@/core/auth-bridge";
import { BRIDGE_COOKIE, clerkEnabled, safeNext } from "@/lib/auth/clerk";
import { createCookieClient } from "@/lib/db/server";
import { createServiceClient } from "@/lib/db/service";
import { log } from "@/lib/log";

export const runtime = "nodejs";

// GET /auth/bridge?next=/app — after Clerk sign-in: link the Clerk user to its Supabase user (D-027), open a Supabase
// session in cookies, remember which Clerk user it belongs to, and continue to `next`.
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!clerkEnabled()) return NextResponse.redirect(new URL("/login", url), 303);
  const { isAuthenticated, userId, redirectToSignIn } = await auth();
  if (!isAuthenticated || !userId) return redirectToSignIn({ returnBackUrl: url.toString() });

  const user = await currentUser();
  const primary = user?.emailAddresses.find((e) => e.id === user.primaryEmailAddressId);
  const email =
    primary?.verification?.status === "verified" ? primary.emailAddress.toLowerCase() : null;
  const svc = createServiceClient();
  try {
    const linked = await linkClerkUser(svc, { clerkUserId: userId, email });
    const tokenHash = await sessionTokenFor(svc, linked.email);
    const supabase = await createCookieClient();
    const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
    if (error) throw new Error(`session exchange: ${error.code ?? error.message}`);
    const next = url.searchParams.get("next");
    const target = next ? safeNext(next) : await homeFor(svc, linked.userId);
    const res = NextResponse.redirect(new URL(target, url), 303);
    res.cookies.set(BRIDGE_COOKIE, userId, {
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    res.headers.set("cache-control", "no-store");
    return res;
  } catch (e) {
    log.error("auth bridge failed", {
      err: e instanceof Error ? e.message.slice(0, 120) : "error",
    });
    return NextResponse.redirect(new URL("/sign-in?error=bridge", url), 303);
  }
}
