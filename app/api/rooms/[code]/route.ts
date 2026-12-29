import { act, aiToMove, playAi, viewRoom, type Room } from "@/lib/server/room";
import {
  allowModelRequest,
  noReader,
  renewReader,
  readerKey,
  readRoom,
  reply,
  sameOrigin,
  saveRoom,
} from "@/lib/server/session";
import { codeSchema, roomActionSchema } from "@/lib/shared/contracts";

// Starting a match between two judges can wait on two AI arguments.
export const maxDuration = 60;

// Longer than one AI turn's 20-second limit, so only a turn that was lost can be taken over.
const AI_TURN_MS = 30000;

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

  const key = await renewReader();
  if (!key) return noReader();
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
    if ((room.aiUntil ?? 0) > Date.now())
      return reply(viewRoom(room, key), 202);
    // Only the request that saves this may spend credits on the turn.
    const turn: Room = {
      ...room,
      version: room.version + 1,
      aiUntil: Date.now() + AI_TURN_MS,
    };
    const claimed = await saveRoom(turn);
    const allowed =
      claimed && (!process.env.SARVAM_API_KEY || (await allowModelRequest()));
    const played = allowed ? await playAi(turn) : null;
    const next: Room = {
      ...(played ?? turn),
      version: turn.version + 1,
      aiUntil: undefined,
    };
    if (claimed && (await saveRoom(next))) {
      room = next;
      if (!played) break;
      continue;
    }
    const latest: Room | null = await readRoom(code.data);
    if (!latest) return missing();
    room = latest;
  }
  return reply(viewRoom(room, key));
}
