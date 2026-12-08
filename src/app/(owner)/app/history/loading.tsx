// Not at /app itself: a loading boundary there would stream every child page, and a streamed page cannot
// return a 404 (AC1: another profile's post must 404). Only screens that never call notFound get one.
// Instant feedback on every tap: the tab switches at once and shows this while the server answers.
export default function Loading() {
  return (
    <main className="animate-pulse px-4 pt-6" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-40 rounded bg-stone-200" />
      <div className="mt-3 h-4 w-56 rounded bg-stone-100" />
      <div className="mt-6 flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-2xl bg-white shadow-[0_1px_3px_rgba(26,28,43,0.08)] p-3"
          >
            <div className="h-20 w-20 shrink-0 rounded-lg bg-stone-200" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-4 w-3/4 rounded bg-stone-200" />
              <div className="h-4 w-1/3 rounded bg-stone-100" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
