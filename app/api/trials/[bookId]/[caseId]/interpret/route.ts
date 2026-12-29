import { z } from "zod";
import { initial, project } from "@/lib/server/engine";
import { uploadId } from "@/lib/shared/contracts";
import { interpret } from "@/lib/server/sarvam";
import {
  allowModelRequest,
  readTrial,
  reply,
  resolveCase,
  type TrialContext,
} from "@/lib/server/session";

const schema = z.strictObject({
  version: z.number().int().min(0),
  claimId: z.string().max(60),
  text: z.string().trim().min(1).max(400),
});

export async function POST(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return reply({ error: "Invalid objection" }, 400);

  const state = await readTrial(id);
  if (!state && uploadId.test(id)) return reply({ error: "Unknown case" }, 404);
  const snapshot = project(state ?? initial(id));
  if (body.data.version !== snapshot.version) return reply(snapshot, 409);
  const { challenge, readings } = snapshot;
  if (challenge?.id !== body.data.claimId) return reply(snapshot, 422);
  if (!(await allowModelRequest())) return reply({ reason: null }, 429);
  const evidence = readings.find((p) => p.id === challenge.source)!.text;
  return reply({
    reason: await interpret(body.data.text, challenge, evidence),
  });
}
