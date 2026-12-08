import type { ArcadeItem, ArcadeRoundResult } from "../contracts";
import { seededRandom, shuffle } from "../vocabulary";

export const REAGENTS = ["root", "petal", "crystal", "dew"] as const;
export type Reagent = (typeof REAGENTS)[number];
const WORD_POINTS = 10;
const SERVICE_BEAT_MS = 760;
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const FALLBACK_WORDS = ["we", "the", "and"] as const;

type Prepared = { item: ArcadeItem; words: readonly string[] };
export type PotionWord = { id: string; label: string; reagent: Reagent };
export type PotionOrder = Prepared & {
  id: number;
  attempt: number;
  customer: number;
  choices: readonly (readonly PotionWord[])[];
  duration: number;
};

type Feedback = {
  at: number;
  kind: "word" | "wrong-word" | "ready" | "dump" | "served" | "timeout";
  key?: string;
  label?: string;
  reagent?: Reagent;
};

export type PotionState = {
  seed: number;
  source: readonly Prepared[];
  order: PotionOrder | null;
  phase: "words" | "spoiled" | "ready" | "served";
  startedAt: number;
  elapsed: number;
  position: number;
  /** Highest position credited on this ticket, including earlier attempts. */
  creditedOnOrder: number;
  ingredients: readonly Reagent[];
  creditedWords: number;
  completedSentences: number;
  served: number;
  serviceMs: number | null;
  feedback: Feedback | null;
};

export type PotionAction =
  | { type: "tick"; at: number }
  | ({
      orderId: number;
      at: number;
    } & (
      | { type: "word"; id: string }
      | { type: "dump" | "serve" }
    ));

const key = (word: string) => word.normalize("NFC").replace(EDGES, "").toLowerCase();

function makeOrder(source: readonly Prepared[], seed: number, index: number, attempt = 0): PotionOrder {
  const prepared = source[index % source.length];
  const next = seededRandom(seed + index * 7919 + attempt * 104729);
  const lessonWords = source.flatMap(({ words }) => words);
  const choices = prepared.words.map((word, position) => {
    const distinct = new Map<string, string>();
    for (const candidate of [word, ...prepared.words.slice(position + 1), ...prepared.words.slice(0, position), ...lessonWords]) {
      if (!distinct.has(key(candidate))) distinct.set(key(candidate), candidate.replace(EDGES, ""));
      if (distinct.size === 3) break;
    }
    if (distinct.size === 1) {
      const fallback = FALLBACK_WORDS.find((label) => !distinct.has(label))!;
      distinct.set(fallback, fallback);
    }
    const shapes = shuffle(REAGENTS, next);
    const tokens = Array.from(distinct.values(), (label, option) => ({
      id: `${index}-${attempt}-${position}-${option}`, label, reagent: shapes[option],
    }));
    return shuffle(tokens, next);
  });
  return {
    ...prepared,
    id: index,
    attempt,
    customer: index % 6,
    choices,
    duration: Math.min(30_000, Math.max(14_000, 11_000 + 1_600 * prepared.words.length)),
  };
}

export function preparePotion(items: readonly ArcadeItem[], seed: number, at: number): PotionState {
  const seen = new Set<string>();
  const candidates = items.flatMap((item) => {
    const words = item.term.trim().split(/\s+/).filter(key);
    const sentence = words.map(key).join(" ");
    if (!sentence || seen.has(sentence)) return [];
    seen.add(sentence);
    return [{ item, words }];
  });
  const short = candidates.filter(({ words }) => words.length <= 8);
  const selected = short.length >= Math.min(3, candidates.length)
    ? short
    : [...candidates].sort((a, b) => a.words.length - b.words.length).slice(0, 3);
  const source = shuffle(selected, seededRandom(seed)).sort((a, b) =>
    (a.words.length <= 8 ? 0 : a.words.length) - (b.words.length <= 8 ? 0 : b.words.length));
  return {
    seed,
    source,
    order: source.length ? makeOrder(source, seed, 0) : null,
    phase: "words",
    startedAt: at,
    elapsed: at,
    position: 0,
    creditedOnOrder: 0,
    ingredients: [],
    creditedWords: 0,
    completedSentences: 0,
    served: 0,
    serviceMs: null,
    feedback: null,
  };
}

function advanceOrder(state: PotionState, order: PotionOrder, at: number, timeout: boolean): PotionState {
  return {
    ...state,
    order: makeOrder(state.source, state.seed, order.id + 1),
    phase: "words",
    startedAt: at,
    elapsed: at,
    position: 0,
    creditedOnOrder: 0,
    ingredients: [],
    feedback: timeout ? { kind: "timeout", at } : null,
  };
}

export function reducePotion(state: PotionState, action: PotionAction): PotionState {
  if (!Number.isFinite(action.at) || action.at < state.elapsed || !state.order) return state;
  const at = Math.floor(action.at);
  let timed = state;
  let order = state.order;
  // Advancing a suspended tab should visit the same customers as regular ticks.
  for (;;) {
    const served = timed.phase === "served";
    const nextAt = served ? timed.serviceMs! + SERVICE_BEAT_MS : timed.startedAt + order.duration;
    if (at < nextAt) break;
    timed = advanceOrder(timed, order, nextAt, !served);
    order = timed.order!;
  }
  if (timed.elapsed !== at) timed = { ...timed, elapsed: at };
  if (action.type === "tick" || action.orderId !== order.id) return timed;
  switch (action.type) {
    case "word": {
      const word = potionOptions(timed).find(({ id }) => id === action.id);
      if (!word) return timed;
      const ingredients = [...timed.ingredients, word.reagent];
      const drop = { at, key: word.id, label: word.label, reagent: word.reagent };
      if (key(word.label) !== key(order.words[timed.position])) {
        return { ...timed, ingredients, phase: "spoiled", feedback: { ...drop, kind: "wrong-word" } };
      }
      const position = timed.position + 1;
      const complete = position === order.words.length;
      return {
        ...timed, position, ingredients,
        creditedWords: timed.creditedWords + Number(position > timed.creditedOnOrder),
        creditedOnOrder: Math.max(timed.creditedOnOrder, position),
        completedSentences: timed.completedSentences + Number(complete),
        phase: complete ? "ready" : "words",
        feedback: { ...drop, kind: complete ? "ready" : "word" },
      };
    }
    case "dump": {
      if (timed.phase !== "spoiled") return timed;
      return {
        ...timed,
        order: makeOrder(timed.source, timed.seed, order.id, order.attempt + 1),
        phase: "words", position: 0, ingredients: [], feedback: { kind: "dump", at },
      };
    }
    case "serve":
      if (timed.phase !== "ready") return timed;
      return {
        ...timed, phase: "served", served: timed.served + 1, serviceMs: at, feedback: { kind: "served", at },
      };
  }
}

export const potionOptions = (state: PotionState): readonly PotionWord[] =>
  state.phase === "words" ? state.order?.choices[state.position] ?? [] : [];

export function nextPotionWord(state: PotionState) {
  const target = state.order?.words[state.position];
  return target && potionOptions(state).find(({ label }) => key(label) === key(target))?.id;
}

export const potionScore = (state: PotionState) => Math.min(WORD_POINTS, state.creditedWords);

export function potionResult(state: PotionState, durationMs: number): ArcadeRoundResult {
  return {
    correctAnswers: potionScore(state),
    totalAttempts: WORD_POINTS,
    durationMs,
    potionRush: { served: state.served, serviceMs: state.serviceMs },
    recap: [
      { label: "คำที่เรียงถูก", value: String(state.creditedWords) },
      { label: "ประโยคที่เรียงเสร็จ", value: String(state.completedSentences) },
    ],
  };
}
