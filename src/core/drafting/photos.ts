// Photo matching is code, not AI (docs/06): festival -> traditional/celebratory; condolence/commemoration ->
// formal/solemn, portrait preferred; then highest quality, least recently used. Only APPROVED photos are
// ever passed in (hard rule); this module never sees pending or retired ones.

export interface PhotoCandidate {
  id: string;
  tags: Record<string, unknown>;
  quality: number | null;
  created_at: string;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

function affinity(tags: Record<string, unknown>, category: string): number {
  const attire = str(tags.attire);
  const mood = str(tags.mood);
  const event = str(tags.event_type);
  // The leader should be clearly visible: a prominent subject is a small bonus for every category.
  const prominent = tags.subject_is_prominent === true ? 1 : 0;
  switch (category) {
    case "festival":
    case "vrat": // D-032: devotional observances suit traditional attire too
      return prominent + (attire === "traditional" ? 2 : 0) + (mood === "celebratory" ? 1 : 0);
    case "condolence":
    case "commemoration":
      return (
        prominent +
        (attire === "formal" ? 2 : 0) +
        (mood === "solemn" ? 1 : 0) +
        (event === "portrait" ? 1 : 0)
      );
    case "national":
      return prominent + (attire === "formal" ? 1 : 0) + (mood === "celebratory" ? 1 : 0);
    case "congratulation":
      return prominent + (mood === "celebratory" ? 2 : 0);
    default:
      return prominent;
  }
}

export function choosePhoto(
  photos: readonly PhotoCandidate[],
  category: string,
  lastUsed: ReadonlyMap<string, string>,
): PhotoCandidate | null {
  if (!photos.length) return null;
  const penalty = (t: Record<string, unknown>) => (Array.isArray(t.issues) ? t.issues.length : 0);
  const scored = photos.map((p) => ({
    p,
    a: affinity(p.tags, category) - penalty(p.tags),
    q: p.quality ?? 0.5,
    used: lastUsed.get(p.id) ?? "",
  }));
  scored.sort(
    (x, y) =>
      y.a - x.a || // better category fit
      y.q - x.q || // higher quality
      x.used.localeCompare(y.used) || // never used first, then least recently used
      x.p.id.localeCompare(y.p.id), // deterministic
  );
  return scored[0]!.p;
}
