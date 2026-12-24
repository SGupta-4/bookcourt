import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { State } from "./engine";
import type { CaseId } from "@/lib/shared/contracts";

// Stateless demo only. Use Neon for atomic updates across concurrent tabs.
const name = (id: CaseId) => "bc-preview-" + id;
function secret() {
  const key = Buffer.from(process.env.BOOKCOURT_PREVIEW_KEY!.trim(), "hex");
  if (key.length !== 32) throw Error("Invalid preview configuration");
  return key;
}
export async function readPreview(
  reader: string,
  id: CaseId,
): Promise<State | null> {
  const cookie = (await cookies()).get(name(id))?.value;
  if (!cookie) return null;
  const data = Buffer.from(cookie, "base64url");
  try {
    const cipher = createDecipheriv(
      "aes-256-gcm",
      secret(),
      data.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(reader + ":pg84:1:" + id));
    cipher.setAuthTag(data.subarray(12, 28));
    const row = JSON.parse(
      Buffer.concat([
        cipher.update(data.subarray(28)),
        cipher.final(),
      ]).toString(),
    );
    return row.expires > Date.now() ? row.state : null;
  } catch {
    return null;
  }
}
export async function savePreview(reader: string, state: State, ttl: number) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv);
  cipher.setAAD(Buffer.from(reader + ":pg84:1:" + state.caseId));
  const bytes = Buffer.concat([
    cipher.update(JSON.stringify({ state, expires: Date.now() + ttl * 1000 })),
    cipher.final(),
  ]);
  const value = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString(
    "base64url",
  );
  (await cookies()).set(name(state.caseId), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ttl,
  });
}
export async function clearPreview(id: CaseId) {
  (await cookies()).delete(name(id));
}
