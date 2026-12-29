import "server-only";
import edition from "@/content/books/frankenstein/pg84/edition.json";
import daroga from "@/content/books/namak-ka-daroga/edition.json";
import {
  hindiCase,
  type Action,
  type CaseId,
  type Phase,
  type Reason,
  type Ruling,
  type Snapshot,
  type Line,
  type Passage,
} from "@/lib/shared/contracts";
import { plain } from "@/lib/shared/text";
import type { Upload } from "./upload";
import { resolve } from "./scope";
import { withAvailability } from "./audio";

const first = { id: "h1", after: "c05", exhibits: ["E5A", "E5B"] };
const second = {
  id: "h2",
  after: "c12",
  exhibits: [...first.exhibits, "E12A", "E12B"],
};
const passages: Record<string, Passage> = Object.fromEntries(
  Object.values(edition.exhibits).map(({ id, text, narrator, sectionId }) => [
    id,
    { id, text, narrator, chapter: "Chapter " + Number(sectionId.slice(1)) },
  ]),
);
const bedside = passages.E5B.text;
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
type Case = Pick<
  Snapshot,
  "bookId" | "title" | "author" | "credit" | "question" | "verdicts" | "account"
> & {
  list: ReturnType<typeof resolve>;
  passages: Record<string, Passage>;
  context: string;
  lines: Line[];
  questions: string[];
  testimony: Line[];
  /** The line readers challenge, and the one word in `sentence` that casts doubt on it. */
  challenge: Pick<
    NonNullable<Snapshot["challenge"]>,
    "id" | "claim" | "witness" | "source" | "labels"
  >;
  sentence: string;
  marker: string;
  hints: Record<Reason, string>;
  analysis: string;
  /** Labels the point for citing a passage that either lawyer relied on. */
  cited: string;
  /** Replies to a ruling for the first verdict, and to any other ruling. */
  counters: [string, string];
};
const frankenstein = {
  bookId: "frankenstein",
  title: "Frankenstein",
  author: "Mary Shelley",
  credit: "Mary Shelley, Frankenstein · Project Gutenberg eBook 84",
  account: "Victor’s account",
  passages,
  context:
    "Victor has just brought his creation to life. He describes what happened that night.",
  questions: ["What did you see?", "What did you do next?"],
  testimony,
  challenge: {
    id: "attack",
    claim: "The creature tried to attack him.",
    witness: "Victor",
    source: "E5B",
    labels: {
      inferred_intent: "Intent is inferred",
      fear: "Victor was afraid",
      observation: "What did he see?",
    },
  },
  sentence: bedside.slice(bedside.indexOf("He might have spoken")),
  marker: "seemingly",
  hints: {
    inferred_intent: "Which word tells us how certain Victor was?",
    fear: "Fear tells us how Victor felt. Which word tells us how certain he was?",
    observation:
      "Listen to Victor’s own words. Which part is his interpretation?",
  },
  analysis: "Victor saw a hand. What it meant was his interpretation.",
  cited: "Cited the gesture",
};
const darogaIds = Object.keys(daroga.exhibits);
const [, , darogaSaw, darogaGuess] = daroga.exhibits.N4.split(/(?<=।) /);
const darogaClaim =
  "यह अकड़ हार और तानों की देन है। मुकदमा जीत जाते तो वंशीधर इस तरह न चलते।";
export const hindi: Case = {
  bookId: hindiCase.bookId,
  title: daroga.title,
  author: daroga.author,
  credit: "प्रेमचंद, नमक का दारोगा · सप्तसरोज (1917), विकिस्रोत",
  account: "कथावाचक का बयान",
  question: "क्या वंशीधर में अकड़ मुकदमा हारने से ही आई?",
  verdicts: ["साबित", "साबित नहीं", "अनिश्चित"],
  list: [
    {
      id: "daroga",
      ids: darogaIds,
      hearing: { id: "h1", after: "daroga", exhibits: darogaIds },
    },
  ],
  passages: Object.fromEntries(
    Object.entries(daroga.exhibits).map(([id, text]) => [
      id,
      { id, text, narrator: "कथावाचक", chapter: "भाग 3 और 4" },
    ]),
  ),
  context:
    "वंशीधर नमक विभाग के नए दारोगा हैं। पहले अंश में वे रईस पंडित अलोपीदीन को नमक की चोरी में पकड़ते हैं। दूसरे अंश में अदालत पंडित जी को छोड़ चुकी है और वंशीधर को ही उद्दंड ठहरा चुकी है।",
  lines: [
    {
      id: "doubt",
      speaker: "Prosecution",
      source: "N3",
      text: "घाट पर वंशीधर हारे नहीं थे, फिर भी कड़ककर बोले थे। जीतकर वे कैसे चलते, यह किसने देखा?",
    },
    { id: "claim", speaker: "Defense", source: "N4", text: darogaClaim },
  ],
  questions: ["अदालत के बाहर क्या हुआ?", "जीत जाते तो वंशीधर कैसे चलते?"],
  testimony: [darogaSaw, darogaGuess].map((text, i) => ({
    id: "witness-" + i,
    speaker: "कथावाचक",
    source: "N4",
    text,
  })),
  challenge: {
    id: "claim",
    claim: darogaClaim,
    witness: "कथावाचक",
    source: "N4",
    labels: {
      inferred_intent: "यह केवल अनुमान है",
      fear: "वंशीधर आहत थे",
      observation: "गवाह ने क्या देखा?",
    },
  },
  sentence: darogaGuess,
  marker: "कदाचित",
  hints: {
    inferred_intent: "कौन-सा शब्द बताता है कि गवाह को पूरा यकीन नहीं है?",
    fear: "इससे वंशीधर के मन का हाल पता चलता है। कौन-सा शब्द बताता है कि गवाह को पूरा यकीन नहीं है?",
    observation: "गवाह के शब्द ध्यान से पढ़िए। कौन-सी बात उसने देखी नहीं, केवल सोची है?",
  },
  analysis:
    "गवाह ने वंशीधर को अकड़कर चलते देखा। जीतकर वे कैसे चलते, यह केवल उसका अनुमान है।",
  cited: "Cited a passage from the arguments",
  counters: [
    "घाट पर वंशीधर हारे नहीं थे, फिर भी कड़ककर बोले थे। क्या यह अकड़ पहले से नहीं थी?",
    "गवाह कहता है कि हर ताना उनकी गर्वाग्नि को भड़का रहा था। क्या इसमें हार का कोई हाथ नहीं?",
  ],
};
const cases: Record<CaseId | typeof hindiCase.caseId, Case> = {
  [hindiCase.caseId]: hindi,
  abandonment: {
    ...frankenstein,
    question:
      "Was Victor Frankenstein responsible for abandoning his creation?",
    verdicts: ["Responsible", "Not responsible", "Insufficient evidence"],
    list: resolve(edition, {
      scope: "selected",
      chapters: ["c05", "c12"],
      excerpts: { c05: first.exhibits, c12: ["E12A", "E12B"] },
      hearings: [first, second],
    }),
    lines: argumentsByCase.abandonment,
    cited: "Cited a passage from the arguments",
    counters: [
      "Victor was frightened and could not have known about the creature’s later kindness.",
      "Fear explains why Victor fled. Did it end his duty to care for a life he created?",
    ],
  },
  bedside: {
    ...frankenstein,
    question: "Did Victor witness an attack at his bedside?",
    verdicts: ["Supported", "Unsupported", "Uncertain"],
    list: resolve(edition, {
      scope: "single",
      chapters: ["c05"],
      excerpts: { c05: first.exhibits },
      hearings: [first],
    }),
    lines: argumentsByCase.bedside,
    counters: [
      "An outstretched hand alone cannot prove a threat.",
      "An outstretched hand cannot rule out a threat, either.",
    ],
  },
};
/** An uploaded chapter plays as one hearing, like the bedside case. */
function uploadedCase(u: Upload): Case {
  const ids = ["A", "B"];
  const passage = (id: string, i: number): Passage => ({
    id,
    chapter: u.chapter,
    narrator: u.title,
    text: u.passages[i],
  });
  return {
    bookId: "uploads",
    title: u.title,
    author: u.author,
    credit: [u.author, u.title].filter(Boolean).join(", ") + " · Your copy",
    question: u.question,
    verdicts: ["Supported", "Unsupported", "Uncertain"],
    list: [
      {
        id: "upload",
        ids,
        hearing: { id: "h1", after: "upload", exhibits: ids },
      },
    ],
    passages: Object.fromEntries(ids.map((id, i) => [id, passage(id, i)])),
    context: u.context,
    lines: [
      { id: "doubt", speaker: "Prosecution", source: u.source, text: u.doubt },
      { id: "claim", speaker: "Defense", source: u.source, text: u.claim },
    ],
    questions: ["What did you say in this scene?"],
    testimony: [
      {
        id: "witness-0",
        speaker: u.witness,
        source: u.source,
        text: u.sentence.replace(/^["“”]|["“”]$/g, ""),
      },
    ],
    challenge: {
      id: "claim",
      claim: u.claim,
      witness: u.witness,
      source: u.source,
      labels: {
        inferred_intent: "This is inferred",
        fear: "The witness was emotional",
        observation: "What did the witness see?",
      },
    },
    sentence: u.sentence,
    marker: u.word,
    hints: {
      inferred_intent: "Which word tells us how certain the witness was?",
      fear: "Emotion tells us how the witness felt. Which word tells us how certain they were?",
      observation:
        "Listen to the witness’s own words. Which part is interpretation?",
    },
    analysis: u.analysis,
    cited: "Cited the disputed passage",
    counters: [u.ifYes, u.ifNo],
  };
}
const caseOf = (s: State) =>
  s.upload ? uploadedCase(s.upload) : cases[s.caseId as keyof typeof cases];
/** Words joined by a dash are separate, so "came—perhaps—to" gives three. */
export const tokens = (sentence: string) =>
  sentence.split(/ |(?<=[—–]|--)(?! )/);
const wordsIn = ({ sentence, challenge }: Case) =>
  tokens(sentence).map((text, i) => ({
    text,
    id: challenge.source + "-" + i,
  }));
/** Drops case and punctuation, so "Perhaps," matches "perhaps". */
export const bare = (word: string) =>
  plain(word)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");

export type State = {
  caseId: string;
  /** The generated case, when the reader added this book themselves. */
  upload?: Upload;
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
export function initial(caseId: string): State {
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
  const { cited, marker, lines } = caseOf(s);
  const { pins } = s.rulings[0];
  const rows = [
    point(cited, Number(lines.some((l) => pins.includes(l.source)))),
    point(`Found “${marker}”`, Number(s.marker)),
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
  const config = caseOf(s);
  const { list, question, verdicts, passages, analysis } = config;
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
    bookId: config.bookId,
    caseId,
    live: !!process.env.SARVAM_API_KEY,
    title: config.title,
    author: config.author,
    credit: config.credit,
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
  if (phase === "read") {
    view.account = index ? "The creature’s account" : config.account;
    view.context =
      index === 0
        ? config.context
        : "The creature has seen two young cottagers go hungry to feed an old man. What does its response suggest about its capacity for care?";
  }
  if (phase === "hearing") {
    view.lines = (index === 0 ? config.lines : later).map((l) =>
      withAvailability(caseId, l),
    );
    if (!index) {
      view.questions = config.questions;
      if (s.witness !== undefined)
        view.witness = withAvailability(caseId, config.testimony[s.witness]);
      if (!s.inference)
        view.challenge = {
          ...config.challenge,
          words: wordsIn(config),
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
    view.counter = config.counters[favors ? 0 : 1];
  }
  return view;
}

export function transition(s: State, a: Action): State | null {
  if (s.version !== a.version) return null;
  const { phase, index, caseId } = s;
  const next = { ...s, version: s.version + 1 };
  const config = caseOf(s);
  const { passages, challenge, marker, hints, analysis } = config;
  switch (a.type) {
    case "RESTART":
      return {
        ...initial(caseId),
        upload: s.upload,
        version: next.version,
      };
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
      if (
        phase !== "hearing" ||
        index !== 0 ||
        !config.testimony[a.payload.question]
      )
        return null;
      next.witness = a.payload.question;
      break;
    case "OBJECT": {
      const { span, reason } = a.payload;
      const hit = wordsIn(config).find((w) => w.id === span);
      if (phase !== "hearing" || index !== 0 || s.inference || !hit)
        return null;
      const found = bare(hit.text) === bare(marker);
      const success = found && reason === "inferred_intent";
      next.marker = s.marker || found;
      next.attempts++;
      if (success) next.inference = s.attempts ? 1 : 2;
      if (reason === "observation") next.witness = 0;
      next.response = {
        success,
        source: challenge.source,
        message: success ? analysis : hints[reason],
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
