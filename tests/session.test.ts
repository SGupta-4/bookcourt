import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { initial } from "@/lib/server/engine";
import type { Upload } from "@/lib/server/upload";
import { uploadSchema } from "@/lib/shared/contracts";

/** The current reader's cookies. Assign a new map to become someone else. */
let jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { value: jar.get(name)! } : undefined,
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
let dir: string;
beforeEach(() => {
  jar = new Map([["bookcourt", "a reader"]]);
  dir = mkdtempSync(join(tmpdir(), "bookcourt-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  for (const name of [
    "VERCEL",
    "DATABASE_URL",
    "BOOKCOURT_PREVIEW_KEY",
    "SARVAM_API_KEY",
  ])
    vi.stubEnv(name, "");
  // Storage is chosen from the environment when the module loads.
  vi.resetModules();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
const load = () => import("@/lib/server/session");
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api", {
    method: "POST",
    body,
    headers: { host: "localhost", ...headers },
  });
const params = (bookId: string, caseId: string) => ({
  params: Promise.resolve({ bookId, caseId }),
});
const upload: Upload = {
  title: "The Gate",
  author: "",
  chapter: "Chapter 2",
  sentence: "Perhaps he left.",
  word: "Perhaps",
  witness: "Anna",
  question: "Did he leave?",
  claim: "He left.",
  doubt: "Nobody saw him go.",
  context: "Anna waits.",
  analysis: "Anna guessed.",
  ifYes: "Nobody saw it.",
  ifNo: "He was gone.",
  passages: ["Anna waited.", "Perhaps he left."],
  source: "B",
};

test("requests from other sites are refused", async () => {
  const { sameOrigin, resolveCase } = await load();
  for (const [headers, allowed] of [
    [{ "sec-fetch-site": "same-origin" }, true],
    [{ "sec-fetch-site": "same-site" }, false],
    [{ "sec-fetch-site": "cross-site" }, false],
    [{ origin: "http://localhost" }, true],
    [{ origin: "https://example.org" }, false],
    [{}, true],
  ] as const)
    expect(sameOrigin(post("{}", headers)), JSON.stringify(headers)).toBe(
      allowed,
    );
  const refused = await resolveCase(
    post("{}", { origin: "https://example.org" }),
    params("frankenstein", "bedside"),
  );
  expect(refused).toMatchObject({ status: 403 });
});
test("a save based on an old version changes nothing", async () => {
  const {
    openTrial,
    saveTrial,
    readTrial,
    createRoom,
    saveRoom,
    readRoom,
    startReader,
  } = await load();
  const { key, state } = (await openTrial(await startReader(), "bedside"))!;
  const next = { ...state, version: 1 };
  expect(await saveTrial(key, "bedside", 0, next)).toBe(true);
  expect(await saveTrial(key, "bedside", 0, { ...next, phase: "result" })).toBe(
    false,
  );
  expect(await readTrial("bedside")).toEqual(next);

  const { newRoom } = await import("@/lib/server/room");
  const room = newRoom("ABC234", "bedside", key);
  expect(await createRoom(room)).toBe(true);
  expect(await createRoom(room)).toBe(false);
  expect(await saveRoom({ ...room, version: 1 })).toBe(true);
  expect(await saveRoom({ ...room, version: 1, started: true })).toBe(false);
  expect((await readRoom("ABC234"))!.started).toBe(false);
});
test("a save without a reader cookie is refused until one is set", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  jar = new Map();
  const trial = params("frankenstein", "bedside");
  const room = { params: Promise.resolve({ code: "ABC234" }) };
  const text = "He slept on. ".repeat(47);
  const json = (body: object) => post(JSON.stringify(body));
  const step = json({ version: 0, type: "MARK_READ", payload: {} });
  const routes = {
    open: await import("@/app/api/trials/[bookId]/[caseId]/route"),
    action: await import("@/app/api/trials/[bookId]/[caseId]/action/route"),
    match: await import("@/app/api/trials/[bookId]/[caseId]/match/route"),
    rooms: await import("@/app/api/rooms/route"),
    room: await import("@/app/api/rooms/[code]/route"),
    uploads: await import("@/app/api/uploads/route"),
    transcribe: await import("@/app/api/transcribe/route"),
  };
  for (const res of [
    await routes.open.POST(post(""), trial),
    await routes.action.POST(step.clone(), trial),
    await routes.match.POST(json({ type: "ARGUE", side: "Defense" }), trial),
    await routes.rooms.POST(json({ caseId: "bedside" })),
    await routes.room.POST(json({ type: "JOIN" }), room),
    await routes.uploads.POST(
      json({ title: "T", author: "", chapter: "1", text }),
    ),
    await routes.transcribe.POST(
      post("sound", { "content-type": "audio/webm" }),
    ),
  ])
    expect(res.status).toBe(428);
  expect(jar.size).toBe(0);
  expect(existsSync(join(dir, ".bookcourt"))).toBe(false);
  expect(fetch).not.toHaveBeenCalled();

  const { POST } = await import("@/app/api/reader/route");
  const foreign = post("", { origin: "https://example.org" });
  expect((await POST(foreign)).status).toBe(403);
  expect(jar.size).toBe(0);
  await POST(post(""));
  const token = jar.get("bookcourt");
  await POST(post(""));
  expect(jar.get("bookcourt")).toBe(token);
  expect((await routes.action.POST(step, trial)).status).toBe(200);
  expect(jar.get("bookcourt")).toBe(token);
});
test("only a step that is accepted saves a case or renews it", async () => {
  const { readTrial, saveTrial, startReader } = await load();
  const { POST } =
    await import("@/app/api/trials/[bookId]/[caseId]/action/route");
  const step = async (version: number, type: string) => {
    const body = JSON.stringify({ version, type, payload: {} });
    return (await POST(post(body), params("frankenstein", "bedside"))).status;
  };
  expect(await step(0, "PASS")).toBe(422);
  expect(await step(4, "MARK_READ")).toBe(409);
  expect(await readTrial("bedside")).toBeNull();
  const both = [step(0, "MARK_READ"), step(0, "MARK_READ")];
  expect((await Promise.all(both)).sort()).toEqual([200, 409]);

  const now = Date.now();
  const saved = (await readTrial("bedside"))!;
  const file = join(dir, ".bookcourt", (await startReader()) + ".bedside.json");
  const before = readFileSync(file, "utf8");
  vi.spyOn(Date, "now").mockReturnValue(now + 60000);
  expect(await step(0, "MARK_READ")).toBe(409);
  expect(await step(1, "NEXT_READING")).toBe(422);
  expect(readFileSync(file, "utf8")).toBe(before);

  // An expired case starts again, and a late save cannot bring the old one back.
  vi.spyOn(Date, "now").mockReturnValue(now + 91 * 24 * 60 * 60 * 1000);
  const late = { ...saved, version: 2 };
  expect(await saveTrial(await startReader(), "bedside", 1, late)).toBe(false);
  expect(await step(0, "MARK_READ")).toBe(200);
});
test("an upload belongs to one reader and stays deleted", async () => {
  const {
    createUpload,
    deleteTrial,
    openTrial,
    readTrial,
    readUploads,
    resolveCase,
    startReader,
  } = await load();
  const key = await startReader();
  const id = await createUpload(key, upload);
  const owner = jar;
  expect(await resolveCase(post("{}"), params("uploads", id))).toBe(id);
  jar = new Map([["bookcourt", "someone else"]]);
  expect(await resolveCase(post("{}"), params("uploads", id))).toMatchObject({
    status: 404,
  });
  jar = owner;
  expect(await readUploads()).toHaveLength(1);

  // Delete the case while a step is between its access check and its save.
  const { POST } =
    await import("@/app/api/trials/[bookId]/[caseId]/action/route");
  const request = post("");
  request.json = async () => {
    await deleteTrial(id);
    return { version: 0, type: "MARK_READ", payload: {} };
  };
  expect((await POST(request, params("uploads", id))).status).toBe(404);
  expect(await openTrial(key, id)).toBeNull();
  expect(await readTrial(id)).toBeNull();
  expect(await readUploads()).toEqual([]);
});
test("an upload deleted while parsing an objection cannot use model quota", async () => {
  const {
    createUpload,
    deleteTrial,
    readTrial,
    allowModelRequest,
    startReader,
  } = await load();
  const { POST } =
    await import("@/app/api/trials/[bookId]/[caseId]/interpret/route");
  const id = await createUpload(await startReader(), upload);
  const context = params("uploads", id);
  const body = { version: 0, claimId: "claim", text: "What proof?" };
  const owner = jar;
  jar = new Map();
  expect((await POST(post(JSON.stringify(body)), context)).status).toBe(404);
  jar = owner;
  const foreign = post(JSON.stringify(body), { origin: "https://example.org" });
  expect((await POST(foreign, context)).status).toBe(403);

  const request = post("");
  request.json = async () => {
    await deleteTrial(id);
    return body;
  };
  const response = await POST(request, context);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Unknown case" });
  expect(await readTrial(id)).toBeNull();
  for (let i = 0; i < 10; i++) expect(await allowModelRequest()).toBe(true);
});
test("an unsaved published case still returns its initial snapshot", async () => {
  const { POST } =
    await import("@/app/api/trials/[bookId]/[caseId]/interpret/route");
  const request = post(
    JSON.stringify({ version: 0, claimId: "x", text: "Why?" }),
  );
  const response = await POST(request, params("frankenstein", "bedside"));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ version: 0, phase: "read" });
});
test("players who act together pay for each AI turn once", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const spoken = "Victor saw one hand and left the room. [E5B]";
  let release = () => {};
  let content = spoken;
  const fetch = vi.fn(async () => {
    await new Promise<void>((resolve) => (release = resolve));
    return Response.json({ choices: [{ message: { content } }] });
  });
  vi.stubGlobal("fetch", fetch);
  const { createRoom, startReader, readRoom, saveRoom } = await load();
  const { newRoom } = await import("@/lib/server/room");
  const { POST } = await import("@/app/api/rooms/[code]/route");
  const one = jar;
  const first = await startReader();
  const two = (jar = new Map());
  const second = await startReader();
  const send = async (who: typeof jar, type: string) => {
    jar = who;
    const context = { params: Promise.resolve({ code: "ABC234" }) };
    return POST(post(JSON.stringify({ type })), context);
  };
  const calls = (n: number) =>
    vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(n));
  const lobby = newRoom("ABC234", "bedside", first);
  await createRoom({
    ...lobby,
    players: [first, second],
    picks: ["Judge", "Judge"],
  });

  const start = send(one, "START");
  await calls(1);
  const waiting = await send(two, "START");
  expect(waiting.status).toBe(202);
  expect(await waiting.text()).not.toMatch(/aiUntil|players/);
  release();
  await calls(2);
  expect((await send(two, "ADVANCE")).status).toBe(202);
  release();
  expect(await (await start).json()).toMatchObject({ args: [{}, {}] });
  expect(fetch).toHaveBeenCalledTimes(2);

  // Both humans voted, so the AI judge decides. Its request is lost.
  const room = (await readRoom("ABC234"))!;
  const vote = { choice: "Supported", reason: "Yes." };
  const votes = ["Player 1", "Player 2"].map((by) => ({ ...vote, by }));
  await saveRoom({
    ...room,
    votes,
    version: room.version + 1,
    aiUntil: Date.now() - 1,
  });
  // A judge that fails gives the turn back at once.
  content = "No verdict.";
  const failed = send(one, "ADVANCE");
  await calls(3);
  release();
  expect((await failed).status).toBe(200);
  content = "One hand is not proof of an attack. [Supported]";
  const retried = send(two, "ADVANCE");
  await calls(4);
  release();
  expect((await (await retried).json()).votes).toHaveLength(3);
});
test("expired local saves are deleted and everything else stays", async () => {
  const { createRoom, createUpload, deleteExpired, openTrial, startReader } =
    await load();
  deleteExpired();
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const { newRoom } = await import("@/lib/server/room");
  const saves = join(dir, ".bookcourt");
  const key = await startReader();
  await openTrial(key, "bedside");
  await createUpload(key, upload);
  await createRoom(newRoom("ABC234", "bedside", key));
  const past = JSON.stringify({ expires: Date.now(), count: 1 });
  writeFileSync(join(saves, "site.model.json"), past);
  const kept = {
    "site.model.json.tmp": past,
    "notes.json": past,
    "a.broken.json": "{",
    "a.other.json": "{}",
  };
  for (const [name, text] of Object.entries(kept))
    writeFileSync(join(saves, name), text);
  mkdirSync(join(saves, "a.folder.json"));

  deleteExpired();
  const left = [...Object.keys(kept), "a.folder.json"].sort();
  expect(readdirSync(saves)).toHaveLength(left.length + 3);
  expect(errors).toHaveBeenLastCalledWith("Expired saves not checked:", 2);
  // A match lasts a day and a trial 90 days.
  const now = Date.now();
  const clock = vi.spyOn(Date, "now");
  const day = 24 * 60 * 60 * 1000;
  clock.mockReturnValue(now + 2 * day);
  deleteExpired();
  expect(readdirSync(saves)).toHaveLength(left.length + 2);
  clock.mockReturnValue(now + 91 * day);
  deleteExpired();
  expect(readdirSync(saves).sort()).toEqual(left);
});
test("a reader gets ten model requests a minute", async () => {
  const { allowModelRequest, startReader } = await load();
  jar = new Map();
  expect(await allowModelRequest()).toBe(false);
  await startReader();
  for (let i = 0; i < 10; i++) expect(await allowModelRequest()).toBe(true);
  expect(await allowModelRequest()).toBe(false);
});
test("a preview cookie opens only for the reader and case it was made for", async () => {
  vi.stubEnv("BOOKCOURT_PREVIEW_KEY", "ab".repeat(32));
  const { openTrial, readTrial, startReader } = await load();
  await openTrial(await startReader(), "bedside");
  expect(await readTrial("bedside")).toEqual(initial("bedside"));
  const cookie = jar.get("bc-preview-bedside")!;
  jar.set("bc-preview-abandonment", cookie);
  expect(await readTrial("abandonment")).toBeNull();
  jar = new Map([
    ["bookcourt", "someone else"],
    ["bc-preview-bedside", cookie],
  ]);
  expect(await readTrial("bedside")).toBeNull();
});
test("audio is served only for lines in the current step", async () => {
  const { openTrial, startReader } = await load();
  await openTrial(await startReader(), "abandonment");
  const files = await import("node:fs");
  const voices = join(dir, "content/voices/frankenstein/pg84/abandonment/1");
  files.mkdirSync(voices, { recursive: true });
  for (const line of ["duty", "care"])
    files.writeFileSync(join(voices, line + ".wav"), "sound");
  const { GET } =
    await import("@/app/api/trials/[bookId]/[caseId]/audio/[lineId]/route");
  const { POST } =
    await import("@/app/api/trials/[bookId]/[caseId]/action/route");
  const status = async (lineId: string) =>
    (
      await GET(post(""), {
        params: Promise.resolve({
          bookId: "frankenstein",
          caseId: "abandonment",
          lineId,
        }),
      })
    ).status;
  expect(await status("duty")).toBe(404);
  await POST(
    post(JSON.stringify({ version: 0, type: "MARK_READ", payload: {} })),
    params("frankenstein", "abandonment"),
  );
  expect(await status("duty")).toBe(200);
  expect(await status("care")).toBe(404);
});
test("only short recordings are sent, and the daily limit has its own answer", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn(async () => new Response(null, { status: 402 }));
  vi.stubGlobal("fetch", fetch);
  const { POST } = await import("@/app/api/transcribe/route");
  const send = async (bytes: number, type: string) =>
    (await POST(post(new Uint8Array(bytes), { "content-type": type }))).status;
  expect(await send(0, "audio/webm")).toBe(400);
  expect(await send(10, "text/plain")).toBe(400);
  expect(await send(2_000_001, "audio/webm")).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
  expect(await send(10, "audio/webm;codecs=opus")).toBe(502);
  expect(errors).toHaveBeenCalledWith("Sarvam speech failed:", "HTTP 402");

  const files = await import("node:fs");
  files.writeFileSync(
    join(dir, ".bookcourt", "site.model.json"),
    JSON.stringify({ expires: Date.now() + 60000, count: 500 }),
  );
  expect(await send(10, "audio/webm")).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("a chapter that cannot make a case costs nothing", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  const { POST } = await import("@/app/api/uploads/route");
  const send = async (text: string) => {
    const book = { title: "T", author: "", chapter: "1", text };
    return (await POST(post(JSON.stringify(book)))).status;
  };
  expect(await send("a ".repeat(400))).toBe(400);
  expect(await send("\u200b".repeat(700))).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
  expect(existsSync(join(dir, ".bookcourt"))).toBe(false);
  expect(await send("He slept on. ".repeat(47))).toBe(502);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("an uploaded chapter has a length limit", () => {
  const book = { title: "T", author: "", chapter: "1" };
  for (const [length, ok] of [
    [599, false],
    [600, true],
    [12000, true],
    [12001, false],
  ] as const)
    expect(
      uploadSchema.safeParse({ ...book, text: "x".repeat(length) }).success,
    ).toBe(ok);
});
