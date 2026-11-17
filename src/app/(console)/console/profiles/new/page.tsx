import { Wizard } from "@/components/console/wizard";
import { loadRegions, publicSupabase } from "../../data";

export const dynamic = "force-dynamic";

// Screen 15 — New profile wizard (FR1), first visit.
export default async function NewProfilePage() {
  const { url, key } = publicSupabase();
  return (
    <Wizard profile={null} regions={await loadRegions()} supabaseUrl={url} supabaseKey={key} />
  );
}
