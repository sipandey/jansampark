import { redirect } from "next/navigation";
import { clerkEnabled } from "@/lib/auth/clerk";
import { getConfig } from "@/lib/config";
import LoginForm from "./login-form";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (clerkEnabled()) redirect("/sign-in"); // D-027: staff sign in with Clerk too
  const cfg = getConfig();
  return (
    <LoginForm
      supabaseUrl={cfg.NEXT_PUBLIC_SUPABASE_URL}
      supabaseKey={cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""}
    />
  );
}
