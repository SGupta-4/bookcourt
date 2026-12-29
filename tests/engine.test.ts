import { test, expect, vi, afterEach } from "vitest";
import { initial, project, transition, type State } from "@/lib/server/engine";
import {
  actionSchema,
  hindiCase,
  majority,
  matchSchema,
  type Argument,
} from "@/lib/shared/contracts";
import { resolve } from "@/lib/server/scope";
import { chat, interpret, transcribe } from "@/lib/server/sarvam";
import { check, writeCase, type Upload } from "@/lib/server/upload";
import { split } from "@/lib/shared/text";
import { argue, judge } from "@/lib/server/match";

// Faked model calls must not use up the real daily limit.
vi.mock("@/lib/server/session", () => ({
  allowDailyModelRequest: async () => true,
  dailyLimitReached: async () => false,
}));

function move(s: State, type: string, payload: object = {}) {
  const result = transition(
    s,
    actionSchema.parse({ version: s.version, type, payload }),
  );
  if (!result) throw Error("Unexpected rejection of " + type);
  return result;
}
const rule = {
  choice: "Responsible",
  reason: "He left his creation alone.",
  answers: [],
};
const start = initial("abandonment");
const hearing = move(move(start, "PIN", { id: "E5B" }), "MARK_READ");
const span = project(hearing).challenge!.words.find(
  (w) => w.text === "seemingly",
)!.id;
const sustained = move(hearing, "OBJECT", { span, reason: "inferred_intent" });
const pause = move(move(sustained, "PROCEED"), "RULE", rule);
const recall = move(
  move(move(move(pause, "NEXT_READING"), "PIN", { id: "E12A" }), "MARK_READ"),
  "PROCEED",
);
test("no future passage, reply or witness in earlier responses", () => {
  for (const s of [start, hearing, pause])
    expect(JSON.stringify(project(s))).not.toMatch(
      /cottagers|firewood|E12|wood for the family/i,
    );
  expect(project(start).lines).toBeUndefined();
  expect(project(hearing).witness).toBeUndefined();
  expect(project(hearing).response).toBeUndefined();
  expect(project(move(hearing, "WITNESS", { question: 0 })).witness?.text).toBe(
    "one hand was stretched out, seemingly to detain me",
  );
  expect(project(sustained).response?.success).toBe(true);
  expect(project(pause).phase).toBe("pause");
  expect(project(recall).readings).toEqual([]);
  expect(project(recall).rulings).toEqual([]);
});
test("unknown words, out of scope IDs, invalid actions, stale and duplicate attempts fail", () => {
  for (const [state, type, payload] of [
    [hearing, "OBJECT", { span: "invented", reason: "fear" }],
    [start, "PIN", { id: "E12A" }],
    [hearing, "NEXT_READING", {}],
    [sustained, "OBJECT", { span, reason: "fear" }],
    [move(hearing, "PASS"), "RULE", { ...rule, choice: "Supported" }],
    [
      move(recall, "RECALL", { answer: "A blow" }),
      "RECALL",
      { answer: "A blow" },
    ],
  ] as const)
    expect(
      transition(
        state,
        actionSchema.parse({ type, payload, version: state.version }),
      ),
    ).toBeNull();
  expect(
    transition(hearing, { type: "RESTART", version: 0, payload: {} }),
  ).toBeNull();
  expect(
    actionSchema.safeParse({
      type: "PIN",
      version: 1,
      payload: { id: "E5B", text: "fake" },
    }).success,
  ).toBe(false);
});
test("the same evidence earns the same points for opposite verdicts", () => {
  const finish = (s: State, choice: string, answer = "An outstretched hand") =>
    project(
      move(move(s, "RECALL", { answer }), "RULE", {
        ...rule,
        choice,
        answers: ["No", "The creature describes helping others"],
      }),
    ).score!;
  const rows = finish(recall, "Responsible");
  expect(rows).toEqual(finish(recall, "Not responsible"));
  expect(rows.reduce((n, r) => n + r.earned, 0)).toBe(10);
  expect(finish(move(recall, "ASSIST"), "Responsible")[3].earned).toBe(1);
  expect(finish(recall, "Responsible", "A blow")[3].earned).toBe(0);
  expect(finish(recall, "Responsible", "A blow")).toEqual(
    finish(recall, "Not responsible", "A blow"),
  );
});
test("a ruling needs a passage, and only one that a lawyer cited earns the point", () => {
  const end = (caseId: string, pin: string) => {
    const s = move(move(initial(caseId), "PIN", { id: pin }), "MARK_READ");
    return move(s, "PASS");
  };
  const cited = (s: State, choice: string) =>
    project(move(s, "RULE", { ...rule, choice })).score![0].earned;
  // The prosecution cites E5A in the first case. Nobody cites it in the second.
  const ruled = move(end("abandonment", "E5A"), "RULE", rule);
  const later = move(
    move(move(ruled, "NEXT_READING"), "PIN", { id: "E12A" }),
    "MARK_READ",
  );
  const last = move(move(later, "PROCEED"), "RECALL", { answer: "A blow" });
  const wrong = project(last).reasoning!.map((q) => q.choices[0]);
  const { score } = project(move(last, "RULE", { ...rule, answers: wrong }));
  expect(score!.map((row) => row.earned)).toEqual([1, 0, 0, 0, 2, 0]);
  expect(cited(end("bedside", "E5A"), "Uncertain")).toBe(0);
  expect(cited(end("bedside", "E5B"), "Uncertain")).toBe(1);
  const unpinned = move(move(initial("bedside"), "MARK_READ"), "PASS");
  expect(
    transition(unpinned, {
      type: "RULE",
      version: unpinned.version,
      payload: { ...rule, choice: "Uncertain" },
    }),
  ).toBeNull();
});
test("a hint reduces inference credit and a pass reveals only after ruling", () => {
  const s = move(move(initial("bedside"), "MARK_READ"), "PIN", { id: "E5B" });
  const hint = move(s, "OBJECT", { span, reason: "fear" });
  expect(project(hint).response?.success).toBe(false);
  const end = move(
    move(hint, "OBJECT", { span, reason: "inferred_intent" }),
    "PROCEED",
  );
  expect(
    project(move(end, "RULE", { ...rule, choice: "Uncertain" })).score![2]
      .earned,
  ).toBe(1);
  expect(project(move(s, "PASS")).analysis).toBeUndefined();
});
test("going back changes only the step, and only within the active hearing", () => {
  const ruling = move(sustained, "PROCEED");
  const reread = move(recall, "BACK", { to: "read" });
  const answered = move(recall, "RECALL", { answer: "A blow" });
  for (const [state, to] of [
    [hearing, "read"],
    [ruling, "read"],
    [ruling, "hearing"],
    [answered, "read"],
    [answered, "hearing"],
  ] as const)
    expect(move(state, "BACK", { to })).toEqual({
      ...state,
      phase: to,
      version: state.version + 1,
    });
  const result = move(answered, "RULE", {
    ...rule,
    answers: ["No", "The creature describes helping others"],
  });
  for (const [state, to] of [
    [start, "read"],
    [start, "hearing"],
    [hearing, "hearing"],
    [pause, "read"],
    [pause, "hearing"],
    [reread, "read"],
    [reread, "hearing"],
    [result, "read"],
    [result, "hearing"],
  ] as const)
    expect(
      transition(state, {
        type: "BACK",
        version: state.version,
        payload: { to },
      }),
    ).toBeNull();
  for (const to of ["rule", "recall", "pause", "result"])
    expect(
      actionSchema.safeParse({ type: "BACK", version: 1, payload: { to } })
        .success,
    ).toBe(false);
});
test("going back cannot raise the recall or inference score", () => {
  const reload = (s: State): State => JSON.parse(JSON.stringify(s));
  const finish = (s: State) =>
    project(
      move(s, "RULE", {
        ...rule,
        answers: ["No", "The creature describes helping others"],
      }),
    ).score!;
  const forward = (s: State, to: "read" | "hearing") => {
    const back = reload(move(s, "BACK", { to }));
    return move(to === "read" ? move(back, "MARK_READ") : back, "PROCEED");
  };
  for (const to of ["read", "hearing"] as const) {
    const again = forward(recall, to);
    expect(project(again)).toMatchObject({ phase: "recall", assisted: true });
    expect(project(again).recallAnswered).toBeUndefined();
    expect(
      finish(move(again, "RECALL", { answer: "An outstretched hand" }))[3]
        .earned,
    ).toBe(1);
    for (const [answer, earned] of [
      ["A blow", 0],
      ["An outstretched hand", 2],
    ] as const) {
      const answered = move(recall, "RECALL", { answer });
      expect(project(move(answered, "BACK", { to })).recallAnswered).toBe(true);
      const ruling = forward(answered, to);
      expect(ruling.phase).toBe("rule");
      expect(finish(ruling)[3].earned).toBe(earned);
    }
  }
  const hint = move(hearing, "OBJECT", { span, reason: "fear" });
  const retry = move(
    reload(move(move(hint, "PASS"), "BACK", { to: "hearing" })),
    "OBJECT",
    { span, reason: "inferred_intent" },
  );
  expect(retry.inference).toBe(1);
});
test("scope validation keeps gaps, includes letters, and rejects invalid checkpoints", () => {
  const book = {
    sections: ["l1", "a", "b", "c"].map((id) => ({ id })),
    exhibits: { x: { sectionId: "a" }, y: { sectionId: "c" } },
  };
  const last = { id: "h2", after: "c", exhibits: ["y"] };
  const early = { id: "h1", after: "a", exhibits: ["x"] };
  const full = { scope: "full" as const, hearings: [last] };
  expect(resolve(book, full).map((s) => s.id)).toEqual(["l1", "a", "b", "c"]);
  expect(
    resolve(book, { ...full, hearings: [early, last] }).map(
      (s) => s.hearing?.id,
    ),
  ).toEqual([undefined, "h1", undefined, "h2"]);
  const selected = {
    scope: "selected" as const,
    chapters: ["a", "c"],
    hearings: [early, last],
  };
  expect(resolve(book, selected).map((s) => s.id)).toEqual(["a", "c"]);
  expect(
    resolve(book, {
      ...selected,
      chapters: ["a", "b", "c"],
      hearings: [last],
    }).map((s) => s.hearing?.id),
  ).toEqual([undefined, undefined, "h2"]);
  for (const bad of [
    { chapters: ["c", "a"] },
    { chapters: ["a", "a"] },
    { hearings: [last, early] },
    { hearings: [early] },
    { hearings: [{ ...early, exhibits: ["y"] }, last] },
  ])
    expect(() => resolve(book, { ...selected, ...bad })).toThrow();
  expect(() => resolve(book, { ...full, chapters: ["a"] })).toThrow();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const { challenge, readings } = project(hearing);
const gesture = [
  challenge!,
  readings.find((p) => p.id === challenge!.source)!.text,
] as const;
test("only approved Sarvam classifications reach the reader", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  for (const [content, expected] of [
    ['{"reason":"inferred_intent","evidenceId":"E5B"}', "inferred_intent"],
    ['{"reason":"fear","evidenceId":"E12A"}', null],
    ['{"reason":"fear","evidenceId":"E5B","text":"invented"}', null],
    ["oops", null],
  ]) {
    const mock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ choices: [{ message: { content } }] }),
      );
    vi.stubGlobal("fetch", mock);
    expect(await interpret("Attack ka proof?", ...gesture)).toBe(expected);
    expect(mock.mock.calls[0][1].body).not.toMatch(/cottagers|firewood/);
  }
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 429 })),
  );
  expect(await interpret("hi", ...gesture)).toBeNull();
});
test("a recording is sent without codec details and bad replies give no text", async () => {
  const speech = new Blob(["sound"], { type: "audio/webm;codecs=opus" });
  vi.stubEnv("SARVAM_API_KEY", "");
  expect(await transcribe(speech)).toBeNull();
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  for (const [response, expected] of [
    [Response.json({ transcript: " Proof kahan hai? " }), "Proof kahan hai?"],
    [Response.json({ transcript: "" }), ""],
    [Response.json({}), null],
    [new Response(null, { status: 402 }), null],
  ] as const) {
    const mock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", mock);
    expect(await transcribe(speech)).toBe(expected);
    const file = mock.mock.calls[0][1].body.get("file");
    expect(file).toMatchObject({ type: "audio/webm", size: 5 });
  }
});
test("two votes out of three decide a match, whoever casts them", () => {
  const vote = (choice: string) => ({ choice, reason: "Because." });
  expect(majority([vote("A")])).toBe("A");
  expect(majority(["A", "B", "B"].map(vote))).toBe("B");
  expect(majority(["B", "A", "B"].map(vote))).toBe("B");
  expect(majority(["A", "A", "B"].map(vote))).toBe("A");
});
const strong: Argument = {
  text: "One hand was stretched out, seemingly to detain him.",
  source: "E5B",
};
const weak: Argument = { text: "Trust me on this.", source: "E5B" };
test("without a model, scripted lawyers argue and either side can win", async () => {
  vi.stubEnv("SARVAM_API_KEY", "");
  expect(await argue("bedside", "Prosecution")).toMatchObject({
    text: expect.stringContaining("Where is the proof"),
    by: "AI lawyer · scripted",
  });
  // The prosecution argues the first verdict in one case and the second in the other.
  for (const [id, args, choice] of [
    ["abandonment", [strong, weak], "Responsible"],
    ["abandonment", [weak, strong], "Not responsible"],
    ["abandonment", [weak, weak], "Not responsible"],
    ["bedside", [strong, weak], "Unsupported"],
    ["bedside", [weak, strong], "Supported"],
  ] as const)
    expect(await judge(id, [...args])).toMatchObject({
      choice,
      by: "AI judge · word matching",
    });
});
test("AI turns see only the opening scene and invalid replies fall back", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  const answer = (content: string) => {
    const mock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ choices: [{ message: { content } }] }),
      );
    vi.stubGlobal("fetch", mock);
    return mock;
  };
  const mock = answer(`\n${strong.text} [E5B]`);
  expect(await argue("abandonment", "Defense", weak)).toEqual({
    ...strong,
    by: "AI lawyer",
  });
  const sent = JSON.parse(mock.mock.calls[0][1].body);
  expect(JSON.parse(sent.messages[1].content)).toMatchObject({
    position: "Not responsible",
    opposing: weak,
  });
  expect(mock.mock.calls[0][1].body).not.toMatch(/cottagers|firewood|E12/);
  for (const bad of [
    "[E5B]",
    "E5B [E5B]",
    strong.text,
    strong.text + " [E12A]",
    strong.text.repeat(20) + " [E5B]",
  ]) {
    answer(bad);
    expect((await argue("abandonment", "Defense")).by).toMatch(/scripted/);
  }

  const reason = "Victor had a duty to the life he made.";
  answer(reason + " [Responsible]");
  expect(await judge("abandonment", [weak, strong])).toEqual({
    choice: "Responsible",
    reason,
    by: "AI judge",
  });
  // A failed judge is asked again instead of deciding by word matching.
  answer(reason + " [Insufficient evidence]");
  expect(await judge("abandonment", [weak, strong])).toBeNull();
});
test("a reply without text counts as a failure and is not logged", async () => {
  vi.stubEnv("SARVAM_API_KEY", "fixture");
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const answer = (body: unknown) =>
    vi.stubGlobal("fetch", async () => Response.json(body));
  const content = (content: unknown) => ({
    choices: [{ message: { content } }],
  });
  const structured = content([{ type: "text", text: "secret" }]);
  for (const body of [
    null,
    {},
    { choices: [] },
    { choices: [{}] },
    content(null),
    content(0),
    content(" "),
    content({ text: "secret" }),
    structured,
  ]) {
    answer(body);
    expect(await chat("", {}, 1000, {}), JSON.stringify(body)).toBeNull();
  }
  expect((await argue("abandonment", "Defense")).by).toMatch(/scripted/);
  expect(await judge("abandonment", [weak, strong])).toBeNull();
  expect(await interpret("Proof?", ...gesture)).toBeNull();
  const book = { title: "T", author: "", chapter: "1" };
  const text = "Perhaps she ran. ".repeat(70);
  expect(await writeCase({ ...book, text })).toBeNull();
  expect(JSON.stringify(errors.mock.calls)).not.toContain("secret");
  answer(content(" Yes. "));
  expect(await chat("", {}, 1000, {})).toBe("Yes.");
  errors.mockRestore();
});
test("match turns reject later evidence and missing arguments", () => {
  for (const body of [
    { type: "JUDGE", arguments: [strong] },
    { type: "JUDGE", arguments: [strong, { ...weak, source: "E12A" }] },
    { type: "ARGUE", side: "Judge" },
  ])
    expect(matchSchema.safeParse(body).success).toBe(false);
});

const pages = [
  "Anna waited by the gate for an hour. Nobody came along the road. It rained all night.",
  "Then a lamp moved. “Perhaps he has come to rob us,” Anna said. She ran.",
];
const written = {
  sentence: '"Perhaps he has come to rob us," Anna said.',
  other: 1,
  support: "Nobody came along the road.",
  word: "perhaps",
  witness: "Anna",
  question: "Had the man come to rob them?",
  claim: "He came at night to rob the house.",
  doubt: "Nobody saw him take anything.",
  context: "Anna waits by the gate at night.",
  analysis: "Anna saw a lamp. The robbery was her guess.",
  ifYes: "A lamp is not proof of a robbery.",
  ifNo: "Anna was there, and she was afraid.",
};
test("a generated case is accepted only if it quotes the chapter", () => {
  const reply = (change: object) =>
    check("Here it is: " + JSON.stringify({ ...written, ...change }), pages);
  // The stored quotation keeps the book's own punctuation.
  expect(reply({})).toMatchObject({
    sentence: "“Perhaps he has come to rob us,” Anna said.",
    source: "B",
    passages: [
      "Nobody came along the road.",
      "“Perhaps he has come to rob us,” Anna said.",
    ],
  });
  expect(reply({})).not.toHaveProperty("support");
  const unsure = "Perhaps he seemed lost, she thought.";
  const twice = { ...written, sentence: unsure };
  expect(check(JSON.stringify(twice), [pages[0], unsure])).toBeNull();
  for (const bad of [
    { sentence: "Perhaps he has come to kill us." },
    { word: "maybe" },
    { word: "..." },
    { other: 2 },
    { other: 3 },
    { other: 0 },
    { support: "Somebody came along the road." },
    { support: "Then a lamp moved." },
    { support: undefined },
    { claim: "" },
  ])
    expect(reply(bad)).toBeNull();
  expect(check("Sorry, I cannot help.", pages)).toBeNull();

  const chapter = "One short sentence here. ".repeat(200) + "\n\nThe end.";
  const passages = split(chapter);
  expect(passages.join(" ")).toBe(chapter.replace(/\s+/g, " "));
  expect(Math.max(...passages.map((p) => p.length))).toBeLessThan(700);
});
test("a saved case keeps two short quotations and not the chapter", () => {
  const sentence = "Perhaps he left.";
  const keep = (support: string, filler: string) =>
    check(JSON.stringify({ ...written, sentence, support, other: 2 }), [
      sentence + filler,
      support,
    ]);
  const filler = " Rain fell.".repeat(50);
  const saved = keep("x".repeat(200), filler);
  expect(saved).toMatchObject({
    passages: [sentence, "x".repeat(200)],
    source: "A",
  });
  expect(JSON.stringify(saved)).not.toContain("Rain");
  expect(keep("x".repeat(201), filler)).toBeNull();
  // 16 + 80 characters are half of 192, which includes the space between passages.
  expect(keep("x".repeat(80), "y".repeat(95))).not.toBeNull();
  expect(keep("x".repeat(80), "y".repeat(94))).toBeNull();
});
test("a short chapter still gives two passages", () => {
  const chapter = "He slept on. ".repeat(47).trim();
  const passages = split(chapter);
  expect(passages).toHaveLength(2);
  expect(passages.join(" ")).toBe(chapter);
  expect(Math.abs(passages[0].length - passages[1].length)).toBeLessThan(20);
  expect(split("a ".repeat(400))).toHaveLength(1);
  expect(split("\u200b".repeat(700))).toEqual([]);
});
test("a faithful quotation is accepted however the book spells it", () => {
  const quote = (book: string, copy: string, word = "perhaps") => {
    const passages = split(`${pages[0]}${" Rain fell.".repeat(30)}\n\n${book}`);
    expect(passages).toHaveLength(2);
    return check(
      JSON.stringify({ ...written, sentence: copy, word }),
      passages,
    );
  };
  for (const [book, copy] of [
    [
      "Per\u00adhaps he had come to\u200b rob us.",
      "Perhaps he had come to rob us.",
    ],
    ["Perhaps Zoe\u0301 had gone.", "Perhaps Zo\u00e9 had gone."],
    ["Perhaps he waited\u2026 or left.", "Perhaps he waited... or left."],
    ["Perhaps the of\ufb01cer had left.", "Perhaps the officer had left."],
    ["Perhaps the of\0ficer had left.", "Perhaps the officer had left."],
    [
      "He came\u2014perhaps\u2014to rob us.",
      "He came\u2014perhaps\u2014to rob us.",
    ],
  ])
    expect(quote(book, copy), book).toMatchObject({ source: "B" });
  // Hindi needs its joiners, so they stay.
  expect(split("\u0915\u094d\u200d\u0937")).toEqual([
    "\u0915\u094d\u200d\u0937",
  ]);
});
test("a word between dashes can be picked", () => {
  const upload: Upload = {
    ...check(
      JSON.stringify({
        ...written,
        sentence: "He came\u2014perhaps\u2014to rob us.",
      }),
      [pages[0], "He came\u2014perhaps\u2014to rob us."],
    )!,
    title: "The Gate",
    author: "",
    chapter: "Chapter 2",
  };
  const heard = move({ ...initial("0123456789abcdef"), upload }, "MARK_READ");
  expect(project(heard).challenge!.words.map((w) => w.text)).toEqual([
    "He",
    "came\u2014",
    "perhaps\u2014",
    "to",
    "rob",
    "us.",
  ]);
  const objected = move(heard, "OBJECT", {
    span: "B-2",
    reason: "inferred_intent",
  });
  expect(project(objected).response!.success).toBe(true);
});
test("an accepted answer scores however the model spelled it", () => {
  for (const [shown, answer] of [
    ["Perhaps", "\uff30erhaps"],
    ["Peut-\u00eatre", "Peut-e\u0302tre"],
    ["Definitely", "De\ufb01nitely"],
    ["Possibly", "\u201cPOSSIBLY,\u201d"],
  ]) {
    const sentence = shown + " he left.";
    const upload: Upload = {
      ...check(JSON.stringify({ ...written, sentence, word: answer }), [
        pages[0],
        sentence,
      ])!,
      title: "The Gate",
      author: "",
      chapter: "Chapter 2",
    };
    const heard = move({ ...initial("0123456789abcdef"), upload }, "MARK_READ");
    const object = (span: string) =>
      move(heard, "OBJECT", { span, reason: "inferred_intent" });
    expect(object("B-0"), answer).toMatchObject({ marker: true, inference: 2 });
    expect(object("B-1"), answer).toMatchObject({
      marker: false,
      inference: 0,
    });
  }
});
test("the Hindi case plays to a full score with either verdict", () => {
  const read = initial(hindiCase.caseId);
  const heard = move(move(read, "PIN", { id: "N4" }), "MARK_READ");
  const { challenge, verdicts, readings, questions } = project(heard);
  for (const question of questions!.keys()) {
    const { witness } = project(move(heard, "WITNESS", { question }));
    const source = readings.find((p) => p.id === witness!.source)!;
    expect(source.text).toContain(witness!.text);
  }
  const doubt = challenge!.words.find((w) => w.text === "कदाचित")!.id;
  const won = move(heard, "OBJECT", { span: doubt, reason: "inferred_intent" });
  const counters = verdicts.slice(0, 2).map((choice) => {
    const done = project(
      move(move(won, "PROCEED"), "RULE", {
        choice,
        reason: "यह केवल अनुमान है।",
        answers: [],
      }),
    );
    expect(done.phase).toBe("result");
    expect(done.score!.every((row) => row.earned === row.max)).toBe(true);
    return done.counter;
  });
  expect(counters[0]).not.toBe(counters[1]);
});
test("an uploaded case plays to a full score and survives a replay", () => {
  const upload: Upload = {
    ...check(JSON.stringify(written), pages)!,
    title: "The Gate",
    author: "",
    chapter: "Chapter 2",
  };
  const opening: State = { ...initial("0123456789abcdef"), upload };
  // Nothing before the hearing may reveal the arguments or the answer.
  expect(JSON.stringify(project(opening))).not.toMatch(
    /came at night|"perhaps"|her guess/,
  );
  const heard = move(move(opening, "PIN", { id: "B" }), "MARK_READ");
  expect(
    transition(heard, {
      type: "WITNESS",
      version: heard.version,
      payload: { question: 1 },
    }),
  ).toBeNull();
  expect(
    project(move(heard, "WITNESS", { question: 0 })).witness,
  ).toMatchObject({ speaker: "Anna", source: "B" });
  const doubt = project(heard).challenge!.words.find((w) =>
    w.text.includes("Perhaps"),
  )!;
  const objected = move(heard, "OBJECT", {
    span: doubt.id,
    reason: "inferred_intent",
  });
  expect(project(objected).response).toEqual({
    success: true,
    message: written.analysis,
    source: "B",
  });
  const end = move(move(objected, "PROCEED"), "RULE", {
    ...rule,
    choice: "Uncertain",
  });
  const result = project(end);
  expect(result).toMatchObject({
    phase: "result",
    title: "The Gate",
    counter: written.ifNo,
  });
  expect(result.score!.every((row) => row.earned === row.max)).toBe(true);
  expect(move(end, "RESTART")).toEqual({
    ...opening,
    version: end.version + 1,
  });
});
