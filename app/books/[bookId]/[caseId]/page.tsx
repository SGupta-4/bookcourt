import { notFound } from "next/navigation";
import { isPublished, uploadId } from "@/lib/shared/contracts";
import { CasePage } from "@/components/CasePage";
export default async function Page({
  params,
}: {
  params: Promise<{ bookId: string; caseId: string }>;
}) {
  const { bookId, caseId } = await params;
  const uploaded = bookId === "uploads" && uploadId.test(caseId);
  if (!uploaded && !isPublished(bookId, caseId)) notFound();
  return <CasePage id={caseId} />;
}
