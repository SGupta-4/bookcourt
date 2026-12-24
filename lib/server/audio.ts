import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { CaseId, Line } from "@/lib/shared/contracts";

export function audioPath(caseId: CaseId, line: Line) {
  return join(
    process.cwd(),
    "content",
    "voices",
    "frankenstein",
    "pg84",
    caseId,
    "1",
    line.id + ".wav",
  );
}
export function withAvailability(caseId: CaseId, line: Line): Line {
  return { ...line, audio: existsSync(audioPath(caseId, line)) };
}
