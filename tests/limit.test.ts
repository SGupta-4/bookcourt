import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

let address: string | null = null;
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers(address ? { "x-forwarded-for": address } : {}),
}));
const fetch = vi.fn(async () =>
  Response.json({
    choices: [{ message: { content: '{"reason":"fear","evidenceId":"E5B"}' } }],
  }),
);
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bookcourt-"));
  // On Vercel without a database, counts are kept in the temporary directory.
  for (const name of ["TEMP", "TMP", "TMPDIR"]) vi.stubEnv(name, dir);
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.resetModules();
  fetch.mockClear();
});
afterEach(() => {
  address = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
async function ask() {
  const { interpret } = await import("@/lib/server/sarvam");
  return interpret(
    "He was afraid.",
    { claim: "He attacked.", witness: "Victor", source: "E5B" },
    "One hand was stretched out.",
  );
}

// Hundreds of counts are written to disk one by one, which is slow on a busy computer.
const SLOW = 60000;
test(
  "the site stops calling Sarvam after 500 requests in a day",
  async () => {
    const { judge } = await import("@/lib/server/match");
    for (let i = 0; i < 500; i++) await ask();
    expect(await ask()).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "Sarvam chat failed:",
      "daily limit reached",
    );
    const argument = { text: "He was afraid.", source: "E5B" as const };
    expect((await judge("bedside", [argument, argument]))!.by).toMatch(/word/);
    expect(fetch).toHaveBeenCalledTimes(500);
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
    expect(await ask()).toBe("fear");
  },
  SLOW,
);
test(
  "one network address cannot use up the whole site's limit",
  async () => {
    const { dailyLimitReached } = await import("@/lib/server/session");
    // The last half of an IPv6 address is free to change, so it does not count as someone new.
    for (let i = 0; i < 100; i++) {
      address = `2001:db8:1:2::${i.toString(16)}`;
      await ask();
    }
    expect(await dailyLimitReached()).toBe(true);
    expect(await ask()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(100);
    address = "203.0.113.7";
    expect(await dailyLimitReached()).toBe(false);
    expect(await ask()).toBe("fear");
  },
  SLOW,
);
