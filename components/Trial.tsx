"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  Gavel,
  LockKeyhole,
  Pin,
  Scale,
  Trash2,
  Minus,
  Plus,
  ScrollText,
  Bookmark,
} from "lucide-react";
import { send as post } from "@/lib/client/send";
import {
  hindiCase,
  type Action,
  type Reason,
  type Snapshot,
} from "@/lib/shared/contracts";
import { Modal } from "./Frame";
import { Hearing, Ruling, Choices, Results } from "./Hearing";

export type Send = (
  action: Action extends infer A
    ? A extends Action
      ? Omit<A, "version">
      : never
    : never,
) => void;
export type Controls = {
  view: Snapshot;
  send: Send;
  open: (id?: string) => void;
  busy: boolean;
};

function Banner({ view: v }: { view: Snapshot }) {
  return (
    <div className="banner">
      <div className="art" aria-hidden="true">
        {v.bookId === "frankenstein" && (
          <img src="/castle.webp" alt="" className="castle" />
        )}
        <img className="seal" src="/seal.png" alt="" />
      </div>
      <div className="headline">
        <div className="kicker case-no">
          {v.bookId === "uploads"
            ? "Your book"
            : v.bookId === hindiCase.bookId
              ? "Hindi book"
              : "Case 00" + (v.total === 2 ? "1" : "2")}
        </div>
        <h1 className={v.title.length > 16 ? "long" : undefined}>{v.title}</h1>
        {v.author && <div className="author">by {v.author}</div>}
        <h2>{v.question}</h2>
        <div className="stats">
          <span>
            <Clock3 /> {v.total === 2 ? "5" : "3"} min
          </span>
          <i />
          <span>
            <BookOpen /> {v.total === 2 ? "Selected scenes" : "Single chapter"}
          </span>
          <i />
          <span>
            <Scale /> {v.total} hearing{v.total === 1 ? "" : "s"}
          </span>
        </div>
      </div>
    </div>
  );
}
type BackStep = "read" | "hearing";
function Timeline({
  view: v,
  busy,
  back,
}: {
  view: Snapshot;
  busy: boolean;
  back: (step: BackStep) => void;
}) {
  const stages = ["Read the scene", "Hear arguments", "Give a ruling"];
  const current =
    v.phase === "read"
      ? 0
      : v.phase === "hearing"
        ? 1
        : v.phase === "pause" || v.phase === "result"
          ? 3
          : 2;
  return (
    <section className="timeline">
      <h3>Case progress</h3>
      {Array.from({ length: v.total }, (_, i) => {
        const done = i < v.index || (i === v.index && current === 3);
        const locked = i > v.index;
        return (
          <div
            key={i}
            className={
              "checkpoint " + (locked ? "locked" : done ? "done" : "now")
            }
          >
            <div className="medal">
              {locked ? <LockKeyhole /> : done ? <Check /> : <Gavel />}
            </div>
            <div>
              <div className="checkpoint-title">
                Hearing {i + 1}
                {locked ? (
                  <span className="tag">Sealed</span>
                ) : done ? (
                  <span className="tag">Complete</span>
                ) : null}
              </div>
              {!locked && !done && (
                <ol>
                  {stages.map((stage, j) => (
                    <li
                      key={stage}
                      aria-current={current === j ? "step" : undefined}
                    >
                      {j < current ? (
                        <button
                          disabled={busy}
                          onClick={() => back(j === 0 ? "read" : "hearing")}
                        >
                          <Check />
                          {stage}
                        </button>
                      ) : (
                        <>
                          <i />
                          {j === 2 && v.phase === "recall"
                            ? "Recall the scene"
                            : stage}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
function Pins({ view: v, open }: Controls) {
  const saved = v.readings.filter((p) => v.pins.includes(p.id));
  return (
    <section className="pins">
      <h3>
        <Pin />
        Pinned evidence<span>{saved.length}</span>
      </h3>
      {!saved.length ? (
        <p>Tap a passage to pin it here for your ruling.</p>
      ) : (
        saved.map((p) => (
          <button className="pinned" key={p.id} onClick={() => open(p.id)}>
            <b>{p.chapter}</b>“{p.text.slice(0, 70)}…”
          </button>
        ))
      )}
      {v.phase !== "read" && (
        <button className="text-button" onClick={() => open()}>
          <FileText />
          View evidence
        </button>
      )}
    </section>
  );
}
function Reader({ view: v, busy, send }: Controls) {
  const [size, resize] = useState(0);
  return (
    <>
      <div className="ribbon">
        <BookOpen />
      </div>
      <div className="read-head">
        <div>
          <div className="kicker">
            Reading {v.index + 1} of {v.total}
          </div>
          <h2>
            {v.readings[0].chapter}
            {v.account && <span>{v.account}</span>}
          </h2>
        </div>
        <div className="sizer">
          <button
            aria-label="Decrease text size"
            disabled={size <= -2}
            onClick={() => resize(size - 1)}
          >
            <Minus />
          </button>
          Aa
          <button
            aria-label="Increase text size"
            disabled={size >= 4}
            onClick={() => resize(size + 1)}
          >
            <Plus />
          </button>
        </div>
      </div>
      <p className="context">{v.context}</p>
      <div
        className="prose"
        style={{ fontSize: "calc(var(--reading) + " + size * 2 + "px)" }}
      >
        {v.readings.map((p, i) => (
          <div key={p.id}>
            {i > 0 && v.index === 0 && (
              <div className="ellipsis" aria-label="Text omitted">
                [ … ]
              </div>
            )}
            <button
              className="passage"
              aria-pressed={v.pins.includes(p.id)}
              title={v.pins.includes(p.id) ? "Unpin passage" : "Pin passage"}
              disabled={busy}
              onClick={() => {
                if (!window.getSelection()?.toString())
                  send({ type: "PIN", payload: { id: p.id } });
              }}
            >
              {p.text}
              <Bookmark className="bookmark" aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <div className="read-bottom">
        <span>
          <Pin />
          Tap a passage to pin it
        </span>
        <button
          className="primary"
          disabled={busy}
          onClick={() => send({ type: "MARK_READ", payload: {} })}
        >
          I’ve read this scene <ArrowRight />
        </button>
      </div>
    </>
  );
}
export function Evidence({
  view: v,
  send,
  busy,
  focus,
}: {
  view: Snapshot;
  send: Send;
  busy: boolean;
  focus?: string;
}) {
  const permit = ["read", "hearing", "rule"].includes(v.phase);
  const source = focus ? v.readings.filter((p) => p.id === focus) : v.readings;
  return (
    <div>
      {source.map((p) => (
        <div className="exhibit" key={p.id}>
          <div className="kicker">
            {p.chapter} · {p.id}
          </div>
          <strong>{p.narrator}</strong>
          <blockquote>{p.text}</blockquote>
          {permit && (
            <button
              className="secondary"
              aria-pressed={v.pins.includes(p.id)}
              disabled={busy}
              onClick={() => send({ type: "PIN", payload: { id: p.id } })}
            >
              <Pin />
              {v.pins.includes(p.id) ? "Unpin passage" : "Pin passage"}
            </button>
          )}
        </div>
      ))}
      <p className="fine">{v.credit}</p>
    </div>
  );
}
function Continue() {
  return (
    <a
      className="text-button"
      href="https://www.gutenberg.org/files/84/84-h/84-h.htm#chap05"
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (
          !confirm(
            "The full edition includes spoilers beyond this case. Open Chapter 5 in a new tab?",
          )
        )
          e.preventDefault();
      }}
    >
      Continue reading the full book <ArrowRight />
    </a>
  );
}
const blankRuling = { choice: "", reason: "", answers: [] as string[] };
const blankObjection = {
  text: "",
  span: "",
  reason: undefined as Reason | undefined,
};

export default function Trial({ initial }: { initial: Snapshot }) {
  const [v, set] = useState(initial);
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  const [drawer, show] = useState<string | null>(null);
  const [answer, choose] = useState("");
  const [ruling, setRuling] = useState(blankRuling);
  const [objection, setObjection] = useState(blankObjection);
  const [confirmBack, setConfirmBack] = useState<BackStep | null>(null);
  const panel = useRef<HTMLElement>(null);
  const sync = useRef(false);
  const api = `/api/trials/${v.bookId}/${v.caseId}`;
  const uploaded = v.bookId === "uploads";
  const frankenstein = v.bookId === "frankenstein";
  // Covers the English controls too, because Hindi voices and fonts handle both scripts.
  const lang = v.bookId === hindiCase.bookId ? "hi" : undefined;
  useEffect(() => {
    setBusy(false);
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const send: Send = async (action) => {
    if (sync.current) return;
    sync.current = true;
    setBusy(true);
    fail("");
    try {
      const res = await post(api + "/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...action, version: v.version }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok && res.status !== 409 && res.status !== 422) throw Error();
      const next: Snapshot = await res.json();
      if (!res.ok)
        fail(
          res.status === 409
            ? "We loaded your latest progress. An earlier step was already saved, or this case changed in another tab."
            : "That action is unavailable. Check your choices.",
        );
      set(next);
      if (
        next.index !== v.index ||
        next.phase === "pause" ||
        next.phase === "result" ||
        action.type === "RESTART"
      ) {
        setRuling(blankRuling);
        setObjection(blankObjection);
      }
      if (next.phase !== v.phase || !res.ok) {
        show(null);
        choose("");
        requestAnimationFrame(() => {
          panel.current?.focus({ preventScroll: true });
          panel.current?.scrollIntoView({ block: "start" });
        });
      }
    } catch {
      fail("Could not save this step. Check your connection and try again.");
    } finally {
      sync.current = false;
      setBusy(false);
    }
  };
  const controls = {
    view: v,
    busy,
    send,
    open: (id?: string) => show(id ?? ""),
  };
  const recall = v.phase === "recall";
  const reading = v.phase === "read";
  const previous =
    v.phase === "hearing"
      ? "read"
      : v.phase === "rule" || recall
        ? "hearing"
        : null;
  function back(to: BackStep) {
    if (recall && !v.assisted) setConfirmBack(to);
    else send({ type: "BACK", payload: { to } });
  }
  const key = v.phase + v.index;
  return (
    <main className="wrap" lang={lang}>
      <Banner view={v} />
      <div className="layout">
        <article
          ref={panel}
          tabIndex={-1}
          className={"paper trial " + (reading ? "reader" : "")}
        >
          {error && <div role="alert">{error}</div>}
          {!reading && (
            <div className="kicker">
              Hearing {v.index + 1} of {v.total}
              {previous && (
                <button
                  className="step-back"
                  disabled={busy}
                  onClick={() => back(previous)}
                >
                  <ArrowLeft /> Back to{" "}
                  {previous === "read" ? "reading" : "arguments"}
                </button>
              )}
            </div>
          )}
          {reading && <Reader {...controls} key={key} />}
          {v.phase === "hearing" && (
            <Hearing {...controls} draft={objection} update={setObjection} />
          )}
          {v.phase === "rule" && (
            <Ruling {...controls} draft={ruling} update={setRuling} />
          )}
          {v.phase === "pause" && (
            <>
              <h2>Provisional ruling saved</h2>
              <p className="judgment">{v.rulings[0].choice}</p>
              <p>{v.rulings[0].reason}</p>
              <blockquote>{v.analysis}</blockquote>
              <h3>The other account</h3>
              <p>
                The next selected scene jumps from Chapter 5 to Chapter 12,
                skipping six chapters. You can pause here and come back on this
                browser.
              </p>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => send({ type: "NEXT_READING", payload: {} })}
                >
                  Read next scene <ArrowRight />
                </button>
                <a className="secondary" href="/books/frankenstein">
                  Pause here
                </a>
              </div>
              <Continue />
            </>
          )}
          {v.recall && (
            <>
              <h2>From memory</h2>
              <Choices question={v.recall} value={answer} select={choose} />
              {v.assisted ? (
                <>
                  <p>Assisted recall</p>
                  <Evidence view={v} send={send} busy={busy} />
                </>
              ) : (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => send({ type: "ASSIST", payload: {} })}
                >
                  Reopen Chapter 5 for help (assisted)
                </button>
              )}
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy || !answer}
                  onClick={() => send({ type: "RECALL", payload: { answer } })}
                >
                  Check answer <ArrowRight />
                </button>
              </div>
            </>
          )}
          {v.phase === "result" && (
            <>
              <Results {...controls} />
              {frankenstein && <Continue />}
            </>
          )}
        </article>
        <aside>
          <Timeline view={v} busy={busy} back={back} />
          {!recall && <Pins {...controls} />}
        </aside>
      </div>
      {!recall && (
        <button className="phone-evidence" onClick={() => show("")}>
          <Pin />
          Evidence ({v.pins.length})<ChevronRight />
        </button>
      )}
      <footer>
        <span>
          <ScrollText />
          {frankenstein ? "Mary Shelley · Project Gutenberg #84" : v.credit}
        </span>
        <button onClick={() => show("privacy")}>Saved progress</button>
      </footer>
      {confirmBack && (
        <Modal title="Reopen the hearing?" onClose={() => setConfirmBack(null)}>
          <p>
            Going back before answering makes this an assisted recall. A correct
            answer will earn one point instead of two.
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => setConfirmBack(null)}>
              Stay on recall
            </button>
            <button
              className="primary"
              onClick={() => {
                setConfirmBack(null);
                send({ type: "BACK", payload: { to: confirmBack } });
              }}
            >
              Go back with help
            </button>
          </div>
        </Modal>
      )}
      {drawer !== null && (
        <Modal
          sheet
          title={
            drawer === "privacy"
              ? "Saved progress"
              : drawer
                ? "Source passage"
                : "Evidence"
          }
          onClose={() => show(null)}
        >
          {drawer === "privacy" ? (
            <>
              <p>
                Progress is saved separately for each case. Anonymous access
                expires after 90 days of inactivity. Clearing this browser’s
                cookie loses access.
                {uploaded &&
                  " Deleting this progress also removes the case from Your books."}
              </p>
              <button
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  if (!confirm("Permanently delete progress for this case?"))
                    return;
                  try {
                    const res = await fetch(api, { method: "DELETE" });
                    if (res.ok) {
                      if (uploaded) location.assign("/books/frankenstein");
                      else location.reload();
                      return;
                    }
                  } catch {}
                  show(null);
                  fail("Unable to delete progress. Try again.");
                }}
              >
                <Trash2 />
                Delete this case’s progress
              </button>
            </>
          ) : (
            <div lang={lang}>
              <Evidence {...controls} focus={drawer} />
            </div>
          )}
        </Modal>
      )}
    </main>
  );
}
