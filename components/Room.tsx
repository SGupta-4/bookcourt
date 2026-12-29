"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Undo2 } from "lucide-react";
import {
  clash,
  matchTurn,
  playerName,
  type RoomAction,
  type RoomView,
} from "@/lib/shared/contracts";
import {
  MatchBoard,
  MatchShell,
  RoleNotes,
  RolePicker,
  roleNames,
  type MatchCase,
} from "./MatchBoard";

const POLL_MS = 2000;
/** Failed polls in a row before the player is told. */
const MISSES = 3;
// Longer than one AI turn, so this only repeats a turn that was lost.
const STALLED_MS = 30000;

/** One player's side of a match on separate devices. The server holds the match. */
export default function Room({
  code,
  seated,
  full,
  join,
  ...match
}: MatchCase & {
  code: string;
  /** This player's view, or null if they have no seat yet. */
  seated: RoomView | null;
  full: boolean;
  /** The reader typed the code, so join without asking again. */
  join: boolean;
}) {
  const [v, set] = useState(seated);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [copied, setCopied] = useState("");
  const [gone, setGone] = useState(false);
  const [taken, setTaken] = useState(full);
  const joining = useRef(false);
  const version = useRef(seated?.version ?? -1);
  const api = "/api/rooms/" + code;

  // Polls and actions can finish out of order, so never go back to an older version.
  function accept(next: RoomView) {
    if (next.version < version.current) return;
    // The match moved on, so an earlier failure no longer matters.
    if (next.version > version.current) fail("");
    version.current = next.version;
    set(next);
  }
  async function act(action: RoomAction) {
    setBusy(true);
    fail("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      if (res.ok) {
        const next: RoomView = await res.json();
        accept(next);
        const { done, waiting } = matchTurn(next.picks, next.args, next.votes);
        // 202 means that the other player's request is already running the AI's turn.
        const current = res.status !== 202 && next.version === version.current;
        if (current && next.started && !done && !waiting.length)
          fail("The AI could not take its turn. Wait a moment and try again.");
      } else if (res.status === 404) setGone(true);
      else if (res.status === 422 && action.type === "JOIN") setTaken(true);
      else if (res.status === 422)
        fail("That action is unavailable. Check the latest turn.");
      else throw Error();
    } catch {
      fail("Could not reach the match. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    // Two first requests without a cookie would count as two players.
    if (joining.current || seated || full || !join) return;
    joining.current = true;
    act({ type: "JOIN" });
  }, []);

  const turn = v && matchTurn(v.picks, v.args, v.votes);
  const polling = !!turn && !turn.done && !gone;
  useEffect(() => {
    if (!polling) return;
    let stopped = false;
    let misses = 0;
    let timer = setTimeout(poll, POLL_MS);
    async function poll() {
      if (!document.hidden)
        try {
          const res = await fetch(api, { signal: AbortSignal.timeout(10000) });
          if (stopped) return;
          if (res.status === 404) return setGone(true);
          if (!res.ok) throw Error();
          accept(await res.json());
          if (misses >= MISSES) fail("");
          misses = 0;
        } catch {
          if (stopped) return;
          if (++misses === MISSES) fail("Connection lost. Reconnecting…");
        }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [polling, api]);

  const aiTurn = !!v?.started && !turn!.done && !turn!.waiting.length;
  useEffect(() => {
    // Once a repeat fails too, leave the next one to the player.
    if (!aiTurn || busy || error) return;
    const timer = setTimeout(() => act({ type: "ADVANCE" }), STALLED_MS);
    return () => clearTimeout(timer);
  }, [aiTurn, busy, error, v?.version]);

  if (gone || !v || !turn) {
    return (
      <MatchShell
        match={match}
        label={"Code " + code}
        error={error}
        step={gone ? "gone" : ""}
      >
        <h2>{gone ? "Match unavailable" : "Join match"}</h2>
        <p role="status">
          {gone
            ? "This match has ended, or this browser lost its seat."
            : taken
              ? "This match already has two players."
              : busy
                ? "Joining…"
                : "Join on the browser you want to play in. Your seat stays with it."}
        </p>
        <div className="actions">
          {!gone && !taken && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => act({ type: "JOIN" })}
            >
              Join match <ArrowRight />
            </button>
          )}
          <a className="secondary" href="/books/frankenstein">
            Browse cases
          </a>
        </div>
      </MatchShell>
    );
  }

  const me = playerName(v.seat);
  const other = 1 - v.seat;
  const myTurn = turn.waiting.includes(me);
  const newMatch = `/books/frankenstein/${v.caseId}/versus`;
  return (
    <MatchShell
      match={match}
      label={"Code " + code}
      error={error}
      step={
        v.started
          ? `${turn.side}-${myTurn}-${turn.waiting.length > 0}-${turn.done}`
          : ""
      }
    >
      {v.started ? (
        <MatchBoard
          match={match}
          picks={v.picks}
          args={v.args}
          votes={v.votes}
          me={me}
          busy={busy}
          argue={(argument) => act({ type: "ARGUE", argument })}
          vote={(vote) => act({ type: "VOTE", ...vote })}
          stalled={
            error && (
              <button
                className="primary"
                onClick={() => act({ type: "ADVANCE" })}
              >
                Try again <ArrowRight />
              </button>
            )
          }
          again={
            <a className="secondary" href={newMatch}>
              <Undo2 />
              New match
            </a>
          }
        />
      ) : (
        <>
          <h2>
            {v.joined < 2 ? "Invite the other player" : "Choose your role"}
          </h2>
          {v.joined < 2 && (
            <>
              <p className="join-code">{code}</p>
              <p>
                They can enter this code under Browse cases, or open your link.
                The code expires after a day.
              </p>
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    setCopied("Link copied.");
                  } catch {
                    setCopied("Copy the link from the address bar instead.");
                  }
                }}
              >
                Copy link
              </button>
              <p className="fine" role="status">
                {copied}
              </p>
            </>
          )}
          <RolePicker
            prompt={`${me} (you)`}
            role={v.picks[v.seat]}
            pick={(role) => act({ type: "PICK", role })}
          />
          <p role="status">
            {playerName(other)}:{" "}
            {v.joined < 2
              ? "not here yet"
              : v.picks[other]
                ? roleNames[v.picks[other]]
                : "choosing a role"}
          </p>
          <RoleNotes match={match} picks={v.picks}>
            . You can refresh or come back on this browser.
          </RoleNotes>
          <button
            className="primary"
            disabled={busy || v.picks.includes(null) || clash(v.picks)}
            onClick={() => act({ type: "START" })}
          >
            Start match <ArrowRight />
          </button>
        </>
      )}
    </MatchShell>
  );
}
