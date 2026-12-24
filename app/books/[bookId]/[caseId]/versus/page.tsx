import { notFound } from "next/navigation";
import { caseIds } from "@/lib/shared/contracts";
import { matchCase } from "@/lib/server/match";
import { roomsAvailable } from "@/lib/server/session";
import Match from "@/components/Match";
export default async function Page({
  params,
}: {
  params: Promise<{ bookId: string; caseId: string }>;
}) {
  const { bookId, caseId } = await params;
  const id = caseIds.find((c) => c === caseId);
  if (bookId !== "frankenstein" || !id) notFound();
  return (
    <Match
      {...matchCase(id)}
      live={!!process.env.SARVAM_API_KEY}
      rooms={roomsAvailable}
    />
  );
}
