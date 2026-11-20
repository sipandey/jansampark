"use client";
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="hi">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
          padding: "4rem 1.25rem",
        }}
      >
        <h1 style={{ color: "#0f172a" }}>कुछ गड़बड़ हो गई</h1>
        <p style={{ fontSize: "1.125rem" }}>Something went wrong. कृपया दोबारा कोशिश करें।</p>
        <button
          onClick={reset}
          style={{ minHeight: 48, padding: "0 1.5rem", fontSize: "1.125rem" }}
        >
          दोबारा कोशिश करें (Retry)
        </button>
      </body>
    </html>
  );
}
