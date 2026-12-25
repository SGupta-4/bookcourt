import { matchCase } from "@/lib/server/match";
import { viewRoom } from "@/lib/server/room";
import { readerKey, readRoom } from "@/lib/server/session";
import { codeSchema } from "@/lib/shared/contracts";
import { JoinForm } from "@/components/Frame";
import Room from "@/components/Room";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[]; join?: string }>;
}) {
  const { join, ...query } = await searchParams;
  const code = codeSchema.safeParse(query.code);
  const room = code.success ? await readRoom(code.data) : null;
  if (room) {
    const key = await readerKey();
    const seated = key ? viewRoom(room, key) : null;
    return (
      <Room
        {...matchCase(room.caseId)}
        code={room.code}
        live={!!process.env.SARVAM_API_KEY}
        seated={seated}
        full={!seated && room.players.length > 1}
        join={join === "1"}
      />
    );
  }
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
