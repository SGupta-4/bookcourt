import { project } from "@/lib/server/engine";
import {
  deleteTrial,
  openTrial,
  reply,
  resolveCase,
  type TrialContext,
} from "@/lib/server/session";

export async function POST(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  return reply(project((await openTrial(id)).state));
}

export async function DELETE(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  await deleteTrial(id);
  return new Response(null, { status: 204 });
}
