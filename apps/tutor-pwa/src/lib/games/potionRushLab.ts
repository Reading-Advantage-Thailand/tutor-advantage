import type { VocabularyItem } from "@/store/useGameStore";

import { beltLabel, orderWords, wordKey } from "./potionRushOrders";
import { MAX_GAME_POINTS, pickShortSentences } from "./sentenceRound";

const MAX_PREFERRED_WORDS = 8;
const CUSTOMER_SLOTS = [0, 1, 2, 3, 4, 5] as const;
const ORDER_BASE_MS = 8_000;
const ORDER_WORD_MS = 1_500;
const MIN_ORDER_MS = 14_000;
const MAX_ORDER_MS = 30_000;
export const POTION_RUSH_REAGENTS = ["herb", "mineral", "mushroom"] as const;
export type PotionRushReagent = (typeof POTION_RUSH_REAGENTS)[number];
export type PotionRushCustomer = (typeof CUSTOMER_SLOTS)[number];

export type PotionRushLabToken = {
  id: string;
  label: string;
};

type PreparedSentence = {
  sentence: VocabularyItem;
  words: readonly string[];
};

export type PotionRushLabRecipe = PreparedSentence & {
  id: string;
  customer: PotionRushCustomer;
  durationMs: number;
  tokens: readonly PotionRushLabToken[];
  reagents: readonly PotionRushReagent[];
};

export type PotionRushLabFeedback = {
  sequence: number;
  kind: "word-correct" | "word-wrong" | "reagent-correct" | "reagent-wrong" | "served" | "order-timeout";
  id: string;
};

export type PotionRushLabState = {
  phase: "words" | "reagents" | "served" | "ended";
  recipe: PotionRushLabRecipe | null;
  selectedTokenIds: readonly string[];
  reagentIndex: number;
  score: number;
  served: number;
  /** Elapsed round time of the most recent completed order. */
  serviceMs: number | null;
  elapsedMs: number;
  orderStartedAtMs: number;
  orderDeadlineMs: number;
  acceptedWords: number;
  wrongWords: number;
  feedback: PotionRushLabFeedback | null;
  endReason: "timeout" | "no-recipes" | null;
  source: readonly PreparedSentence[];
  seed: number;
  recipeIndex: number;
  feedbackSequence: number;
};

export type PotionRushLabAction =
  | { type: "select-word"; tokenId: string; elapsedMs: number }
  | { type: "select-reagent"; reagent: PotionRushReagent; elapsedMs: number }
  | { type: "next"; recipeId: string; elapsedMs: number }
  | { type: "tick"; elapsedMs: number }
  | { type: "timeout"; elapsedMs?: number };

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const next = Math.floor(random() * (index + 1));
    [result[index], result[next]] = [result[next], result[index]];
  }
  return result;
}

function buildRecipe(source: PreparedSentence, index: number, seed: number): PotionRushLabRecipe {
  const id = `recipe-${index + 1}`;
  const random = seededRandom(seed + (index + 1) * 7919);
  const tokens = shuffled(source.words.map((word, position) => ({
    id: `${id}-word-${position + 1}`,
    label: beltLabel(word, position === 0),
  })), random);

  // A small word bank can shuffle into the answer by chance.
  if (tokens.every((token, position) => wordKey(token.label) === wordKey(source.words[position]))) {
    const different = tokens.findIndex((token) => wordKey(token.label) !== wordKey(tokens[0].label));
    if (different > 0) [tokens[0], tokens[different]] = [tokens[different], tokens[0]];
  }

  return {
    ...source,
    id,
    customer: CUSTOMER_SLOTS[index % CUSTOMER_SLOTS.length],
    // A short order gets at least 14 seconds. Longer orders add time for the
    // words to read and arrange, up to 30 seconds within the live round.
    durationMs: Math.min(MAX_ORDER_MS, Math.max(MIN_ORDER_MS, ORDER_BASE_MS + source.words.length * ORDER_WORD_MS)),
    tokens,
    reagents: shuffled(POTION_RUSH_REAGENTS, random).slice(0, 2 + Math.floor(random() * 2)),
  };
}

export function createPotionRushLab(sentences: readonly VocabularyItem[], seed: number): PotionRushLabState {
  // The live runtime may already repeat thin lessons. Cycle unique sentences
  // here so a fresh recipe is used before the first sentence is revisited.
  const seen = new Set<string>();
  const prepared = sentences.flatMap((sentence) => {
    const words = orderWords(sentence.term);
    const key = words.map(wordKey).join(" ");
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ sentence, words, term: words.join(" ") }];
  });

  // Keep the former shortlist and count only playable tokens. Short recipes
  // come first; the shortest longer sentences fill out a thin lesson's pool.
  const preferred = pickShortSentences(prepared, MAX_PREFERRED_WORDS);
  const byLength = ({ words }: PreparedSentence) => words.length > MAX_PREFERRED_WORDS ? words.length : 0;
  const source = shuffled(preferred, seededRandom(seed))
    .sort((left, right) => byLength(left) - byLength(right))
    .map(({ sentence, words }) => ({ sentence, words }));

  const recipe = source.length > 0 ? buildRecipe(source[0], 0, seed) : null;

  return {
    phase: recipe ? "words" : "ended",
    recipe,
    source,
    seed,
    recipeIndex: 0,
    selectedTokenIds: [],
    reagentIndex: 0,
    score: 0,
    served: 0,
    serviceMs: null,
    elapsedMs: 0,
    orderStartedAtMs: 0,
    orderDeadlineMs: recipe?.durationMs ?? 0,
    acceptedWords: 0,
    wrongWords: 0,
    feedback: null,
    endReason: recipe ? null : "no-recipes",
    feedbackSequence: 0,
  };
}

function feedback(state: PotionRushLabState, kind: PotionRushLabFeedback["kind"], id: string) {
  const sequence = state.feedbackSequence + 1;
  return { feedbackSequence: sequence, feedback: { sequence, kind, id } };
}

function advanceOrder(state: PotionRushLabState, elapsedMs: number): PotionRushLabState {
  const recipeIndex = state.recipeIndex + 1;
  const source = state.source[recipeIndex % state.source.length];
  const recipe = buildRecipe(source, recipeIndex, state.seed);
  return {
    ...state,
    phase: "words",
    recipe,
    recipeIndex,
    elapsedMs,
    orderStartedAtMs: elapsedMs,
    orderDeadlineMs: elapsedMs + recipe.durationMs,
    selectedTokenIds: [],
    reagentIndex: 0,
    feedback: null,
  };
}

export function potionRushLabReducer(state: PotionRushLabState, action: PotionRushLabAction): PotionRushLabState {
  const recipe = state.recipe;
  if (state.phase === "ended" || !recipe) return state;

  const timestamp = action.elapsedMs ?? state.elapsedMs;
  const elapsedMs = Number.isFinite(timestamp) ? Math.max(state.elapsedMs, Math.floor(timestamp)) : state.elapsedMs;

  if (action.type === "timeout") {
    return { ...state, elapsedMs, phase: "ended", endReason: "timeout", feedback: null };
  }

  if (action.type === "next") {
    return state.phase === "served" && action.recipeId === recipe.id ? advanceOrder(state, elapsedMs) : state;
  }

  const timed = elapsedMs === state.elapsedMs ? state : { ...state, elapsedMs };
  if (state.phase !== "served" && elapsedMs >= state.orderDeadlineMs) {
    // Start the new timer when the next customer can first be shown. A tap
    // arriving after the old order's deadline must not answer the new one.
    return { ...advanceOrder(state, elapsedMs), ...feedback(state, "order-timeout", recipe.id) };
  }

  switch (action.type) {
    case "select-word": {
      if (state.phase !== "words" || state.selectedTokenIds.includes(action.tokenId)) return timed;
      const token = recipe.tokens.find((candidate) => candidate.id === action.tokenId);
      if (!token) return timed;

      const position = state.selectedTokenIds.length;
      if (wordKey(token.label) !== wordKey(recipe.words[position])) {
        return { ...timed, wrongWords: state.wrongWords + 1, ...feedback(state, "word-wrong", token.id) };
      }

      return {
        ...timed,
        phase: position + 1 === recipe.words.length ? "reagents" : "words",
        selectedTokenIds: [...state.selectedTokenIds, token.id],
        score: Math.min(MAX_GAME_POINTS, state.score + 1),
        acceptedWords: state.acceptedWords + 1,
        ...feedback(state, "word-correct", token.id),
      };
    }

    case "select-reagent": {
      if (state.phase !== "reagents" || timestamp < state.orderStartedAtMs) return timed;
      if (action.reagent !== recipe.reagents[state.reagentIndex]) {
        return { ...timed, ...feedback(state, "reagent-wrong", action.reagent) };
      }

      const reagentIndex = state.reagentIndex + 1;
      const served = reagentIndex === recipe.reagents.length;
      return {
        ...timed,
        phase: served ? "served" : "reagents",
        reagentIndex,
        served: state.served + Number(served),
        serviceMs: served ? elapsedMs : state.serviceMs,
        ...feedback(state, served ? "served" : "reagent-correct", action.reagent),
      };
    }

    case "tick":
      return timed;
  }
}
