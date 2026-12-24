import { project, transition } from "@/lib/server/engine";
import {
  openTrial,
  reply,
  resolveCase,
  saveTrial,
  type TrialContext,
} from "@/lib/server/session";
import { actionSchema } from "@/lib/shared/contracts";

export async function POST(request: Request, context: TrialContext) {
  const id = await resolveCase(request, context);
  if (id instanceof Response) return id;
  const action = actionSchema.safeParse(await request.json().catch(() => null));
  if (!action.success) return reply({ error: "Invalid action" }, 400);

  const { key, state } = await openTrial(id);
  if (action.data.version !== state.version) return reply(project(state), 409);
  const next = transition(state, action.data);
  if (!next) return reply(project(state), 422);
  if (await saveTrial(key, id, state.version, next))
    return reply(project(next));
  return reply(project((await openTrial(id)).state), 409);
}
