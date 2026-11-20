import { ClerkProvider } from "@clerk/nextjs";
import { clerkEnabled } from "@/lib/auth/clerk";

/**
 * Clerk's browser code only where Clerk UI is shown (landing, sign-in/up, console, the owner's account menu), not on
 * every owner screen: the owner app keeps its JS budget (docs/08: < 170 KB) and signs in server-side (D-027).
 */
export function ClerkShell({ children }: { children: React.ReactNode }) {
  return clerkEnabled() ? (
    <ClerkProvider afterSignOutUrl="/">{children}</ClerkProvider>
  ) : (
    <>{children}</>
  );
}
