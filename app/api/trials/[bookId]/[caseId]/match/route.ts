import { argue, judge } from "@/lib/server/match";
import {
  allowModelRequest,
  ensureReader,
  reply,
  resolveCase,
  type TrialContext,
} from "@/lib/server/session";
import { matchSchema } from "@/lib/shared/contracts";

export async function POST(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  const body = matchSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ error: "Invalid turn" }, 400);

  if (process.env.SARVAM_API_KEY) {
    // The model limit is counted per reader, and a match can be a reader's first visit.
    await ensureReader();
    if (!(await allowModelRequest()))
      return reply({ error: "Too many requests" }, 429);
  }
  const turn = body.data;
  return reply(
    turn.type === "ARGUE"
      ? await argue(id, turn.side, turn.opposing)
      : await judge(id, turn.arguments),
  );
}
