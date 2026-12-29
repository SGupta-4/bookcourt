import { readdirSync, readFileSync } from "node:fs";
import { neonConfig } from "@neondatabase/serverless";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { initial } from "@/lib/server/engine";
import { newRoom } from "@/lib/server/room";
import type { Upload } from "@/lib/server/upload";

// These tests empty the tables, so they need their own variable and refuse any database on another machine.
const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.CI) throw Error("CI must set TEST_DATABASE_URL");
if (url && !["localhost", "127.0.0.1"].includes(new URL(url).hostname))
  throw Error("TEST_DATABASE_URL must be a local database");

/** The current reader's cookies. Assign a new map to become someone else. */
let jar = new Map<string, string>();
let address = "";
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers(address ? { "x-forwarded-for": address } : {}),
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { value: jar.get(name)! } : undefined,
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

describe.skipIf(!url)("PostgreSQL storage", () => {
  // The driver parses values itself, so pass them on as text.
  const pool = new Pool({
    connectionString: url,
    types: { getTypeParser: () => (value: string) => value },
  });
  type Query = { query: string; params: unknown[] };
  /** Answers the driver as Neon's HTTP endpoint does, from a plain PostgreSQL server. */
  async function answer(_: string, init: { body: string }) {
    const body: Query | { queries: Query[] } = JSON.parse(init.body);
    const client = await pool.connect();
    const run = ({ query: text, params: values }: Query) =>
      client.query({ text, values, rowMode: "array" });
    try {
      if (!("queries" in body)) return Response.json(await run(body));
      await client.query("BEGIN");
      const results = [];
      for (const query of body.queries) results.push(await run(query));
      await client.query("COMMIT");
      return Response.json({ results });
    } catch (e) {
      await client.query("ROLLBACK");
      return Response.json({ message: String(e) }, { status: 400 });
    } finally {
      client.release();
    }
  }

  beforeAll(async () => {
    neonConfig.fetchFunction = answer;
    // The README says that both files are safe to run twice.
    for (let i = 0; i < 2; i++)
      for (const file of readdirSync("migrations").sort())
        await pool.query(readFileSync("migrations/" + file, "utf8"));
  });
  afterAll(async () => {
    neonConfig.fetchFunction = undefined;
    await pool.end();
  });
  beforeEach(async () => {
    jar = new Map();
    address = "";
    await pool.query("TRUNCATE trial_progress, match_rooms, model_requests");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("SARVAM_API_KEY", "");
    // Storage is chosen from the environment when the module loads.
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const load = () => import("@/lib/server/session");
  const post = (body: object) =>
    new Request("http://localhost/api", {
      method: "POST",
      body: JSON.stringify(body),
    });
  const all = async (query: string) => (await pool.query(query)).rows;
  const expire = (table: string) =>
    pool.query(`UPDATE ${table} SET expires_at = now() - interval '1 second'`);
  async function step(version: number, type: string) {
    const { POST } =
      await import("@/app/api/trials/[bookId]/[caseId]/action/route");
    const params = { bookId: "frankenstein", caseId: "bedside" };
    const res = await POST(post({ version, type, payload: {} }), {
      params: Promise.resolve(params),
    });
    return res.status;
  }

  test("steps taken together save one winner", async () => {
    await (await load()).ensureReader();
    for (const [version, type] of [
      [0, "MARK_READ"],
      [1, "PASS"],
    ] as const) {
      const both = [step(version, type), step(version, type)];
      expect((await Promise.all(both)).sort()).toEqual([200, 409]);
      expect(
        await all("SELECT version, state->>'version' AS v FROM trial_progress"),
      ).toEqual([{ version: `${version + 1}`, v: `${version + 1}` }]);
    }
  });
  test("a refused step does not save or renew a case", async () => {
    const expiry = () => all("SELECT expires_at FROM trial_progress");
    expect(await step(0, "PASS")).toBe(422);
    expect(await expiry()).toEqual([]);
    expect(await step(0, "MARK_READ")).toBe(200);
    const before = await expiry();
    expect(await step(0, "MARK_READ")).toBe(409);
    expect(await step(1, "NEXT_READING")).toBe(422);
    expect(await expiry()).toEqual(before);
    expect(await step(1, "PASS")).toBe(200);
    expect(await expiry()).not.toEqual(before);
  });
  test("an expired case starts again and cannot be brought back", async () => {
    const { createUpload, ensureReader, openTrial, readTrial, saveTrial } =
      await load();
    const key = await ensureReader();
    await step(0, "MARK_READ");
    const saved = (await readTrial("bedside"))!;
    const upload = { title: "The Gate" } as Upload;
    const id = await createUpload(upload);
    await expire("trial_progress");
    expect(await readTrial("bedside")).toBeNull();
    const late = { ...saved, version: 2 };
    expect(await saveTrial(key, "bedside", 1, late)).toBe(false);
    const gone = { ...initial(id), upload, version: 1 };
    expect(await saveTrial(key, id, 0, gone)).toBe(false);
    expect(await openTrial(id)).toBeNull();
    expect(await step(0, "MARK_READ")).toBe(200);
    expect((await readTrial("bedside"))!.version).toBe(1);
  });
  test("a match keeps one of two saves and cannot outlive its expiry", async () => {
    const { createRoom, readRoom, saveRoom } = await load();
    const room = newRoom("ABC234", "bedside", "a");
    expect(await createRoom(room)).toBe(true);
    expect(await createRoom(room)).toBe(false);
    const next = { ...room, version: 1 };
    const saves = await Promise.all([saveRoom(next), saveRoom(next)]);
    expect(saves.sort()).toEqual([false, true]);
    await expire("match_rooms");
    expect(await readRoom("ABC234")).toBeNull();
    expect(await saveRoom({ ...room, version: 2 })).toBe(false);
    expect(await createRoom(room)).toBe(true);
  });
  test("limits hold when requests arrive together", async () => {
    const { allowDailyModelRequest, allowModelRequest, ensureReader } =
      await load();
    await ensureReader();
    const many = (n: number, ask: () => Promise<boolean>) =>
      Promise.all(Array.from({ length: n }, ask)).then(
        (allowed) => allowed.filter(Boolean).length,
      );
    expect(await many(15, allowModelRequest)).toBe(10);
    await expire("model_requests");
    expect(await allowModelRequest()).toBe(true);

    address = "203.0.113.7";
    expect(await many(105, allowDailyModelRequest)).toBe(100);
    address = "";
    // The 100 allowed requests above also count for the whole site.
    await pool.query(
      "UPDATE model_requests SET count = 495 WHERE reader_key = 'site' AND count = 100",
    );
    expect(await many(10, allowDailyModelRequest)).toBe(5);
  });
  test("players who start together pay for two AI arguments", async () => {
    vi.stubEnv("SARVAM_API_KEY", "fixture");
    const content = "Victor saw one hand and left the room. [E5B]";
    const fetch = vi.fn(async () =>
      Response.json({ choices: [{ message: { content } }] }),
    );
    vi.stubGlobal("fetch", fetch);
    const { createRoom, ensureReader, readRoom } = await load();
    const { POST } = await import("@/app/api/rooms/[code]/route");
    // The cookie mock is shared, so one player sends both requests.
    const key = await ensureReader();
    await createRoom({
      ...newRoom("ABC234", "bedside", key),
      players: [key, "other"],
      picks: ["Judge", "Judge"],
    });
    const start = () =>
      POST(post({ type: "START" }), {
        params: Promise.resolve({ code: "ABC234" }),
      });
    for (const res of await Promise.all([start(), start()]))
      expect([200, 202]).toContain(res.status);
    expect((await readRoom("ABC234"))!.args).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
