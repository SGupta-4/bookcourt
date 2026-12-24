import "server-only";
import edition from "@/content/books/frankenstein/pg84/edition.json";
import type {
  Action,
  CaseId,
  Phase,
  Ruling,
  Snapshot,
  Line,
  Passage,
} from "@/lib/shared/contracts";
import { resolve } from "./scope";
import { withAvailability } from "./audio";

const first = { id: "h1", after: "c05", exhibits: ["E5A", "E5B"] };
const second = {
  id: "h2",
  after: "c12",
  exhibits: [...first.exhibits, "E12A", "E12B"],
};
const cases = {
  abandonment: {
    question:
      "Was Victor Frankenstein responsible for abandoning his creation?",
    verdicts: ["Responsible", "Not responsible", "Insufficient evidence"],
    list: resolve(edition, {
      scope: "selected",
      chapters: ["c05", "c12"],
      excerpts: { c05: first.exhibits, c12: ["E12A", "E12B"] },
      hearings: [first, second],
    }),
  },
  bedside: {
    question: "Did Victor witness an attack at his bedside?",
    verdicts: ["Supported", "Unsupported", "Uncertain"],
    list: resolve(edition, {
      scope: "single",
      chapters: ["c05"],
      excerpts: { c05: first.exhibits },
      hearings: [first],
    }),
  },
};
const passages: Record<string, Passage> = Object.fromEntries(
  Object.values(edition.exhibits).map(({ id, text, narrator, sectionId }) => [
    id,
    { id, text, narrator, chapter: Number(sectionId.slice(1)) },
  ]),
);
const bedside = passages.E5B.text;
const words = bedside
  .slice(bedside.indexOf("He might have spoken"))
  .split(" ")
  .map((text, i) => ({ text, id: "E5B-" + i }));
const quotes = [
  bedside.slice(
    bedside.indexOf("one hand"),
    bedside.indexOf(", but I escaped"),
  ),
  bedside.slice(bedside.indexOf("but I escaped")),
];
export const argumentsByCase: Record<CaseId, Line[]> = {
  abandonment: [
    {
      id: "duty",
      speaker: "Prosecution",
      source: "E5A",
      text: "Victor gave this being life. The moment it needed his care, he ran from the room.",
    },
    {
      id: "attack",
      speaker: "Defense",
      source: "E5B",
      text: "The creature tried to attack him. Victor fled to protect himself.",
    },
  ],
  bedside: [
    {
      id: "doubt",
      speaker: "Prosecution",
      source: "E5B",
      text: "Victor describes a gesture. Where is the proof of an attack?",
    },
    {
      id: "attack",
      speaker: "Defense",
      source: "E5B",
      text: "The creature tried to attack him. Victor fled to protect himself.",
    },
  ],
};
export const testimony: Line[] = quotes.map((text, i) => ({
  text,
  id: "witness-" + i,
  source: "E5B",
  speaker: "Victor",
}));
export const later: Line[] = [
  {
    id: "care",
    speaker: "Prosecution",
    source: "E12B",
    text: "Gathering wood for others suggests a capacity for care. What might guidance from Victor have made possible?",
  },
  {
    id: "knowledge",
    speaker: "Defense",
    source: "E12A",
    text: "Victor could not have known this story when he fled. Later kindness does not settle earlier intent.",
  },
];
const recall = {
  prompt: "What did Victor actually see at his bedside?",
  choices: ["An outstretched hand", "A blow", "A spoken threat"],
};
const reasoning = [
  {
    prompt: "Could Victor have used the firewood story at the bedside?",
    choices: ["Yes", "No"],
  },
  {
    prompt: "What does the later account support?",
    choices: [
      "The earlier gesture was certainly harmless",
      "The creature describes helping others",
    ],
  },
];
const analysis = "Victor saw a hand. What it meant was his interpretation.";
export type State = {
  caseId: CaseId;
  version: number;
  phase: Phase;
  index: number;
  pins: string[];
  rulings: Ruling[];
  attempts: number;
  marker: boolean;
  inference: number;
  response?: Snapshot["response"];
  witness?: number;
  assisted: boolean;
  answer?: string;
  answers: string[];
};
export function initial(caseId: CaseId): State {
  return {
    caseId,
    version: 0,
    phase: "read",
    index: 0,
    pins: [],
    rulings: [],
    attempts: 0,
    marker: false,
    inference: 0,
    assisted: false,
    answers: [],
  };
}
function score(s: State) {
  const point = (label: string, earned: number, max = 1) => ({
    label,
    earned,
    max,
  });
  const rows = [
    point("Cited the gesture", Number(s.rulings[0].pins.includes("E5B"))),
    point("Found “seemingly”", Number(s.marker)),
    point("Challenged the inference", s.inference, 2),
  ];
  if (s.caseId === "abandonment") {
    rows.push(
      point(
        "Recalled the gesture" + (s.assisted ? " with help" : ""),
        s.answer === recall.choices[0] ? (s.assisted ? 1 : 2) : 0,
        2,
      ),
      point("Cited both scenes", s.rulings[1].pins.length, 2),
      point(
        "Separated the two accounts",
        reasoning.filter((q, i) => q.choices[1] === s.answers[i]).length,
        2,
      ),
    );
  }
  return rows;
}
export function project(s: State): Snapshot {
  const { caseId, phase, index, version } = s;
  const { list, question, verdicts } = cases[caseId];
  const current = list[index];
  const hide = phase === "recall" && !s.assisted;
  const ids =
    phase === "read"
      ? current.ids
      : phase === "recall"
        ? hide
          ? []
          : first.exhibits
        : current.hearing!.exhibits;
  const view: Snapshot = {
    caseId,
    phase,
    index,
    version,
    question,
    verdicts,
    total: list.length,
    pins:
      phase === "read"
        ? s.pins.filter((id) => ids.includes(id))
        : hide
          ? []
          : s.pins,
    readings: ids.map((id) => passages[id]),
    rulings: phase === "recall" || phase === "read" ? [] : s.rulings,
  };
  if (s.answer !== undefined) view.recallAnswered = true;
  if (phase === "read")
    view.context =
      index === 0
        ? "Victor has just brought his creation to life. He describes what happened that night."
        : "The creature has seen two young cottagers go hungry to feed an old man. What does its response suggest about its capacity for care?";
  if (phase === "hearing") {
    view.lines = (index === 0 ? argumentsByCase[caseId] : later).map((l) =>
      withAvailability(caseId, l),
    );
    if (!index) {
      view.questions = ["What did you see?", "What did you do next?"];
      if (s.witness !== undefined)
        view.witness = withAvailability(caseId, testimony[s.witness]);
      if (!s.inference)
        view.challenge = {
          id: "attack",
          words,
          live: !!process.env.SARVAM_API_KEY,
          labels: {
            inferred_intent: "Intent is inferred",
            fear: "Victor was afraid",
            observation: "What did he see?",
          },
        };
      view.response = s.response;
    }
  }
  if (phase === "recall") {
    view.recall = recall;
    view.assisted = s.assisted;
  }
  if (phase === "rule" && index === 1) {
    view.reasoning = reasoning;
    view.feedback =
      (s.answer === recall.choices[0] ? "Correct. " : "") +
      "Victor saw an outstretched hand. His account does not establish intent.";
  }
  if (phase === "pause" || phase === "result") view.analysis = analysis;
  if (phase === "result") {
    view.score = score(s);
    const favors = s.rulings.at(-1)!.choice === verdicts[0];
    view.counter =
      caseId === "bedside"
        ? favors
          ? "An outstretched hand alone cannot prove a threat."
          : "An outstretched hand cannot rule out a threat, either."
        : favors
          ? "Victor was frightened and could not have known about the creature’s later kindness."
          : "Fear explains why Victor fled. Did it end his duty to care for a life he created?";
  }
  return view;
}

export function transition(s: State, a: Action): State | null {
  if (s.version !== a.version) return null;
  const { phase, index, caseId } = s;
  const next = { ...s, version: s.version + 1 };
  const config = cases[caseId];
  switch (a.type) {
    case "RESTART":
      return { ...initial(caseId), version: next.version };
    case "MARK_READ":
      if (phase !== "read") return null;
      next.phase = config.list[index].hearing ? "hearing" : "pause";
      break;
    case "BACK": {
      const { to } = a.payload;
      if (
        !["rule", "recall"].includes(phase) &&
        !(phase === "hearing" && to === "read")
      )
        return null;
      // Leaving recall reopens the evidence, so the later answer is not unaided.
      if (phase === "recall") next.assisted = true;
      next.phase = to;
      break;
    }
    case "PIN": {
      const { id } = a.payload;
      if (
        !["read", "hearing", "rule"].includes(phase) ||
        !project(s).readings.some((p) => p.id === id)
      )
        return null;
      next.pins = s.pins.filter(
        (key) => passages[key].chapter !== passages[id].chapter,
      );
      if (!s.pins.includes(id)) next.pins.push(id);
      break;
    }
    case "WITNESS":
      if (phase !== "hearing" || index !== 0) return null;
      next.witness = a.payload.question;
      break;
    case "OBJECT": {
      const { span, reason } = a.payload;
      const hit = words.find((w) => w.id === span);
      if (phase !== "hearing" || index !== 0 || s.inference || !hit)
        return null;
      const marker = hit.text === "seemingly";
      const success = marker && reason === "inferred_intent";
      next.marker = s.marker || marker;
      next.attempts++;
      if (success) next.inference = s.attempts ? 1 : 2;
      if (reason === "observation") next.witness = 0;
      next.response = {
        success,
        source: "E5B",
        message: success
          ? analysis
          : reason === "fear"
            ? "Fear tells us how Victor felt. Which word tells us how certain he was?"
            : reason === "observation"
              ? "Listen to Victor’s own words. Which part is his interpretation?"
              : "Which word tells us how certain Victor was?",
      };
      break;
    }
    case "PASS":
      if (phase !== "hearing" || index !== 0 || s.inference) return null;
      next.phase = "rule";
      break;
    case "PROCEED":
      if (phase !== "hearing" || (!index && !s.inference)) return null;
      next.phase = index === 1 && s.answer === undefined ? "recall" : "rule";
      break;
    case "NEXT_READING":
      if (phase !== "pause" || !config.list[index + 1]) return null;
      next.index++;
      next.phase = "read";
      break;
    case "ASSIST":
      if (phase !== "recall" || s.assisted) return null;
      next.assisted = true;
      break;
    case "RECALL":
      if (phase !== "recall" || !recall.choices.includes(a.payload.answer))
        return null;
      next.answer = a.payload.answer;
      next.phase = "rule";
      break;
    case "RULE": {
      const { choice, reason, answers } = a.payload;
      if (
        phase !== "rule" ||
        !config.verdicts.includes(choice) ||
        !config.list
          .slice(0, index + 1)
          .every((scene) => scene.ids.some((id) => s.pins.includes(id))) ||
        (index === 0
          ? answers.length !== 0
          : answers.length !== reasoning.length ||
            reasoning.some((q, i) => !q.choices.includes(answers[i])))
      )
        return null;
      next.answers = answers;
      next.rulings = [...s.rulings, { choice, reason, pins: s.pins }];
      next.phase = index + 1 === config.list.length ? "result" : "pause";
      break;
    }
  }
  return next;
}
