import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/lib/config";

// Keeps Supabase sessions alive for server-rendered pages. Access tokens last about an hour; refresh-token
// rotation means the refreshed cookies MUST be written back, and server components cannot set cookies, so this
// runs first (CH5: long-lived device sessions, no re-login after push, AC5).
export async function proxy(request: NextRequest) {
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
  if (!hasSession) return NextResponse.next();
  const cfg = getConfig();
  if (!cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    cfg.NEXT_PUBLIC_SUPABASE_URL,
    cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    },
  );
  await supabase.auth.getUser();
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export const config = { matcher: ["/app/:path*", "/console/:path*", "/admin/:path*"] };
