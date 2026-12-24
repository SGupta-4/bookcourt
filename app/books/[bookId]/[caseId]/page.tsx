import { notFound } from "next/navigation";
import { caseIds } from "@/lib/shared/contracts";
import { CasePage } from "@/components/CasePage";
export default async function Page({
  params,
}: {
  params: Promise<{ bookId: string; caseId: string }>;
}) {
  const { bookId, caseId } = await params;
  const id = caseIds.find((c) => c === caseId);
  if (bookId !== "frankenstein" || !id) notFound();
  return <CasePage id={id} />;
}
