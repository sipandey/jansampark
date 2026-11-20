import { ClerkShell } from "@/components/clerk-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ClerkShell>{children}</ClerkShell>;
}
