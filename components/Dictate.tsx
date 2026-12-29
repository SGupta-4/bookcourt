"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { send } from "@/lib/client/send";

// Sarvam accepts up to 30 seconds per recording.
const MAX_MS = 29000;

/** Records speech and adds its transcript to a text field, where the reader can edit it. */
export default function Dictate({
  text,
  maxLength,
  disabled,
  update,
  onActive,
}: {
  text: string;
  maxLength: number;
  disabled?: boolean;
  update: (text: string) => void;
  /** True from the first click until the transcript arrives, so parents can hold their submit button. */
  onActive: (active: boolean) => void;
}) {
  const [state, set] = useState<"idle" | "starting" | "recording" | "writing">(
    "idle",
  );
  const [status, say] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const closed = useRef<AbortController | null>(null);
  // The reader can keep typing while a recording is transcribed.
  const latest = useRef({ text, update });
  useEffect(() => {
    latest.current = { text, update };
  });
  useEffect(() => {
    const controller = new AbortController();
    closed.current = controller;
    return () => {
      controller.abort();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const finish = (message: string) => {
    set("idle");
    onActive(false);
    say(message);
  };
  async function record() {
    const { signal } = closed.current!;
    set("starting");
    onActive(true);
    say("");
    document.querySelectorAll("audio").forEach((a) => a.pause());
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const fail = () => {
      if (!signal.aborted)
        finish(
          "Could not use the microphone. Allow it in your browser, or type instead.",
        );
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) return release();
      const rec = new MediaRecorder(stream);
      recorder.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      let failed = false;
      // The browser always sends a stop event after an error.
      rec.onerror = () => (failed = true);
      // Also fires when the microphone is unplugged or its permission is withdrawn.
      rec.onstop = () => {
        release();
        if (failed) return fail();
        if (!signal.aborted) write(new Blob(chunks, { type: rec.mimeType }));
      };
      rec.start();
      timer = setTimeout(() => rec.stop(), MAX_MS);
      set("recording");
      say(
        "Listening for up to 30 seconds. Sarvam turns the recording to text.",
      );
    } catch {
      release();
      fail();
    }
  }
  async function write(audio: Blob) {
    const { signal } = closed.current!;
    set("writing");
    say("Writing down what you said…");
    try {
      const res = await send("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": audio.type },
        body: audio,
        signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      });
      if (res.status === 429)
        return finish("Too many requests. Wait a minute, or type instead.");
      if (res.status === 503)
        return finish(
          "Speech has reached its daily limit. Type instead, or try again tomorrow.",
        );
      if (!res.ok) throw Error();
      const said: string = (await res.json()).text;
      if (signal.aborted) return;
      if (!said) return finish("No speech heard. Try again, or type instead.");
      const { text, update } = latest.current;
      const full = [text.trim(), said].filter(Boolean).join(" ");
      update(full.slice(0, maxLength));
      finish(
        full.length > maxLength
          ? `Added, but cut at ${maxLength} characters.`
          : "Added. Check the text before you submit.",
      );
    } catch {
      if (!signal.aborted)
        finish("Could not write that down. Try again, or type instead.");
    }
  }
  return (
    <div>
      <button
        type="button"
        className="secondary"
        disabled={disabled || state === "starting" || state === "writing"}
        onClick={() =>
          state === "recording" ? recorder.current!.stop() : record()
        }
      >
        {state === "recording" ? <Square /> : <Mic />}
        {state === "recording" ? "Stop" : "Speak"}
      </button>
      <p className="fine" role="status">
        {status}
      </p>
    </div>
  );
}
