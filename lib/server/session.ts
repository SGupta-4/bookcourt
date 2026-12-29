import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import { cookies, headers as requestHeaders } from "next/headers";
import { clearPreview, readPreview, savePreview } from "./preview";
import { initial, type State } from "@/lib/server/engine";
import { hindiCase, isPublished, uploadId } from "@/lib/shared/contracts";
import type { Room } from "./room";
import type { Upload } from "./upload";

const COOKIE = "bookcourt";
const BOOK = "frankenstein";
const EDITION = "pg84";
const UPLOADS = "uploads";
/** The book and edition columns for a case. Uploads have one edition: the reader's file. */
const shelf = (id: string) =>
  uploadId.test(id)
    ? [UPLOADS, "1"]
    : id === hindiCase.caseId
      ? [hindiCase.bookId, "1"]
      : [BOOK, EDITION];
// shortcut: only one revision exists, so loads ignore case_revision. Compare it once a second one ships.
const REVISION = "1";
const TTL_SECONDS = 90 * 24 * 60 * 60;
const MODEL_REQUESTS_PER_MINUTE = 10;
const DAY_SECONDS = 24 * 60 * 60;
const SITE_MODEL_REQUESTS_PER_DAY = 500;
// People on one school, office or mobile network can share an address, so this is well above one reader's use.
const ADDRESS_MODEL_REQUESTS_PER_DAY = 100;

const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const preview = !sql && Boolean(process.env.BOOKCOURT_PREVIEW_KEY);

// shortcut: without DATABASE_URL, progress lives in files and is safe for one Node process only.
// On Vercel those files are per-instance and temporary, so a reader can be sent back to the start.
// Set DATABASE_URL before relying on resume there.
// The build copies files from paths it can work out, and it cannot follow globalThis, so saves stay out of
// deployments. outputFileTracingExcludes has no effect on Windows. scripts/traces.mjs checks the result.
const localDir = join(
  process.env.VERCEL ? tmpdir() : globalThis.process.cwd(),
  ".bookcourt",
);
const localFile = (key: string, name: string) =>
  join(localDir, `${key}.${name}.json`);

// Synchronous on purpose: a read, version check and write cannot interleave with another request.
function readLocal<T extends { expires: number }>(file: string): T | null {
  if (!existsSync(file)) return null;
  const row = JSON.parse(readFileSync(file, "utf8")) as T;
  return row.expires > Date.now() ? row : null;
}

function writeLocal<T extends { expires: number }>(file: string, row: T) {
  mkdirSync(localDir, { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(row));
  renameSync(`${file}.tmp`, file);
}

/** Deletes expired local saves. Anything it cannot read as one stays. */
export function deleteExpired() {
  if (sql || !existsSync(localDir)) return;
  let failed = 0;
  for (const name of readdirSync(localDir)) {
    if (!/^[\w-]+\.[\w-]+\.json$/.test(name)) continue;
    const file = join(localDir, name);
    try {
      const { expires } = JSON.parse(readFileSync(file, "utf8"));
      if (typeof expires === "number" && expires <= Date.now()) rmSync(file);
    } catch {
      failed++;
    }
  }
  // File names contain reader keys, so log only how many.
  if (failed) console.error("Expired saves not checked:", failed);
}

type LocalTrial = { expires: number; state: State };
const expiry = () => Date.now() + TTL_SECONDS * 1000;
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function readerKey() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? hash(token) : null;
}

/** Reads this reader's trial without creating or renewing it, so it is safe in Server Components. */
export async function readTrial(id: string): Promise<State | null> {
  const [book, edition] = shelf(id);
  const key = await readerKey();
  if (!key) return null;
  if (preview) return readPreview(key, id);
  if (!sql) return readLocal<LocalTrial>(localFile(key, id))?.state ?? null;
  const [row] = await sql`
    SELECT state FROM trial_progress
    WHERE reader_key = ${key} AND book_id = ${book} AND edition_id = ${edition} AND case_id = ${id}
      AND expires_at > now()`;
  return row ? (row.state as State) : null;
}

/**
 * Gives this reader an anonymous cookie, or renews it, and returns their key.
 * Only the reader route may call this for a new visitor, because it answers one tab at a time.
 */
export async function startReader() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value || randomBytes(32).toString("base64url");
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TTL_SECONDS,
  });
  return hash(token);
}

/**
 * Renews this reader's cookie and returns their key, or null if they have none yet.
 * Two tabs that each got a new cookie would save as two people, and the browser keeps only one.
 */
export async function renewReader() {
  return (await readerKey()) && startReader();
}
export const noReader = () => reply({ error: "No reader cookie" }, 428);

/**
 * Starts or resumes this reader's trial and renews the stored expiry.
 * Returns null for an upload that is gone, because a blank trial cannot stand in for its case.
 */
export async function openTrial(
  key: string,
  id: string,
  fresh = initial(id),
): Promise<{ key: string; state: State } | null> {
  const [book, edition] = shelf(id);
  const resumeOnly = uploadId.test(id) && !fresh.upload;
  if (preview) {
    const state = (await readPreview(key, id)) ?? fresh;
    await savePreview(key, state, TTL_SECONDS);
    return { key, state };
  }
  if (!sql) {
    const file = localFile(key, id);
    const saved = readLocal<LocalTrial>(file)?.state;
    if (!saved && resumeOnly) return null;
    const state = saved ?? fresh;
    writeLocal<LocalTrial>(file, { expires: expiry(), state });
    return { key, state };
  }
  if (resumeOnly) {
    const [row] = await sql`
      UPDATE trial_progress SET expires_at = ${new Date(expiry()).toISOString()}
      WHERE reader_key = ${key} AND book_id = ${book} AND edition_id = ${edition} AND case_id = ${id}
        AND expires_at > now()
      RETURNING state`;
    return row ? { key, state: row.state as State } : null;
  }
  const [, rows] = await sql.transaction([
    sql`DELETE FROM trial_progress WHERE expires_at <= now()`,
    sql`
      INSERT INTO trial_progress
        (reader_key, book_id, edition_id, case_id, case_revision, version, state, expires_at)
      VALUES
        (${key}, ${book}, ${edition}, ${id}, ${REVISION}, ${fresh.version},
         ${JSON.stringify(fresh)}::jsonb, ${new Date(expiry()).toISOString()})
      ON CONFLICT (reader_key, book_id, edition_id, case_id)
        DO UPDATE SET expires_at = EXCLUDED.expires_at
      RETURNING state`,
  ]);
  return { key, state: rows[0].state as State };
}

/**
 * This reader's trial for an action, without writing anything. An unsaved published case starts blank.
 * Returns null for an upload that is gone.
 */
export async function loadTrial(id: string) {
  return (await readTrial(id)) ?? (uploadId.test(id) ? null : initial(id));
}

/**
 * Commits `next` and renews the expiry, only if the stored version is still `expected`.
 * A published case is not stored until its first step, so version 0 may also have no row.
 * Returns false when it is stale.
 */
export async function saveTrial(
  key: string,
  id: string,
  expected: number,
  next: State,
) {
  const [book, edition] = shelf(id);
  if (preview) {
    await savePreview(key, next, TTL_SECONDS);
    return true;
  }
  if (!sql) {
    const file = localFile(key, id);
    const saved = readLocal<LocalTrial>(file)?.state.version;
    if ((saved ?? (uploadId.test(id) ? null : 0)) !== expected) return false;
    writeLocal<LocalTrial>(file, { expires: expiry(), state: next });
    return true;
  }
  const state = JSON.stringify(next);
  const expires = new Date(expiry()).toISOString();
  if (expected || uploadId.test(id)) {
    const rows = await sql`
      UPDATE trial_progress
      SET version = ${next.version}, state = ${state}::jsonb, expires_at = ${expires}
      WHERE reader_key = ${key} AND book_id = ${book} AND edition_id = ${edition} AND case_id = ${id}
        AND version = ${expected} AND expires_at > now()
      RETURNING version`;
    return rows.length === 1;
  }
  const [, rows] = await sql.transaction([
    sql`DELETE FROM trial_progress WHERE expires_at <= now()`,
    sql`
      INSERT INTO trial_progress
        (reader_key, book_id, edition_id, case_id, case_revision, version, state, expires_at)
      VALUES
        (${key}, ${book}, ${edition}, ${id}, ${REVISION}, ${next.version}, ${state}::jsonb, ${expires})
      ON CONFLICT (reader_key, book_id, edition_id, case_id)
        DO UPDATE SET version = EXCLUDED.version, state = EXCLUDED.state, expires_at = EXCLUDED.expires_at
        WHERE trial_progress.version = 0
      RETURNING version`,
  ]);
  return rows.length === 1;
}

export async function deleteTrial(id: string) {
  if (preview) return clearPreview(id);
  const [book, edition] = shelf(id);
  const key = await readerKey();
  if (!key) return;
  if (!sql) return rmSync(localFile(key, id), { force: true });
  await sql`
    DELETE FROM trial_progress
    WHERE reader_key = ${key} AND book_id = ${book} AND edition_id = ${edition} AND case_id = ${id}`;
}

const ROOM_TTL_SECONDS = 24 * 60 * 60;
const roomExpiry = () => Date.now() + ROOM_TTL_SECONDS * 1000;
type LocalRoom = { expires: number; state: Room };

/** Two devices need one shared store. Preview cookies and per-instance Vercel files are not shared. */
export const roomsAvailable = Boolean(sql) || (!preview && !process.env.VERCEL);

/** Uploads need the same store, because they do not fit in a cookie, and a model to write the case. */
export const uploadsAvailable =
  roomsAvailable && Boolean(process.env.SARVAM_API_KEY);

/** Stores a generated case as a new trial for this reader and returns its ID. */
export async function createUpload(key: string, upload: Upload) {
  const id = randomBytes(8).toString("hex");
  await openTrial(key, id, { ...initial(id), upload });
  return id;
}

/** Lists the cases from this reader's own books, most recently played first. */
export async function readUploads(): Promise<State[]> {
  const key = await readerKey();
  if (!key || !roomsAvailable) return [];
  if (sql) {
    const rows = await sql`
      SELECT state FROM trial_progress
      WHERE reader_key = ${key} AND book_id = ${UPLOADS} AND expires_at > now()
      ORDER BY expires_at DESC`;
    return rows.map((row) => row.state as State).filter((s) => s.upload);
  }
  if (!existsSync(localDir)) return [];
  return readdirSync(localDir)
    .filter(
      (file) =>
        file.startsWith(key + ".") &&
        uploadId.test(file.slice(key.length + 1, -".json".length)),
    )
    .flatMap((file) => readLocal<LocalTrial>(join(localDir, file)) ?? [])
    .sort((a, b) => b.expires - a.expires)
    .map((row) => row.state)
    .filter((s) => s.upload);
}

/** Stores a new match. Returns false when its code is already in use. */
export async function createRoom(room: Room) {
  if (!sql) {
    const file = localFile(room.code, "room");
    if (readLocal<LocalRoom>(file)) return false;
    writeLocal<LocalRoom>(file, { expires: roomExpiry(), state: room });
    return true;
  }
  const [, rows] = await sql.transaction([
    sql`DELETE FROM match_rooms WHERE expires_at <= now()`,
    sql`
      INSERT INTO match_rooms (code, version, state, expires_at)
      VALUES (${room.code}, ${room.version}, ${JSON.stringify(room)}::jsonb,
        ${new Date(roomExpiry()).toISOString()})
      ON CONFLICT (code) DO NOTHING
      RETURNING code`,
  ]);
  return rows.length === 1;
}

/** `code` must already match codeSchema, because it names a local file. */
export async function readRoom(code: string): Promise<Room | null> {
  if (!roomsAvailable) return null;
  if (!sql) return readLocal<LocalRoom>(localFile(code, "room"))?.state ?? null;
  const [row] = await sql`
    SELECT state FROM match_rooms WHERE code = ${code} AND expires_at > now()`;
  return row ? (row.state as Room) : null;
}

/** Commits `next` only if the stored match is one version behind it. Returns false otherwise. */
export async function saveRoom(next: Room) {
  if (!sql) {
    const file = localFile(next.code, "room");
    if (readLocal<LocalRoom>(file)?.state.version !== next.version - 1)
      return false;
    writeLocal<LocalRoom>(file, { expires: roomExpiry(), state: next });
    return true;
  }
  const rows = await sql`
    UPDATE match_rooms
    SET version = ${next.version}, state = ${JSON.stringify(next)}::jsonb,
      expires_at = ${new Date(roomExpiry()).toISOString()}
    WHERE code = ${next.code} AND version = ${next.version - 1} AND expires_at > now()
    RETURNING version`;
  return rows.length === 1;
}

/** Counts one model request for `key` and returns the total since its window opened. */
async function countModelRequest(key: string, seconds: number) {
  const expires = Date.now() + seconds * 1000;
  if (!sql) {
    const file = localFile(key, "model");
    const used = readLocal<{ expires: number; count: number }>(file);
    const row = {
      expires: used?.expires ?? expires,
      count: (used?.count ?? 0) + 1,
    };
    writeLocal(file, row);
    return row.count;
  }
  const [, rows] = await sql.transaction([
    sql`DELETE FROM model_requests WHERE expires_at <= now()`,
    sql`
      INSERT INTO model_requests (reader_key, count, expires_at)
      VALUES (${key}, 1, ${new Date(expires).toISOString()})
      ON CONFLICT (reader_key) DO UPDATE SET count = model_requests.count + 1
      RETURNING count`,
  ]);
  return rows[0].count as number;
}

/** Counts one model request against this reader's per-minute limit, shared by every model route. */
export async function allowModelRequest(): Promise<boolean> {
  const key = await readerKey();
  return (
    !!key && (await countModelRequest(key, 60)) <= MODEL_REQUESTS_PER_MINUTE
  );
}

/** The key that counts requests from this network address, or null outside a request. */
async function addressKey() {
  let address: string | null | undefined;
  try {
    // Vercel replaces this header, so a visitor cannot choose their own value there.
    address = (await requestHeaders()).get("x-forwarded-for")?.split(",")[0];
  } catch {}
  if (!address) return null;
  address = address.trim().replace(/^::ffff:/, "");
  // One IPv6 customer controls a whole /64 network, so count that instead of the address.
  if (address.includes(":"))
    address = address.split("::")[0].split(":").slice(0, 4).join(":");
  return hash("address:" + address);
}

/** Counts one request against the daily limits, which clearing cookies cannot reset. */
export async function allowDailyModelRequest(): Promise<boolean> {
  const address = await addressKey();
  if (
    address &&
    (await countModelRequest(address, DAY_SECONDS)) >
      ADDRESS_MODEL_REQUESTS_PER_DAY
  )
    return false;
  return (
    (await countModelRequest("site", DAY_SECONDS)) <=
    SITE_MODEL_REQUESTS_PER_DAY
  );
}

async function modelRequests(key: string) {
  if (!sql)
    return (
      readLocal<{ expires: number; count: number }>(localFile(key, "model"))
        ?.count ?? 0
    );
  const [row] = await sql`
    SELECT count FROM model_requests WHERE reader_key = ${key} AND expires_at > now()`;
  return row ? (row.count as number) : 0;
}

/** True when trying again soon cannot help, because a daily limit is used up. */
export async function dailyLimitReached(): Promise<boolean> {
  const address = await addressKey();
  return (
    (await modelRequests("site")) >= SITE_MODEL_REQUESTS_PER_DAY ||
    (!!address &&
      (await modelRequests(address)) >= ADDRESS_MODEL_REQUESTS_PER_DAY)
  );
}

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

export type TrialContext = {
  params: Promise<{ bookId: string; caseId: string }>;
};

export function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  return (
    !origin ||
    origin.replace(/^https?:\/\//, "") === request.headers.get("host")
  );
}

/** Resolves a published case, or this reader's upload, for a same-origin mutation. Otherwise returns the error response. */
export async function resolveCase(request: Request, { params }: TrialContext) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  const { bookId, caseId } = await params;
  const known =
    bookId === UPLOADS
      ? uploadId.test(caseId) && (await readTrial(caseId))
      : isPublished(bookId, caseId);
  return known ? caseId : reply({ error: "Unknown case" }, 404);
}
