import {
  allowModelRequest,
  createUpload,
  dailyLimitReached,
  noReader,
  renewReader,
  reply,
  sameOrigin,
  uploadsAvailable,
} from "@/lib/server/session";
import { writeCase } from "@/lib/server/upload";
import { uploadSchema } from "@/lib/shared/contracts";
import { split } from "@/lib/shared/text";

// Writing a case usually takes 20 to 45 seconds.
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return reply({ error: "Cross-origin request refused" }, 403);
  if (!uploadsAvailable) return reply({ error: "Unavailable" }, 503);
  const body = uploadSchema.safeParse(await request.json().catch(() => null));
  // A case quotes two passages, so one sentence can never pass the checks.
  if (!body.success || split(body.data.text).length < 2)
    return reply({ error: "Invalid chapter" }, 400);
  const key = await renewReader();
  if (!key) return noReader();
  if (!(await allowModelRequest()))
    return reply({ error: "Too many requests" }, 429);
  const upload = await writeCase(body.data);
  if (!upload)
    return reply(
      { error: "No case written" },
      (await dailyLimitReached()) ? 503 : 502,
    );
  return reply({ id: await createUpload(key, upload) }, 201);
}
