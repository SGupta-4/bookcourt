import { afterEach, expect, test, vi } from "vitest";
import {
  act,
  aiToMove,
  newRoom,
  playAi,
  viewRoom,
  type Room,
} from "@/lib/server/room";
import { codeSchema, type Role, type RoomAction } from "@/lib/shared/contracts";

afterEach(() => vi.unstubAllEnvs());
const must = (room: Room, key: string, action: RoomAction) => {
  const next = act(room, key, action);
  if (!next) throw Error("Unexpected rejection of " + action.type);
  return next;
};
const lobby = must(newRoom("ABC234", "bedside", "a"), "b", { type: "JOIN" });
const play = (first: Role, second: Role) =>
  must(
    must(must(lobby, "a", { type: "PICK", role: first }), "b", {
      type: "PICK",
      role: second,
    }),
    "a",
    { type: "START" },
  );
const argument = { text: "He saw one hand.", source: "E5B" as const };
const argue: RoomAction = { type: "ARGUE", argument };
const vote = (choice: string): RoomAction => ({
  type: "VOTE",
  choice,
  reason: "A private reason.",
});
async function settle(room: Room) {
  vi.stubEnv("SARVAM_API_KEY", "");
  while (aiToMove(room)) room = (await playAi(room))!;
  return room;
}

test("a match takes two players and rejoining keeps the same seat", () => {
  expect(act(lobby, "c", { type: "JOIN" })).toBeNull();
  expect(act(lobby, "a", { type: "JOIN" })).toBe(lobby);
  expect(viewRoom(lobby, "b")).toMatchObject({ seat: 1, joined: 2 });
  expect(viewRoom(lobby, "c")).toBeNull();
  expect(JSON.stringify(viewRoom(lobby, "a"))).not.toContain("players");
  for (const type of ["START", "ADVANCE"] as const)
    expect(act(lobby, "a", { type })).toBeNull();
  const clash = must(must(lobby, "a", { type: "PICK", role: "Defense" }), "b", {
    type: "PICK",
    role: "Defense",
  });
  expect(act(clash, "a", { type: "START" })).toBeNull();
});
test("only the player whose turn it is can act", async () => {
  const lawyers = play("Defense", "Prosecution");
  expect(aiToMove(lawyers)).toBe(false);
  expect(act(lawyers, "a", argue)).toBeNull();
  expect(act(lawyers, "c", argue)).toBeNull();
  expect(act(lawyers, "b", vote("Supported"))).toBeNull();
  expect(act(lawyers, "b", { type: "PICK", role: "Judge" })).toBeNull();
  const half = must(lawyers, "b", argue);
  expect(act(half, "b", argue)).toBeNull();
  const end = await settle(must(half, "a", argue));
  expect(end.args.map((a) => a.by)).toEqual(["Player 2", "Player 1"]);
  expect(end.votes).toHaveLength(1);
  expect(aiToMove(end)).toBe(false);
});
test("judges can vote in either order and see no choices until the end", async () => {
  const room = await settle(play("Judge", "Judge"));
  expect(room.args).toHaveLength(2);
  expect(act(room, "a", vote("Uncertain"))).toBeNull();
  const half = must(room, "b", vote("Supported"));
  expect(aiToMove(half)).toBe(false);
  expect(act(half, "b", vote("Unsupported"))).toBeNull();
  expect(viewRoom(half, "a")!.votes).toEqual([
    { by: "Player 2", choice: "", reason: "" },
  ]);
  const voted = must(half, "a", vote("Supported"));
  expect(JSON.stringify(viewRoom(voted, "a"))).not.toContain("private");
  const end = viewRoom(await settle(voted), "a")!;
  expect(end.votes.map((v) => v.choice)).toEqual([
    "Supported",
    "Supported",
    "Unsupported",
  ]);
});
test("a lost AI turn can be resumed without skipping a player", async () => {
  const room = play("Judge", "Defense");
  expect(aiToMove(room)).toBe(true);
  expect(act(room, "b", { type: "ADVANCE" })).toBe(room);
  const next = await settle(room);
  expect(next.args).toHaveLength(1);
  const end = must(must(next, "b", argue), "a", vote("Supported"));
  expect(viewRoom(end, "b")!.votes[0].choice).toBe("Supported");
  expect(aiToMove(end)).toBe(false);
});
test("codes ignore case and reject anything else", () => {
  expect(codeSchema.parse(" abc234 ")).toBe("ABC234");
  for (const code of ["ABC23", "ABC2345", "ABCO10", "../../", undefined])
    expect(codeSchema.safeParse(code).success).toBe(false);
});
