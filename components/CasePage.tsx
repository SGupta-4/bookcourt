import { readTrial } from "@/lib/server/session";
import { initial, project } from "@/lib/server/engine";
import type { CaseId } from "@/lib/shared/contracts";
import Trial from "@/components/Trial";
export async function CasePage({ id }: { id: CaseId }) {
  const state = (await readTrial(id)) ?? initial(id);
  return <Trial initial={project(state)} />;
}
