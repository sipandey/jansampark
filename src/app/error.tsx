"use client";
// Route-level error boundary (M9): friendly Hindi/English message, one retry button, no technical detail.
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center" role="alert">
      <h1 className="text-2xl font-bold text-[var(--accent,#0f172a)]">कुछ गड़बड़ हो गई</h1>
      <p className="mt-2 text-lg">Something went wrong. कृपया दोबारा कोशिश करें।</p>
      <button
        onClick={reset}
        className="mt-6 min-h-12 rounded-xl bg-[#0f172a] px-6 text-lg font-semibold text-white"
      >
        दोबारा कोशिश करें (Retry)
      </button>
    </main>
  );
}
