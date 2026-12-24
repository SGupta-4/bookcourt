import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { readTrial } from "@/lib/server/session";
import { initial, project } from "@/lib/server/engine";
import { uploadId } from "@/lib/shared/contracts";
import Trial from "@/components/Trial";
export async function CasePage({
  id,
  children,
}: {
  id: string;
  children?: ReactNode;
}) {
  const saved = await readTrial(id);
  if (!saved && uploadId.test(id)) notFound();
  const state = saved ?? initial(id);
  return <Trial initial={project(state)}>{children}</Trial>;
}
