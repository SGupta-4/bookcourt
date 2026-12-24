import { matchCase } from "@/lib/server/match";
import { readRoom } from "@/lib/server/session";
import { codeSchema } from "@/lib/shared/contracts";
import { JoinForm } from "@/components/Frame";
import Room from "@/components/Room";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const code = codeSchema.safeParse((await searchParams).code);
  const room = code.success ? await readRoom(code.data) : null;
  if (room)
    return (
      <Room
        {...matchCase(room.caseId)}
        code={room.code}
        live={!!process.env.SARVAM_API_KEY}
      />
    );
  return (
    <main className="wrap library">
      <div className="kicker">Two players</div>
      <h1>No match found</h1>
      <p>Check the code with the other player. Codes expire after a day.</p>
      <JoinForm />
      <a className="text-button" href="/books/frankenstein">
        Browse cases
      </a>
    </main>
  );
}
