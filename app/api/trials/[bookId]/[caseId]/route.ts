import { project } from "@/lib/server/engine";
import {
  deleteTrial,
  noReader,
  openTrial,
  renewReader,
  reply,
  resolveCase,
  type TrialContext,
} from "@/lib/server/session";

export async function POST(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  const key = await renewReader();
  if (!key) return noReader();
  const trial = await openTrial(key, id);
  return trial
    ? reply(project(trial.state))
    : reply({ error: "Unknown case" }, 404);
}

export async function DELETE(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  await deleteTrial(id);
  return new Response(null, { status: 204 });
}
