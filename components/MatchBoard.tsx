"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, Pin, Scale } from "lucide-react";
import {
  claimant,
  clash,
  majority,
  matchTurn,
  sides,
  type Argument,
  type By,
  type CaseId,
  type Passage,
  type Role,
  type Side,
  type Vote,
} from "@/lib/shared/contracts";
import Dictate from "./Dictate";
import { Choices } from "./Hearing";

export type MatchCase = {
  caseId: CaseId;
  question: string;
  verdicts: string[];
  readings: Passage[];
  live: boolean;
};
export const roleNames: Record<Role, string> = {
  Prosecution: "Prosecution lawyer",
  Defense: "Defense lawyer",
  Judge: "Judge",
};
const position = ({ caseId, verdicts }: MatchCase, side: Side) =>
  verdicts[side === claimant[caseId] ? 0 : 1];

export function RolePicker({
  prompt,
  role,
  pick,
}: {
  prompt: string;
  role: Role | null;
  pick: (role: Role) => void;
}) {
  const entries = Object.entries(roleNames) as [Role, string][];
  return (
    <Choices
      question={{ prompt, choices: Object.values(roleNames) }}
      value={role ? roleNames[role] : ""}
      select={(name) => pick(entries.find(([, label]) => label === name)![0])}
    />
  );
}
export function RoleNotes({
  match,
  picks,
  children,
}: {
  match: MatchCase;
  picks: (Role | null)[];
  children: ReactNode;
}) {
  const judges = picks.filter((r) => r === "Judge").length;
  return (
    <>
      <p className="fine" role="status">
        {clash(picks)
          ? "Two lawyers must take opposite sides."
          : picks.includes(null)
            ? "Each player picks a role. AI fills the empty seats."
            : judges === 2
              ? "AI lawyers argue both sides. You each vote, an AI judge casts the third vote, and the majority wins."
              : judges === 1
                ? "An AI lawyer argues the other side. The judge gives the verdict."
                : "You argue opposite sides. An AI judge gives the verdict."}
      </p>
      <p className="fine">
        Prosecution argues “{position(match, "Prosecution")}”. Defense argues “
        {position(match, "Defense")}”. This match covers the opening scene
        {children}{" "}
        {match.live
          ? "AI turns send the arguments to Sarvam."
          : "AI lawyers use scripted lines and the AI judge uses simple word matching in this preview."}
      </p>
    </>
  );
}

/** The page around a match. Moves focus to the panel whenever `step` changes. */
export function MatchShell({
  match,
  label,
  error,
  step,
  children,
}: {
  match: MatchCase;
  label: string;
  error: string;
  step: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }, [step]);
  return (
    <main className="wrap library">
      <div className="kicker">Two players · {label}</div>
      <h1>Frankenstein</h1>
      <p className="context">{match.question}</p>
      <article ref={panel} tabIndex={-1} className="paper trial">
        {error && <div role="alert">{error}</div>}
        <div className="kicker">
          Opening scene · {match.readings[0].chapter}
        </div>
        {children}
      </article>
    </main>
  );
}

const blank = { text: "", pick: "" };
/** A started match, from the first argument to the verdict. */
export function MatchBoard({
  match,
  picks,
  args,
  votes,
  me,
  busy,
  argue,
  vote,
  stalled,
  again,
}: {
  match: MatchCase;
  picks: (Role | null)[];
  args: (Argument & By)[];
  votes: (Vote & By)[];
  /** The player on this device. Leave out when both share it. */
  me?: string;
  busy: boolean;
  argue: (argument: Argument, by: string) => void;
  vote: (vote: Vote, by: string) => void;
  /** Shown during an AI turn that is not running. */
  stalled?: ReactNode;
  again: ReactNode;
}) {
  const { question, verdicts, readings } = match;
  const [draft, setDraft] = useState(blank);
  const [speaking, setSpeaking] = useState(false);
  const { side, judges, waiting, done } = matchTurn(picks, args, votes);
  const player = me ? waiting.find((p) => p === me) : waiting[0];

  const heard = args.map((a, i) => (
    <section className="speech" key={i}>
      <div className="speaker">
        <Scale />
        {sides[i]}
        <small>{a.by}</small>
      </div>
      <blockquote>{a.text}</blockquote>
      <p className="fine">
        Argues “{position(match, sides[i])}” · Source {a.source}
      </p>
    </section>
  ));
  const field = (label: string) => (
    <>
      <label htmlFor="match-text">{label}</label>
      <textarea
        id="match-text"
        maxLength={side ? 600 : 400}
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
      />
      {match.live && (
        <Dictate
          text={draft.text}
          maxLength={side ? 600 : 400}
          update={(text) => setDraft({ ...draft, text })}
          onActive={setSpeaking}
        />
      )}
      <button
        className="primary"
        disabled={
          busy || speaking || !draft.pick || draft.text.trim().length < 3
        }
        onClick={() => {
          const text = draft.text.trim();
          if (side)
            argue({ text, source: draft.pick as Argument["source"] }, player!);
          else vote({ choice: draft.pick, reason: text }, player!);
        }}
      >
        {side ? "Submit argument" : "Submit vote"} <ArrowRight />
      </button>
      {(!draft.pick || draft.text.trim().length < 3) && (
        <p className="fine">
          {side
            ? "To submit, cite a passage above and write your argument."
            : "To submit, choose a verdict and explain your vote."}
        </p>
      )}
    </>
  );

  if (done) {
    const verdict = majority(votes);
    const agreed = votes.filter((v) => v.choice === verdict).length;
    return (
      <>
        <h2>Verdict: {verdict}</h2>
        <p>
          {votes.length === 1
            ? "Decided by " + votes[0].by + "."
            : `Majority vote, ${agreed} to ${votes.length - agreed}.`}
        </p>
        <div className="verdicts">
          {votes.map((v) => (
            <section key={v.by}>
              <div className="kicker">{v.by}</div>
              <h3>{v.choice}</h3>
              <p>{v.reason}</p>
            </section>
          ))}
        </div>
        <h3>The arguments</h3>
        {heard}
        <div className="actions">
          <a className="primary" href="/books/frankenstein">
            Browse cases <ArrowRight />
          </a>
          {again}
        </div>
      </>
    );
  }
  if (!waiting.length)
    return (
      <>
        <h2>{side ? `${side}: AI lawyer` : "AI judge"}</h2>
        {heard}
        {(!busy && stalled) || (
          <p role="status">
            {side ? "Preparing an argument…" : "Weighing the arguments…"}
          </p>
        )}
      </>
    );
  if (!player)
    return (
      <>
        <h2>Waiting for {waiting[0]}</h2>
        <p role="status">
          {side
            ? `${waiting[0]} is writing the ${side.toLowerCase()} argument.`
            : `${waiting[0]} is deciding.`}{" "}
          This page updates by itself.
        </p>
        {heard}
      </>
    );
  if (side)
    return (
      <>
        <h2>
          {player}: {side}
        </h2>
        <p>
          {!me && `Hand the device to ${player}. `}
          Argue that the answer is “{position(match, side)}”.
        </p>
        {heard}
        <h3>Cite one passage</h3>
        {readings.map((p) => (
          <button
            key={p.id}
            className="citation"
            aria-pressed={draft.pick === p.id}
            onClick={() => setDraft({ ...draft, pick: p.id })}
          >
            <span>
              {draft.pick === p.id ? <Check /> : <Pin />} {p.chapter} · {p.id}
            </span>
            {p.text}
          </button>
        ))}
        {field("Your argument")}
      </>
    );
  return (
    <>
      <h2>{player}: Judge</h2>
      <p>
        {!me && `Hand the device to ${player}. `}
        {judges.length === 2
          ? "Votes stay hidden until all three are in."
          : "You decide this case."}
      </p>
      {readings.map((p) => (
        <div className="exhibit" key={p.id}>
          <div className="kicker">
            {p.chapter} · {p.id}
          </div>
          <blockquote>{p.text}</blockquote>
        </div>
      ))}
      <h3>The arguments</h3>
      {heard}
      <Choices
        question={{ prompt: question, choices: verdicts }}
        value={draft.pick}
        select={(pick) => setDraft({ ...draft, pick })}
      />
      {field("Explain your vote in one sentence.")}
    </>
  );
}
