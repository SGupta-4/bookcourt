import { readFile } from "node:fs/promises";
import { audioPath } from "@/lib/server/audio";
import { project } from "@/lib/server/engine";
import { readTrial, reply } from "@/lib/server/session";
import { caseIds } from "@/lib/shared/contracts";

export async function GET(
  _: Request,
  {
    params,
  }: { params: Promise<{ bookId: string; caseId: string; lineId: string }> },
) {
  const { bookId, caseId, lineId } = await params;
  const id = caseIds.find((c) => c === caseId);
  const missing = () => reply({ error: "Unavailable" }, 404);
  if (bookId !== "frankenstein" || !id) return missing();
  const state = await readTrial(id);
  if (!state) return missing();
  const view = project(state);
  const line = [...(view.lines ?? []), view.witness].find(
    (l) => l?.id === lineId,
  );
  if (!line) return missing();
  try {
    const bytes = await readFile(audioPath(id, line));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "private, max-age=600",
        Vary: "Cookie",
      },
    });
  } catch {
    return missing();
  }
}
