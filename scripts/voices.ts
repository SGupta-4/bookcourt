import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  argumentsByCase,
  initial,
  later,
  project,
  testimony,
  transition,
} from "../lib/server/engine";
import { caseIds } from "../lib/shared/contracts";
import { interpret } from "../lib/server/sarvam";

const personas: Record<string, string> = {
  Prosecution: "simran_en_narration",
  Defense: "shubh_en_audiobook",
  Victor: "rustom_en_suspense",
};
async function run() {
  const key = process.env.SARVAM_API_KEY;
  const dry = process.argv.includes("--dry-run");
  if (!dry && !key) throw Error("Set SARVAM_API_KEY or use --dry-run");
  if (!dry) {
    const read = { type: "MARK_READ", version: 0, payload: {} } as const;
    const { challenge, readings } = project(
      transition(initial("bedside"), read)!,
    );
    const result = await interpret(
      "Haath badhaya tha. Attack karne ka proof kahan hai?",
      challenge!,
      readings.find((p) => p.id === challenge!.source)!.text,
    );
    if (!result) throw Error("No classification returned. Check API access.");
    console.log("Objection classified as", result);
  }
  const cache = new Map<string, Buffer>();
  for (const id of caseIds) {
    const dir = join("content/voices/frankenstein/pg84", id, "1");
    const lines = [
      ...argumentsByCase[id],
      ...testimony,
      ...(id === "abandonment" ? later : []),
    ];
    for (const line of lines) {
      const body = JSON.stringify({
        model: "bulbul:v4-flash",
        language_code: "en-IN",
        speaker: personas[line.speaker],
        text: line.text,
        output_audio_codec: "wav",
      });
      const digest = createHash("sha256").update(body).digest("hex");
      const path = join(dir, line.id + ".wav");
      console.log(id, line.id, personas[line.speaker]);
      const saved = await readFile(path + ".sha256", "utf8").catch(() => null);
      if (saved === digest) {
        const bytes = await readFile(path).catch(() => null);
        if (bytes?.length) {
          cache.set(digest, bytes);
          continue;
        }
      }
      if (dry) {
        const problem =
          saved === null
            ? "Missing hash"
            : saved !== digest
              ? "Outdated clip"
              : "Missing or empty clip";
        console.error(problem + ": " + path);
        process.exitCode = 1;
        continue;
      }
      let audio = cache.get(digest);
      if (!audio) {
        const res = await fetch("https://api.sarvam.ai/text-to-speech", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": key!,
          },
          body,
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw Error("Bulbul response " + res.status);
        audio = Buffer.from((await res.json()).audios[0], "base64");
        if (
          audio.subarray(0, 4).toString() !== "RIFF" ||
          audio.subarray(8, 12).toString() !== "WAVE"
        )
          throw Error("Invalid WAV");
        cache.set(digest, audio);
      }
      await mkdir(dir, { recursive: true });
      await writeFile(path, audio);
      await writeFile(path + ".sha256", digest);
    }
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
