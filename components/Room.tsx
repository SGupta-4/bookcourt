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
// Longer than one AI turn, so this only repeats a turn that was lost.
const STALLED_MS = 30000;

/** One player's side of a match on separate devices. The server holds the match. */
export default function Room({ code, ...match }: MatchCase & { code: string }) {
  const [v, set] = useState<RoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [copied, setCopied] = useState("");
  const joining = useRef(false);
  const api = "/api/rooms/" + code;

  // Polls and actions can finish out of order, so never go back to an older version.
  const accept = (next: RoomView) =>
    set((old) => (old && old.version > next.version ? old : next));
  async function act(action: RoomAction) {
    setBusy(true);
    fail("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      if (res.ok) accept(await res.json());
      else if (res.status === 422)
        fail(
          action.type === "JOIN"
            ? "This match already has two players."
            : "That action is unavailable. Check the latest turn.",
        );
      else throw Error();
    } catch {
      fail("Could not reach the match. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    // Two first requests without a cookie would count as two players.
    if (joining.current) return;
    joining.current = true;
    act({ type: "JOIN" });
  }, []);

  const turn = v && matchTurn(v.picks, v.args, v.votes);
  const polling = !!turn && !turn.done;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(api);
        if (res.ok) accept(await res.json());
      } catch {}
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [polling, api]);

  const aiTurn = !!v?.started && !turn!.done && !turn!.waiting.length;
  useEffect(() => {
    if (!aiTurn || busy) return;
    const timer = setTimeout(() => act({ type: "ADVANCE" }), STALLED_MS);
    return () => clearTimeout(timer);
  }, [aiTurn, busy, v?.version]);

  if (!v || !turn)
    return (
      <MatchShell match={match} label={"Code " + code} error={error} step="">
        <h2>Join match</h2>
        {error && !busy ? (
          <div className="actions">
            <button className="primary" onClick={() => act({ type: "JOIN" })}>
              Try again <ArrowRight />
            </button>
            <a className="secondary" href="/books/frankenstein">
              Browse cases
            </a>
          </div>
        ) : (
          <p role="status">Joining…</p>
        )}
      </MatchShell>
    );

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
