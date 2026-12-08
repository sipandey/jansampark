import { redirect } from "next/navigation";
import { ClerkShell } from "@/components/clerk-shell";
import { clerkEnabled } from "@/lib/auth/clerk";

export default function Layout({ children }: { children: React.ReactNode }) {
  // Without Clerk (tests, or DEV_SKIP_CLERK locally, D-036) Clerk's form cannot render: use the app's own login.
  if (!clerkEnabled()) redirect("/login");
  return <ClerkShell>{children}</ClerkShell>;
}
