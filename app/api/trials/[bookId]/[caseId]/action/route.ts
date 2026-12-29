import { project, transition } from "@/lib/server/engine";
import {
  noReader,
  renewReader,
  loadTrial,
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

  // An upload can be deleted in another tab while this request is on its way.
  const gone = () => reply({ error: "Unknown case" }, 404);
  const key = await renewReader();
  if (!key) return noReader();
  const state = await loadTrial(id);
  if (!state) return gone();
  if (action.data.version !== state.version) return reply(project(state), 409);
  const next = transition(state, action.data);
  if (!next) return reply(project(state), 422);
  if (await saveTrial(key, id, state.version, next))
    return reply(project(next));
  const latest = await loadTrial(id);
  return latest ? reply(project(latest), 409) : gone();
}
