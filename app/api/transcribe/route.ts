import { transcribe } from "@/lib/server/sarvam";
import {
  allowModelRequest,
  dailyLimitReached,
  noReader,
  renewReader,
  reply,
  sameOrigin,
} from "@/lib/server/session";

// 30 seconds of browser audio is well under 1 MB.
const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  if (!process.env.SARVAM_API_KEY) return reply({ error: "Unavailable" }, 503);
  const audio = await request.blob();
  if (!/^audio\//.test(audio.type) || !audio.size || audio.size > MAX_BYTES)
    return reply({ error: "Invalid recording" }, 400);
  // A match can be a reader's first visit, and the limit is counted per reader.
  if (!(await renewReader())) return noReader();
  if (!(await allowModelRequest()))
    return reply({ error: "Too many requests" }, 429);
  const text = await transcribe(audio);
  if (text === null)
    return reply(
      { error: "No transcript" },
      (await dailyLimitReached()) ? 503 : 502,
    );
  return reply({ text });
}
