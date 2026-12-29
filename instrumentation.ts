const HOUR_MS = 60 * 60 * 1000;

/** Next.js calls this once when a server starts. */
export async function register() {
  // The import must stay inside this check. After an early return, `next dev` still bundles it for the edge and fails.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Neon clears its own expired rows, and Vercel clears its temporary files.
    if (process.env.VERCEL) return;
    const { deleteExpired } = await import("@/lib/server/session");
    deleteExpired();
    setInterval(deleteExpired, HOUR_MS).unref();
  }
}
