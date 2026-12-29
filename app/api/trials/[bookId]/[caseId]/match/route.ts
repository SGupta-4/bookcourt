import { argue, judge } from "@/lib/server/match";
import {
  allowModelRequest,
  noReader,
  renewReader,
  reply,
  resolveCase,
  type TrialContext,
} from "@/lib/server/session";
import { caseIds, matchSchema } from "@/lib/shared/contracts";

export async function POST(request: Request, context: TrialContext) {
  const known = await resolveCase(request, context);
  if (known instanceof Response) return known;
  // Uploaded books have no two-player match.
  const id = caseIds.find((c) => c === known);
  if (!id) return reply({ error: "Unknown case" }, 404);
  const body = matchSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ error: "Invalid turn" }, 400);

  if (process.env.SARVAM_API_KEY) {
    // The model limit is counted per reader, and a match can be a reader's first visit.
    if (!(await renewReader())) return noReader();
    if (!(await allowModelRequest()))
      return reply({ error: "Too many requests" }, 429);
  }
  const turn = body.data;
  const played =
    turn.type === "ARGUE"
      ? await argue(id, turn.side, turn.opposing)
      : await judge(id, turn.arguments);
  return played ? reply(played) : reply({ error: "No verdict" }, 502);
}
