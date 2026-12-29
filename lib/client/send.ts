/**
 * Sends a change to the server. A visitor's first change is refused without a cookie, so this gets one and
 * sends the change again. Tabs take turns, so a second tab reuses the cookie that the first one got.
 */
export async function send(url: string, init: RequestInit) {
  const res = await fetch(url, init);
  if (res.status !== 428) return res;
  const start = () => fetch("/api/reader", { method: "POST" });
  // Browsers have no locks over plain HTTP, except on localhost.
  await (navigator.locks?.request("bookcourt-reader", start) ?? start());
  return fetch(url, init);
}
