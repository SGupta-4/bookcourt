import "server-only";
import {
  clash,
  matchTurn,
  plain,
  playerName,
  type CaseId,
  type RoomAction,
  type RoomView,
} from "@/lib/shared/contracts";
import { argue, judge, matchCase } from "./match";

/** `players` holds hashed reader keys in seat order. Neither extra field leaves the server. */
export type Room = Omit<RoomView, "seat" | "joined"> & {
  players: string[];
  /** While this time is ahead, one request is already playing the AI's turn. */
  aiUntil?: number;
};

export const newRoom = (code: string, caseId: CaseId, key: string): Room => ({
  code,
  caseId,
  version: 0,
  players: [key],
  picks: [null, null],
  started: false,
  args: [],
  votes: [],
});

const turn = (room: Room) => matchTurn(room.picks, room.args, room.votes);

/** What this player may see, or null if they are not in the match. */
export function viewRoom(room: Room, key: string): RoomView | null {
  const { players, aiUntil, ...view } = room;
  const seat = players.indexOf(key);
  if (seat < 0) return null;
  return {
    ...view,
    seat,
    joined: players.length,
    votes: turn(room).done
      ? room.votes
      : room.votes.map(({ by }) => ({ by, choice: "", reason: "" })),
  };
}

/** Applies a player's action. Returns the same room if nothing changes and null if it is not allowed. */
export function act(room: Room, key: string, action: RoomAction): Room | null {
  const seat = room.players.indexOf(key);
  const next = { ...room, version: room.version + 1 };
  if (action.type === "JOIN") {
    if (seat >= 0) return room;
    if (room.players.length > 1) return null;
    return { ...next, players: [...room.players, key] };
  }
  if (seat < 0) return null;
  const by = playerName(seat);
  const { side, waiting } = turn(room);
  const myTurn = room.started && waiting.includes(by);
  switch (action.type) {
    case "PICK":
      if (room.started) return null;
      return {
        ...next,
        picks: room.picks.map((r, i) => (i === seat ? action.role : r)),
      };
    case "START":
      if (room.started) return room;
      if (room.picks.includes(null) || clash(room.picks)) return null;
      return { ...next, started: true };
    case "ADVANCE":
      return room.started ? room : null;
    case "ARGUE":
      if (!myTurn || !side) return null;
      return { ...next, args: [...room.args, { ...action.argument, by }] };
    case "VOTE": {
      const { choice, reason } = action;
      if (!myTurn || side || !matchCase(room.caseId).verdicts.includes(choice))
        return null;
      return { ...next, votes: [...room.votes, { choice, reason, by }] };
    }
  }
}

export function aiToMove(room: Room) {
  const { waiting, done } = turn(room);
  return room.started && !done && !waiting.length;
}
/** Plays one AI turn. Returns null if the AI judge failed, so the match can ask again. */
export async function playAi(room: Room): Promise<Room | null> {
  const { side } = turn(room);
  const [first, second] = room.args.map(plain);
  const next = { ...room, version: room.version + 1 };
  if (side)
    return {
      ...next,
      args: [...room.args, await argue(room.caseId, side, first)],
    };
  const vote = await judge(room.caseId, [first, second]);
  return vote && { ...next, votes: [...room.votes, vote] };
}
