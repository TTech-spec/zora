"use client";
/** The whole app failed to start: plain styles only, because nothing else may have loaded. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f6f4fb", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Zora couldn’t open</h1>
          <button onClick={reset} style={{ height: 48, padding: "0 24px", border: 0, borderRadius: 24, background: "#5b5cf0", color: "#fff", fontSize: 16, fontWeight: 600 }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
