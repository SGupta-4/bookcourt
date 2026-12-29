import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { hindiCase, type Line } from "@/lib/shared/contracts";

export function audioPath(caseId: string, line: Line) {
  return join(
    process.cwd(),
    "content",
    "voices",
    caseId === hindiCase.caseId ? hindiCase.bookId : "frankenstein/pg84",
    caseId,
    "1",
    line.id + ".wav",
  );
}
export function withAvailability(caseId: string, line: Line): Line {
  return { ...line, audio: existsSync(audioPath(caseId, line)) };
}
