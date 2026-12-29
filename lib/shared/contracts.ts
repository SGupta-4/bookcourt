import { z } from "zod";

/** The Frankenstein cases, which one or two people can play. */
export const caseIds = ["abandonment", "bedside"] as const;
export type CaseId = (typeof caseIds)[number];
/** Plays alone, because AI match turns are written for the Frankenstein scenes. */
export const hindiCase = {
  bookId: "namak-ka-daroga",
  caseId: "vanshidhar",
} as const;
export const isPublished = (bookId: string, caseId: string) =>
  bookId === hindiCase.bookId
    ? caseId === hindiCase.caseId
    : bookId === "frankenstein" && caseIds.some((id) => id === caseId);
export type Phase = "read" | "hearing" | "rule" | "pause" | "recall" | "result";
export type Passage = {
  id: string;
  /** The heading readers see, such as "Chapter 5". */
  chapter: string;
  narrator: string;
  text: string;
};
export type Line = {
  id: string;
  /** A side, or the name of the witness. */
  speaker: string;
  text: string;
  source: string;
  audio?: boolean;
};
export const reasons = ["inferred_intent", "fear", "observation"] as const;
export type Reason = (typeof reasons)[number];
export type Ruling = { choice: string; reason: string; pins: string[] };
export type Question = { prompt: string; choices: string[] };
export type Snapshot = {
  version: number;
  bookId: string;
  /** A CaseId, the Hindi case's ID, or an uploadId for a reader's own book. */
  caseId: string;
  /** Sarvam is configured, for suggestions and voice. */
  live: boolean;
  title: string;
  author: string;
  credit: string;
  phase: Phase;
  index: number;
  total: number;
  question: string;
  readings: Passage[];
  pins: string[];
  rulings: Ruling[];
  verdicts: string[];
  context?: string;
  account?: string;
  lines?: Line[];
  questions?: string[];
  witness?: Line;
  response?: {
    success: boolean;
    message: string;
    source: string;
    audioId?: string;
  };
  challenge?: {
    id: string;
    claim: string;
    witness: string;
    source: string;
    words: { id: string; text: string }[];
    labels: Record<Reason, string>;
  };
  recall?: Question;
  assisted?: boolean;
  recallAnswered?: boolean;
  feedback?: string;
  reasoning?: Question[];
  counter?: string;
  analysis?: string;
  score?: { label: string; earned: number; max: number }[];
};
/** Uploaded cases use random IDs in this format, which is also safe in a local file name. */
export const uploadId = /^[0-9a-f]{16}$/;
/** In characters. Longer chapters often make the model run out of time or tokens. */
export const chapterLength = { min: 600, max: 12000 };
export const uploadSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  author: z.string().trim().max(120),
  chapter: z.string().trim().min(1).max(80),
  text: z.string().min(chapterLength.min).max(chapterLength.max),
});
export type UploadRequest = z.infer<typeof uploadSchema>;

const id = z.string().min(1).max(60);
const empty = z.strictObject({});
const base = { version: z.number().int().min(0).max(2147483646) };
export const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    type: z.enum([
      "MARK_READ",
      "PASS",
      "NEXT_READING",
      "ASSIST",
      "RESTART",
      "PROCEED",
    ]),
    payload: empty,
  }),
  z.strictObject({
    ...base,
    type: z.literal("BACK"),
    payload: z.strictObject({ to: z.enum(["read", "hearing"]) }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("PIN"),
    payload: z.strictObject({ id }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("WITNESS"),
    payload: z.strictObject({ question: z.number().int().min(0).max(1) }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("OBJECT"),
    payload: z.strictObject({ span: id, reason: z.enum(reasons) }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("RECALL"),
    payload: z.strictObject({ answer: id }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("RULE"),
    payload: z.strictObject({
      choice: id,
      reason: z.string().trim().min(3).max(400),
      answers: z.array(id).max(2),
    }),
  }),
]);
export type Action = z.infer<typeof actionSchema>;

export const sides = ["Prosecution", "Defense"] as const;
export type Side = (typeof sides)[number];
export const roles = [...sides, "Judge"] as const;
export type Role = (typeof roles)[number];
/** The side arguing for the first verdict of each case. The other argues for the second. */
export const claimant: Record<CaseId, Side> = {
  abandonment: "Prosecution",
  bedside: "Defense",
};
export const argumentSchema = z.strictObject({
  text: z.string().trim().min(3).max(600),
  source: z.enum(["E5A", "E5B"]),
});
export type Argument = z.infer<typeof argumentSchema>;
export type Vote = { choice: string; reason: string };
export type By = { by: string };
export const matchSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("ARGUE"),
    side: z.enum(sides),
    opposing: argumentSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("JUDGE"),
    arguments: z.tuple([argumentSchema, argumentSchema]),
  }),
]);
export type MatchRequest = z.infer<typeof matchSchema>;
/** One or three judges choose between two verdicts, so a majority always exists. */
export const majority = (votes: Vote[]) =>
  votes.find(
    (v) => votes.filter((o) => o.choice === v.choice).length * 2 > votes.length,
  )!.choice;

export const playerName = (seat: number) => "Player " + (seat + 1);
/** Two players cannot argue the same side. */
export const clash = (picks: (Role | null)[]) =>
  !!picks[0] && picks[0] === picks[1] && picks[0] !== "Judge";
/** Drops the author, which the model never sees. */
export const plain = ({ text, source }: Argument): Argument => ({
  text,
  source,
});
/** `waiting` lists the players who can act now. If it is empty and the match is not done, AI moves. */
export function matchTurn(
  picks: (Role | null)[],
  args: Argument[],
  votes: By[],
) {
  const judges = picks.flatMap((r, i) =>
    r === "Judge" ? [playerName(i)] : [],
  );
  const side = sides[args.length] as Side | undefined;
  return {
    side,
    judges,
    // One human judge decides alone. Otherwise an AI judge votes last.
    done: votes.length === (judges.length === 1 ? 1 : judges.length + 1),
    waiting: side
      ? picks.flatMap((r, i) => (r === side ? [playerName(i)] : []))
      : judges.filter((j) => !votes.some((v) => v.by === j)),
  };
}

/** Leaves out characters that are easy to confuse, such as 0 and O. */
export const codeLetters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${codeLetters}]{6}$`));
/** One player's view of a match on separate devices. Votes stay blank until the match is done. */
export type RoomView = {
  code: string;
  caseId: CaseId;
  version: number;
  seat: number;
  joined: number;
  picks: (Role | null)[];
  started: boolean;
  args: (Argument & By)[];
  votes: (Vote & By)[];
};
export const roomActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.enum(["JOIN", "START", "ADVANCE"]) }),
  z.strictObject({ type: z.literal("PICK"), role: z.enum(roles) }),
  z.strictObject({ type: z.literal("ARGUE"), argument: argumentSchema }),
  z.strictObject({
    type: z.literal("VOTE"),
    choice: z.string().max(60),
    reason: z.string().trim().min(3).max(400),
  }),
]);
export type RoomAction = z.infer<typeof roomActionSchema>;
