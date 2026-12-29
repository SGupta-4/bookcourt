import { reply, sameOrigin, startReader } from "@/lib/server/session";

/** Gives a new visitor the cookie that every save needs. lib/client/send.ts calls it when a save has none. */
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  await startReader();
  return reply({});
}
