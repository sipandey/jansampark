import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center">
      <h1 className="text-2xl font-bold text-[#2b3a8c]">यह पेज नहीं मिला</h1>
      <p className="mt-2 text-lg">Page not found.</p>
      <Link
        href="/app"
        className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-[#2b3a8c] px-6 text-lg font-semibold text-white"
      >
        आज की पोस्ट (Today)
      </Link>
    </main>
  );
}
