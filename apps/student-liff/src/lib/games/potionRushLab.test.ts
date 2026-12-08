import { describe, expect, it } from "vitest";

import * as studentLab from "./potionRushLab";
import * as tutorLab from "../../../../tutor-pwa/src/lib/games/potionRushLab";
import { wordKey } from "./potionRushOrders";

const implementations = [
  ["student", studentLab],
  ["tutor", tutorLab],
] as const;

const SENTENCES = [
  { id: "a", term: "We read together.", translation: "เราอ่านด้วยกัน", thaiTranslation: "เราอ่านด้วยกัน", audioUrl: "example.mp3" },
  { id: "b", term: "Birds fly high.", translation: "นกบินสูง" },
  { id: "c", term: "The stars are shining.", translation: "ดวงดาวส่องแสง" },
];

type Lab = typeof studentLab;
type State = studentLab.PotionRushLabState;

function selectWord(lab: Lab, state: State, tokenId: string, elapsedMs = state.elapsedMs) {
  return lab.potionRushLabReducer(state, { type: "select-word", tokenId, elapsedMs });
}

function selectReagent(lab: Lab, state: State, reagent: studentLab.PotionRushReagent, elapsedMs = state.elapsedMs) {
  return lab.potionRushLabReducer(state, { type: "select-reagent", reagent, elapsedMs });
}

function nextOrder(lab: Lab, state: State, elapsedMs = state.elapsedMs) {
  return lab.potionRushLabReducer(state, { type: "next", recipeId: state.recipe!.id, elapsedMs });
}

function assemble(lab: Lab, state: State): State {
  let next = state;
  for (const word of state.recipe!.words.slice(state.selectedTokenIds.length)) {
    const token = state.recipe!.tokens.find(({ id, label }) =>
      !next.selectedTokenIds.includes(id) && wordKey(label) === wordKey(word),
    );
    if (!token) throw new Error(`Expected a tile for ${word}`);
    next = selectWord(lab, next, token.id);
  }
  return next;
}

function serve(lab: Lab, state: State, elapsedMs = state.elapsedMs): State {
  const assembled = assemble(lab, state);
  return assembled.recipe!.reagents.reduce(
    (next, reagent) => selectReagent(lab, next, reagent, elapsedMs),
    assembled,
  );
}

describe.each(implementations)("%s Potion Rush Lab", (_app, lab) => {
  it("keeps the lesson content and produces repeatable shuffles and mixes", () => {
    const recipes = Array.from({ length: 12 }, (_, seed) => lab.createPotionRushLab(SENTENCES, seed).recipe!);
    expect(lab.createPotionRushLab(SENTENCES, 2)).toEqual(lab.createPotionRushLab(SENTENCES, 2));
    expect(new Set(recipes.map((recipe) => recipe.sentence.id)).size).toBeGreaterThan(1);
    expect(new Set(recipes.map((recipe) => recipe.reagents.length))).toEqual(new Set([2, 3]));

    for (const recipe of recipes) {
      expect(SENTENCES).toContainEqual(recipe.sentence);
      expect(new Set(recipe.tokens.map((token) => token.id)).size).toBe(recipe.tokens.length);
      expect(recipe.tokens.map(({ label }) => wordKey(label))).not.toEqual(recipe.words.map(wordKey));
      expect(new Set(recipe.reagents).size).toBe(recipe.reagents.length);
      expect(recipe.reagents.every((reagent) => lab.POTION_RUSH_REAGENTS.includes(reagent))).toBe(true);
    }
  });

  it("normalizes punctuation and accepts either of two identical tiles once", () => {
    let state = lab.createPotionRushLab([{ ...SENTENCES[0], term: "“Read,” read again." }], 3);
    const recipe = state.recipe!;
    expect(recipe.words).toEqual(["“Read,”", "read", "again."]);
    expect(recipe.tokens.map((token) => token.label).sort()).toEqual(["again", "read", "read"]);

    const reads = recipe.tokens.filter(({ label }) => label === "read");
    state = selectWord(lab, state, reads[1].id);
    expect(state.selectedTokenIds).toEqual([reads[1].id]);
    expect(state.score).toBe(1);
    expect(selectWord(lab, state, reads[1].id)).toBe(state);
    state = assemble(lab, state);
    expect(state.phase).toBe("reagents");
    expect(state.score).toBe(3);
  });

  it("lets a learner retry a wrong word without removing progress", () => {
    const start = lab.createPotionRushLab([SENTENCES[0]], 7);
    const wrong = start.recipe!.tokens.find(({ label }) => label === "read")!;
    const attempt = selectWord(lab, start, wrong.id);
    expect(attempt).toMatchObject({ phase: "words", score: 0, acceptedWords: 0, wrongWords: 1, selectedTokenIds: [] });
    expect(attempt.feedback).toMatchObject({ kind: "word-wrong", id: wrong.id });
    expect(assemble(lab, attempt)).toMatchObject({ phase: "reagents", score: 3, acceptedWords: 3, wrongWords: 1 });
  });

  it("keeps ingredient steps in order and counts a mix only once", () => {
    const start = lab.createPotionRushLab([SENTENCES[0]], 4);
    const order = start.recipe!.reagents;
    expect(selectReagent(lab, start, order[0])).toBe(start);
    expect(nextOrder(lab, start)).toBe(start);

    const assembled = assemble(lab, start);
    const wrong = lab.POTION_RUSH_REAGENTS.find((reagent) => reagent !== order[0])!;
    let state = selectReagent(lab, assembled, wrong);
    expect(state).toMatchObject({ phase: "reagents", reagentIndex: 0, score: 3, served: 0, wrongWords: 0 });
    expect(state.feedback).toMatchObject({ kind: "reagent-wrong", id: wrong });
    expect(state.feedback!.sequence).toBeGreaterThan(assembled.feedback!.sequence);

    for (const reagent of order) state = selectReagent(lab, state, reagent);
    expect(state).toMatchObject({ phase: "served", served: 1, score: 3, reagentIndex: order.length });
    expect(state.feedback).toMatchObject({ kind: "served", id: order.at(-1) });
    expect(selectReagent(lab, state, order.at(-1)!)).toBe(state);

    const next = nextOrder(lab, state);
    expect(next).toMatchObject({ phase: "words", served: 1, score: 3, selectedTokenIds: [], reagentIndex: 0, feedback: null });
    expect(next.recipe!.id).not.toBe(start.recipe!.id);
    expect(selectWord(lab, next, start.recipe!.tokens[0].id)).toBe(next);
  });

  it("cycles the article's unique sentences before revisiting one", () => {
    const article = [
      ...SENTENCES,
      { ...SENTENCES[1], id: "repeated", term: "BIRDS fly high!" },
      { id: "punctuation-only", term: " — ... ", translation: "" },
    ];
    let state = lab.createPotionRushLab(article, 21);
    const sequence: string[] = [];
    for (let recipe = 0; recipe < 4; recipe++) {
      sequence.push(state.recipe!.sentence.id!);
      state = nextOrder(lab, serve(lab, state));
    }
    expect([...sequence.slice(0, 3)].sort()).toEqual(["a", "b", "c"]);
    expect(sequence[3]).toBe(sequence[0]);
  });

  it("leads with the short lesson sentences and keeps only the needed long fallback", () => {
    const nine = { id: "nine", term: "We read these new short stories together every night.", translation: "" };
    const ten = { id: "ten", term: "We read these new short stories together after school today.", translation: "" };
    const short = { id: "short", term: "Read - this - story - together - before - dinner - this - evening.", translation: "" };
    const state = lab.createPotionRushLab([ten, nine, short, SENTENCES[0]], 37);
    expect(state.source.slice(0, 2).map(({ sentence }) => sentence.id).sort()).toEqual(["a", "short"]);
    expect(state.source.map(({ sentence }) => sentence.id)).not.toContain("ten");
    expect(state.source.at(-1)?.sentence).toBe(nine);
  });

  it("uses the shortest complete lesson sentences when every order is long", () => {
    const twenty = { id: "twenty", term: "We could have counted the bright stars together at the camp before the sun appeared above the mountain that morning.", translation: "" };
    const fifteen = { id: "fifteen", term: "We read some of the stories that our teacher gave to the class this morning.", translation: "" };
    const ten = { id: "ten", term: "We read these new short stories together after school today.", translation: "" };
    const nine = { id: "nine", term: "We read these new short stories together every night.", translation: "" };
    const state = lab.createPotionRushLab([twenty, ten, fifteen, nine], 49);
    expect(state.recipe?.sentence).toBe(nine);
    expect(state.source.map(({ sentence }) => sentence.id)).toEqual(["nine", "ten", "fifteen"]);
  });

  it("caps score at ten while a thin lesson keeps serving fresh recipes", () => {
    let state = lab.createPotionRushLab([{ ...SENTENCES[0], term: "We read." }], 10);
    for (let recipe = 0; recipe < 6; recipe++) {
      state = serve(lab, state);
      expect(state.score).toBe(Math.min(10, (recipe + 1) * 2));
      state = nextOrder(lab, state);
    }
    expect(state).toMatchObject({ phase: "words", acceptedWords: 12, score: 10, served: 6 });
  });

  it("ends an empty lesson and freezes partial progress on timeout", () => {
    const empty = lab.createPotionRushLab([{ term: "...", translation: "" }], 5);
    expect(empty).toMatchObject({ phase: "ended", recipe: null, endReason: "no-recipes", score: 0 });

    const open = assemble(lab, lab.createPotionRushLab([SENTENCES[0]], 5));
    const ended = lab.potionRushLabReducer(open, { type: "timeout" });
    expect(ended).toMatchObject({ phase: "ended", endReason: "timeout", score: 3, served: 0, feedback: null });
    expect(selectReagent(lab, ended, open.recipe!.reagents[0])).toBe(ended);
    expect(nextOrder(lab, ended)).toBe(ended);
    expect(lab.potionRushLabReducer(ended, { type: "timeout" })).toBe(ended);
  });

  it("sets deadlines from playable word count and rotates through all six customers", () => {
    const eight = { term: "Read - the - next - eight - words - until - the - end.", translation: "" };
    const long = { term: Array.from({ length: 30 }, () => "word").join(" "), translation: "" };
    const start = lab.createPotionRushLab([SENTENCES[0]], 1);
    expect(start.recipe).toMatchObject({ customer: 0, durationMs: 14_000 });
    expect(start).toMatchObject({ orderStartedAtMs: 0, orderDeadlineMs: 14_000, serviceMs: null });
    expect(lab.createPotionRushLab([eight], 1).recipe?.durationMs).toBe(20_000);
    expect(lab.createPotionRushLab([long], 1).recipe?.durationMs).toBe(30_000);

    const customers = [start.recipe!.customer];
    let state = start;
    for (let index = 0; index < 6; index++) {
      state = nextOrder(lab, serve(lab, state, state.elapsedMs + 1_000));
      customers.push(state.recipe!.customer);
    }
    expect(customers).toEqual([0, 1, 2, 3, 4, 5, 0]);
  });

  it("replaces an overdue order and preserves its earned word points", () => {
    const start = lab.createPotionRushLab(SENTENCES, 31);
    const word = start.recipe!.tokens.find(({ label }) => wordKey(label) === wordKey(start.recipe!.words[0]))!;
    const partial = selectWord(lab, start, word.id, 900);
    const now = 50_000;
    const expired = lab.potionRushLabReducer(partial, { type: "tick", elapsedMs: now });
    expect(expired).toMatchObject({
      phase: "words", elapsedMs: now, orderStartedAtMs: now, recipeIndex: 1, served: 0,
      serviceMs: null, score: 1, acceptedWords: 1, selectedTokenIds: [],
    });
    expect(expired.feedback).toMatchObject({ kind: "order-timeout", id: start.recipe!.id });
    expect(expired.orderDeadlineMs).toBe(now + expired.recipe!.durationMs);
    expect(lab.potionRushLabReducer(expired, { type: "tick", elapsedMs: now - 1 })).toBe(expired);
  });

  it("rejects a final ingredient at the deadline without applying it to the next customer", () => {
    let state = assemble(lab, lab.createPotionRushLab(SENTENCES, 57));
    const { id, reagents } = state.recipe!;
    for (const reagent of reagents.slice(0, -1)) state = selectReagent(lab, state, reagent, state.orderDeadlineMs - 1);

    const expired = selectReagent(lab, state, reagents.at(-1)!, state.orderDeadlineMs);
    expect(expired).toMatchObject({ phase: "words", reagentIndex: 0, served: 0, serviceMs: null, score: state.score });
    expect(expired.feedback).toMatchObject({ kind: "order-timeout", id });
  });

  it("records the last serve time and gives the next matching customer a fresh timer", () => {
    const start = lab.createPotionRushLab([SENTENCES[0]], 81);
    const firstServed = serve(lab, start, 13_000);
    const held = lab.potionRushLabReducer(firstServed, { type: "tick", elapsedMs: 14_200 });
    expect(held).toMatchObject({ phase: "served", served: 1, serviceMs: 13_000, recipeIndex: 0 });

    const next = nextOrder(lab, held, 14_350);
    expect(next).toMatchObject({
      phase: "words", served: 1, serviceMs: 13_000, orderStartedAtMs: 14_350, orderDeadlineMs: 28_350,
    });

    const secondServed = serve(lab, next, 20_431.7);
    expect(secondServed).toMatchObject({ phase: "served", served: 2, serviceMs: 20_431 });
    const stale = lab.potionRushLabReducer(secondServed, { type: "next", recipeId: start.recipe!.id, elapsedMs: 20_600 });
    expect(stale).toBe(secondServed);

    const ended = lab.potionRushLabReducer(secondServed, { type: "timeout", elapsedMs: 60_000 });
    expect(ended).toMatchObject({ phase: "ended", elapsedMs: 60_000, served: 2, serviceMs: 20_431 });
  });
});
