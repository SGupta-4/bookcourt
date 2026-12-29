"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Pin,
  BookOpen,
  Scale,
  UserRound,
  Check,
  Headphones,
  Pause,
  Undo2,
  MessageCircle,
  FileText,
} from "lucide-react";
import type { Controls } from "./Trial";
import Dictate from "./Dictate";
import {
  sides,
  type Line,
  type Question,
  type Reason,
} from "@/lib/shared/contracts";

export function Choices({
  question,
  value,
  select,
}: {
  question: Question;
  value: string;
  select: (s: string) => void;
}) {
  return (
    <fieldset>
      <legend>{question.prompt}</legend>
      <div className="choices">
        {question.choices.map((c) => (
          <button
            type="button"
            key={c}
            aria-pressed={value === c}
            onClick={() => select(c)}
          >
            {c}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
function Speech({ line, controls }: { line: Line; controls: Controls }) {
  const [sound, play] = useState<"idle" | "playing" | "unavailable">("idle");
  const audio = useRef<HTMLAudioElement>(null);
  const witness = !sides.some((side) => side === line.speaker);
  useEffect(() => {
    const a = audio.current;
    return () => a?.pause();
  }, []);
  return (
    <section className="speech">
      <div className="speaker">
        {witness ? <UserRound /> : <Scale />}
        {line.speaker}
        <small>{witness ? "Witness · Verbatim" : "Argument"}</small>
      </div>
      <blockquote>{witness ? "“" + line.text + "”" : line.text}</blockquote>
      <div className="speech-foot">
        <button
          className="text-button"
          onClick={() => controls.open(line.source)}
        >
          <BookOpen />
          Source · {line.source}
        </button>
        {!line.audio ? (
          <span>Captions only</span>
        ) : sound === "unavailable" ? (
          <span role="status">Audio unavailable · captions on</span>
        ) : (
          <button
            className="text-button"
            onClick={async () => {
              const el = audio.current!;
              if (!el.paused) {
                el.pause();
                return;
              }
              document.querySelectorAll("audio").forEach((a) => a.pause());
              el.src =
                `/api/trials/${controls.view.bookId}/${controls.view.caseId}` +
                `/audio/${line.id}`;
              try {
                await el.play();
                play("playing");
              } catch (error) {
                if (!(
                  error instanceof DOMException && error.name === "AbortError"
                ))
                  play("unavailable");
              }
            }}
          >
            {sound === "playing" ? (
              <>
                <Pause />
                Pause
              </>
            ) : (
              <>
                <Headphones />
                Listen
              </>
            )}
          </button>
        )}
        <audio
          ref={audio}
          onEnded={() => play("idle")}
          onPause={() =>
            play((state) => (state === "playing" ? "idle" : state))
          }
        />
      </div>
    </section>
  );
}
type WithDraft<T> = Controls & { draft: T; update: (value: T) => void };
type ChallengeControls = WithDraft<{
  text: string;
  span: string;
  reason: Reason | undefined;
}>;
function Objection({
  view: v,
  busy,
  send,
  open,
  draft,
  update,
}: ChallengeControls) {
  const { live } = v;
  const { labels, source } = v.challenge!;
  const { span, reason, text } = draft;
  const [status, say] = useState("");
  const [loading, wait] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function interpret() {
    const controller = new AbortController();
    pending.current = controller;
    wait(true);
    say("");
    try {
      const res = await fetch(`/api/trials/${v.bookId}/${v.caseId}/interpret`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: v.version,
          claimId: v.challenge!.id,
          text,
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4500)]),
      });
      const reply = await res.json();
      if (!reply.reason) throw Error();
      if (controller.signal.aborted) return;
      update({ ...draft, reason: reply.reason });
      say(
        (live ? "Suggested" : "Local") +
          " reason selected. Confirm it or choose another.",
      );
    } catch {
      say("No suggestion available. Choose a reason below.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="objection">
      <h3>Challenge the defense</h3>
      <p>
        Which word casts doubt on the claim? Select it in the witness’s words.
      </p>
      <div className="words">
        {v.challenge!.words.map((w) => (
          <button
            key={w.id}
            aria-pressed={span === w.id}
            disabled={loading}
            onClick={() => update({ ...draft, span: w.id })}
          >
            {w.text}
          </button>
        ))}
      </div>
      <button className="text-button" onClick={() => open(source)}>
        <BookOpen />
        Full passage · {source}
      </button>
      <label htmlFor="objection">
        Explain in English, Hindi or Hinglish (optional)
      </label>
      <textarea
        id="objection"
        placeholder="I object because…"
        value={text}
        maxLength={400}
        disabled={loading}
        onChange={(e) => update({ ...draft, text: e.target.value })}
      />
      {live && (
        <Dictate
          text={text}
          maxLength={400}
          disabled={loading}
          update={(text) => update({ ...draft, text })}
          onActive={setSpeaking}
        />
      )}
      <button
        className="secondary"
        disabled={loading || speaking || !text.trim()}
        onClick={interpret}
      >
        {loading ? "Checking…" : "Suggest a reason"}
      </button>
      <p className="fine" role="status">
        {status ||
          (live
            ? "Suggestions send your text to Sarvam. You can also choose directly."
            : "Preview suggestions use simple keyword matching. You can choose directly.")}
      </p>
      <fieldset>
        <legend>Choose your reason</legend>
        <div className="choices">
          {(Object.keys(labels) as Reason[]).map((id) => (
            <button
              key={id}
              disabled={loading}
              aria-pressed={reason === id}
              onClick={() => update({ ...draft, reason: id })}
            >
              {labels[id]}
            </button>
          ))}
        </div>
      </fieldset>
      <button
        className="primary"
        disabled={busy || loading || speaking || !span || !reason}
        onClick={() =>
          send({ type: "OBJECT", payload: { span, reason: reason! } })
        }
      >
        Submit objection <ArrowRight />
      </button>
      {v.response && (
        <div className="hint" role="status">
          {v.response.message}
        </div>
      )}
    </section>
  );
}
export function Hearing(c: ChallengeControls) {
  const { view: v, busy, send } = c;
  const [object, setObject] = useState(
    !!v.challenge &&
      (!!c.draft.text || !!c.draft.span || !!c.draft.reason || !!v.response),
  );
  const [ask, setAsk] = useState(!!v.witness);
  const actions = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const reveal = () =>
    requestAnimationFrame(() =>
      target.current?.scrollIntoView({ block: "nearest" }),
    );
  useEffect(() => {
    if (v.response) reveal();
  }, [v.response]);
  return (
    <>
      <h2>Hear the arguments</h2>
      {v.lines?.map((line) => (
        <Speech key={line.id} line={line} controls={c} />
      ))}
      {v.challenge && (
        <div className="actions" ref={actions}>
          <button
            className="primary"
            aria-expanded={object}
            onClick={() => {
              setObject(!object);
              reveal();
            }}
          >
            Object
          </button>
          <button
            className="secondary"
            aria-expanded={ask}
            onClick={() => setAsk(!ask)}
          >
            <MessageCircle />
            Ask the witness
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => send({ type: "PASS", payload: {} })}
          >
            Let it stand
          </button>
        </div>
      )}
      {ask && v.challenge && (
        <div className="choices">
          {v.questions?.map((q, i) => (
            <button
              key={q}
              disabled={busy}
              onClick={() =>
                send({ type: "WITNESS", payload: { question: i } })
              }
            >
              {q}
            </button>
          ))}
        </div>
      )}
      {v.witness && (ask || object || !v.challenge) && (
        <Speech key={v.witness.id} line={v.witness} controls={c} />
      )}
      <div ref={target}>
        {object && v.challenge && <Objection {...c} />}
        {v.response?.success && (
          <div className="sustained" role="status">
            <strong>Objection sustained</strong>
            <blockquote>{v.response.message}</blockquote>
            <button
              className="text-button"
              onClick={() => c.open(v.response!.source)}
            >
              <BookOpen />
              Source · {v.response.source}
            </button>
          </div>
        )}
      </div>
      {v.challenge && (ask || object) && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setAsk(false);
            setObject(false);
            actions.current
              ?.querySelector("button")
              ?.focus({ preventScroll: true });
            actions.current?.scrollIntoView({ block: "center" });
          }}
        >
          <ArrowLeft /> Back to arguments
        </button>
      )}
      {!v.challenge && (
        <button
          className="primary"
          disabled={busy}
          onClick={() => send({ type: "PROCEED", payload: {} })}
        >
          {v.index && !v.recallAnswered
            ? "Close exhibits for recall"
            : "Give a ruling"}
          <ArrowRight />
        </button>
      )}
    </>
  );
}
export function Ruling({
  view: v,
  busy,
  send,
  draft,
  update,
}: WithDraft<{ choice: string; reason: string; answers: string[] }>) {
  const { choice, answers, reason } = draft;
  const [speaking, setSpeaking] = useState(false);
  const pinned = v.pins.length === v.index + 1;
  const ready =
    choice &&
    reason.trim().length >= 3 &&
    pinned &&
    (!v.reasoning || v.reasoning.every((_, i) => answers[i]));
  const provisional = v.index + 1 < v.total;
  return (
    <>
      <h2>{provisional ? "Provisional ruling" : "Final ruling"}</h2>
      {v.feedback && <p className="hint">{v.feedback}</p>}
      {v.rulings[0] && (
        <p>
          First ruling · <b>{v.rulings[0].choice}</b>
          <br />
          {v.rulings[0].reason}
        </p>
      )}
      {v.reasoning?.map((q, i) => (
        <Choices
          key={q.prompt}
          question={q}
          value={answers[i]}
          select={(s) => {
            const a = [...answers];
            a[i] = s;
            update({ ...draft, answers: a });
          }}
        />
      ))}
      <h3>Pin one passage per scene</h3>
      {v.readings.map((p) => (
        <button
          key={p.id}
          className="citation"
          disabled={busy}
          aria-pressed={v.pins.includes(p.id)}
          onClick={() => send({ type: "PIN", payload: { id: p.id } })}
        >
          <span>
            {v.pins.includes(p.id) ? <Check /> : <Pin />} {p.chapter} · {p.id}
          </span>
          {p.text}
        </button>
      ))}
      <Choices
        question={{ prompt: v.question, choices: v.verdicts }}
        value={choice}
        select={(choice) => update({ ...draft, choice })}
      />
      <label htmlFor="reason">
        {v.index
          ? "How does the new account affect your ruling?"
          : "Explain your ruling in one sentence."}
      </label>
      <textarea
        id="reason"
        maxLength={400}
        value={reason}
        onChange={(e) => update({ ...draft, reason: e.target.value })}
      />
      {v.live && (
        <Dictate
          text={reason}
          maxLength={400}
          update={(reason) => update({ ...draft, reason })}
          onActive={setSpeaking}
        />
      )}
      <button
        className="primary"
        disabled={busy || speaking || !ready}
        onClick={() =>
          send({
            type: "RULE",
            payload: { choice, reason: reason.trim(), answers },
          })
        }
      >
        Save {provisional ? "provisional" : "final"} ruling <ArrowRight />
      </button>
      {!ready && (
        <p className="fine">
          {!pinned
            ? `To save, pin ${v.index ? "one passage from each scene" : "a passage"} above.`
            : `To save, ${v.reasoning ? "answer each question" : "choose a verdict"} and explain your ruling.`}
        </p>
      )}
    </>
  );
}
export function Results({ view: v, busy, send, open }: Controls) {
  const score = v.score!;
  return (
    <>
      <h2>Case closed</h2>
      <div className="verdicts">
        {v.rulings.map((r, i) => (
          <section key={i}>
            <div className="kicker">
              {i === v.total - 1 ? "Final" : "Provisional"} ruling
            </div>
            <h3>{r.choice}</h3>
            <p>{r.reason}</p>
            {r.pins.map((id) => (
              <button className="text-button" key={id} onClick={() => open(id)}>
                <FileText />
                {id}
              </button>
            ))}
          </section>
        ))}
      </div>
      <h3>
        Reasoning score · {score.reduce((a, b) => a + b.earned, 0)} /{" "}
        {score.reduce((a, b) => a + b.max, 0)}
      </h3>
      {score.map((row) => (
        <div className="points" key={row.label}>
          {row.label}
          <b>
            {row.earned} / {row.max}
          </b>
        </div>
      ))}
      <p className="fine">Your verdict and writing do not affect your score.</p>
      <blockquote>{v.analysis}</blockquote>
      <h3>Counterargument</h3>
      <p>{v.counter}</p>
      <div className="actions">
        <a className="primary" href="/books/frankenstein">
          Browse cases <ArrowRight />
        </a>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (confirm("Replace this result and start again?"))
              send({ type: "RESTART", payload: {} });
          }}
        >
          <Undo2 />
          Replay
        </button>
      </div>
    </>
  );
}
