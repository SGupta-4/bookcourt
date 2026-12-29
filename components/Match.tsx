"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Undo2 } from "lucide-react";
import {
  clash,
  matchTurn,
  plain,
  playerName,
  type Argument,
  type By,
  type MatchRequest,
  type Role,
  type Vote,
} from "@/lib/shared/contracts";
import { send } from "@/lib/client/send";
import { JoinForm } from "./Frame";
import { invite } from "./NewMatch";
import {
  MatchBoard,
  MatchShell,
  RoleNotes,
  RolePicker,
  type MatchCase,
} from "./MatchBoard";

/** Two players sharing one device. The match lives in this page only. */
export default function Match({
  rooms,
  ...match
}: MatchCase & { rooms: boolean }) {
  const [picks, setPicks] = useState<(Role | null)[]>([null, null]);
  const [started, start] = useState(false);
  const [args, setArgs] = useState<(Argument & By)[]>([]);
  const [votes, setVotes] = useState<(Vote & By)[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  useEffect(() => setBusy(false), []);

  async function post<T>(url: string, body: object): Promise<T> {
    const res = await send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error();
    return res.json();
  }
  const ask = <T,>(body: MatchRequest) =>
    post<T>(`/api/trials/frankenstein/${match.caseId}/match`, body);
  /** Plays AI turns until a player has to act or the case is decided. */
  async function advance(nextArgs = args, nextVotes = votes) {
    setArgs(nextArgs);
    setVotes(nextVotes);
    fail("");
    setBusy(true);
    try {
      for (;;) {
        const { side, waiting, done } = matchTurn(picks, nextArgs, nextVotes);
        if (done || waiting.length) break;
        const [first, second] = nextArgs.map(plain);
        if (side) {
          const argument = await ask<Argument & By>({
            type: "ARGUE",
            side,
            opposing: first,
          });
          nextArgs = [...nextArgs, argument];
          setArgs(nextArgs);
        } else {
          const vote = await ask<Vote & By>({
            type: "JUDGE",
            arguments: [first, second],
          });
          nextVotes = [...nextVotes, vote];
          setVotes(nextVotes);
        }
      }
    } catch {
      fail("The AI could not take its turn. Wait a moment and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function createCode() {
    setBusy(true);
    fail("");
    try {
      await invite(match.caseId);
    } catch {
      fail("Could not create a join code. Try again.");
      setBusy(false);
    }
  }

  const turn = `${args.length}-${votes.length}`;
  return (
    <MatchShell
      match={match}
      label="One device"
      error={error}
      step={started ? turn : "setup"}
    >
      {started ? (
        <MatchBoard
          key={turn}
          match={match}
          picks={picks}
          args={args}
          votes={votes}
          busy={busy}
          argue={(a, by) => advance([...args, { ...a, by }])}
          vote={(v, by) => advance(args, [...votes, { ...v, by }])}
          stalled={
            <button className="primary" onClick={() => advance()}>
              Try again <ArrowRight />
            </button>
          }
          again={
            <button
              className="secondary"
              onClick={() => {
                start(false);
                setArgs([]);
                setVotes([]);
              }}
            >
              <Undo2 />
              Play again
            </button>
          }
        />
      ) : (
        <>
          <h2>Choose your roles</h2>
          <fieldset disabled={busy}>
            {picks.map((role, i) => (
              <RolePicker
                key={i}
                prompt={playerName(i)}
                role={role}
                pick={(next) =>
                  setPicks(picks.map((r, j) => (j === i ? next : r)))
                }
              />
            ))}
          </fieldset>
          <RoleNotes match={match} picks={picks}>
            {" "}
            and is not saved, so refreshing starts over.
          </RoleNotes>
          <button
            className="primary"
            disabled={busy || picks.includes(null) || clash(picks)}
            onClick={() => {
              start(true);
              advance();
            }}
          >
            Start match <ArrowRight />
          </button>
          {rooms && (
            <>
              <h3>Play on separate devices</h3>
              <p>
                Create a code and send it to the other player. You each pick
                your own role.
              </p>
              <button
                className="secondary"
                disabled={busy}
                onClick={createCode}
              >
                Create join code
              </button>
              <JoinForm />
            </>
          )}
        </>
      )}
    </MatchShell>
  );
}
