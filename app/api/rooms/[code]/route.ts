import { act, aiToMove, playAi, viewRoom, type Room } from "@/lib/server/room";
import {
  allowModelRequest,
  ensureReader,
  readerKey,
  readRoom,
  reply,
  sameOrigin,
  saveRoom,
} from "@/lib/server/session";
import { codeSchema, roomActionSchema } from "@/lib/shared/contracts";

// Starting a match between two judges can wait on two AI arguments.
export const maxDuration = 60;

type Context = { params: Promise<{ code: string }> };
const missing = () => reply({ error: "Unknown match" }, 404);

export async function GET(_: Request, { params }: Context) {
  const code = codeSchema.safeParse((await params).code);
  const key = await readerKey();
  const room = code.success && key ? await readRoom(code.data) : null;
  const view = room && viewRoom(room, key!);
  return view ? reply(view) : missing();
}

export async function POST(request: Request, { params }: Context) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  const code = codeSchema.safeParse((await params).code);
  if (!code.success) return missing();
  const action = roomActionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!action.success) return reply({ error: "Invalid action" }, 400);

  const key = await ensureReader();
  let room: Room | null = null;
  // Both players can act at once, so apply the action again if the other one saved first.
  for (let tries = 0; !room && tries < 5; tries++) {
    const current = await readRoom(code.data);
    if (!current) return missing();
    const next = act(current, key, action.data);
    if (!next) return reply({ error: "That action is unavailable" }, 422);
    if (next === current || (await saveRoom(next))) room = next;
  }
  if (!room) return reply({ error: "Try again" }, 409);

  // Joining and picking never run AI turns, so reloading the page cannot repeat one in progress.
  while (!["JOIN", "PICK"].includes(action.data.type) && aiToMove(room)) {
    if (process.env.SARVAM_API_KEY && !(await allowModelRequest())) break;
    const next = await playAi(room);
    if (!next) break;
    if (!(await saveRoom(next))) {
      room = (await readRoom(code.data)) ?? room;
      break;
    }
    room = next;
  }
  return reply(viewRoom(room, key));
}
