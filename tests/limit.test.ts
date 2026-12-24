import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, vi } from "vitest";

test("the site stops calling Sarvam after 500 requests in a day", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bookcourt-"));
  // On Vercel without a database, counts are kept in the temporary directory.
  for (const name of ["TEMP", "TMP", "TMPDIR"]) vi.stubEnv(name, dir);
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  const fetch = vi.fn(async () =>
    Response.json({
      choices: [
        { message: { content: '{"reason":"fear","evidenceId":"E5B"}' } },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { interpret } = await import("@/lib/server/sarvam");
    const { judge } = await import("@/lib/server/match");
    const ask = () =>
      interpret(
        "He was afraid.",
        { claim: "He attacked.", witness: "Victor", source: "E5B" },
        "One hand was stretched out.",
      );
    for (let i = 0; i < 500; i++) await ask();
    expect(await ask()).toBeNull();
    const argument = { text: "He was afraid.", source: "E5B" as const };
    expect((await judge("bedside", [argument, argument])).by).toMatch(/word/);
    expect(fetch).toHaveBeenCalledTimes(500);
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
    expect(await ask()).toBe("fear");
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
