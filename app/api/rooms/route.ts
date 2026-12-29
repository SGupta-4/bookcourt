import { randomInt } from "node:crypto";
import { z } from "zod";
import { newRoom } from "@/lib/server/room";
import {
  createRoom,
  noReader,
  renewReader,
  reply,
  roomsAvailable,
  sameOrigin,
} from "@/lib/server/session";
import { caseIds, codeLetters } from "@/lib/shared/contracts";

const schema = z.strictObject({ caseId: z.enum(caseIds) });
const randomCode = () =>
  Array.from(
    { length: 6 },
    () => codeLetters[randomInt(codeLetters.length)],
  ).join("");

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ error: "Unknown case" }, 400);
  if (!roomsAvailable) return reply({ error: "Unavailable" }, 503);
  const key = await renewReader();
  if (!key) return noReader();
  for (let tries = 0; tries < 5; tries++) {
    const code = randomCode();
    if (await createRoom(newRoom(code, body.data.caseId, key)))
      return reply({ code }, 201);
  }
  return reply({ error: "Unavailable" }, 503);
}
