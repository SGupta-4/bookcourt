const HOUR_MS = 60 * 60 * 1000;

/** Next.js calls this once when a server starts. */
export async function register() {
  // Neon clears its own expired rows, and Vercel clears its temporary files.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const { deleteExpired } = await import("@/lib/server/session");
  deleteExpired();
  setInterval(deleteExpired, HOUR_MS).unref();
}
