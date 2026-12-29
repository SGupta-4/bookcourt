import { readFile } from "node:fs/promises";
import { audioPath } from "@/lib/server/audio";
import { project } from "@/lib/server/engine";
import { readTrial, reply } from "@/lib/server/session";
import { isPublished } from "@/lib/shared/contracts";

export async function GET(
  _: Request,
  {
    params,
  }: { params: Promise<{ bookId: string; caseId: string; lineId: string }> },
) {
  const { bookId, caseId, lineId } = await params;
  const missing = () => reply({ error: "Unavailable" }, 404);
  if (!isPublished(bookId, caseId)) return missing();
  const state = await readTrial(caseId);
  if (!state) return missing();
  const view = project(state);
  const line = [...(view.lines ?? []), view.witness].find(
    (l) => l?.id === lineId,
  );
  if (!line) return missing();
  try {
    const bytes = await readFile(audioPath(caseId, line));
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
