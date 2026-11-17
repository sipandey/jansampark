import { getConfig } from "@/lib/config";
import LoginForm from "./login-form";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const cfg = getConfig();
  return (
    <LoginForm
      supabaseUrl={cfg.NEXT_PUBLIC_SUPABASE_URL}
      supabaseKey={cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""}
    />
  );
}
