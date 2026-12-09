import { getArcadeRoundDuration, RUNE_ENDINGS, RUNE_OUTCOME_LABEL, type ArcadeItem, type ArcadeRoundResult } from "../contracts";
import { normalizeMeaning, seededRandom, shuffle } from "../vocabulary";

export const RUNE_MATCH_GOAL = 10;
export const RUNE_MAX_HEARTS = 3;
export const RUNE_CAST_MS = 900;
export const RUNE_STRIKE_HIT_MS = 480;
export const RUNE_GUARD_CONTACT_MS = 350;
export const RUNE_GUARD_HIT_MS = 650;
export const RUNE_WRONG_HIT_MS = 500;
export const RUNE_MISS_MS = 1100;
const ROUND_MS = getArcadeRoundDuration("rune-match");

type RuneWord = { term: string; termKey: string; meaning: string; meaningKey: string; audioUrl?: string };
type RuneSlot = { id: number; word: RuneWord; missed: boolean };
export type RuneTile =
  | { id: string; word: RuneWord; face: "term"; slotId: number }
  | { id: string; word: RuneWord; face: "meaning" };

export type RuneEvent = {
  id: number;
  kind: "strike" | "guard" | "wrong";
  from: number;
  to: number;
  correctCell: number;
  word: RuneWord;
  startedAtMs: number;
  untilMs: number;
};

export type RuneState = {
  seed: number;
  vocabulary: readonly RuneWord[];
  /** Only unresolved slots remain. A second encounter with the same term can be a different Lesson slot. */
  queue: readonly RuneSlot[];
  wave: number;
  cells: readonly RuneTile[];
  selected: number | null;
  guardTurn: boolean;
  event: RuneEvent | null;
  matched: number;
  bossHp: number;
  hearts: number;
  blocked: number;
  correctAnswers: number;
  missedWords: readonly RuneWord[];
  durationMs: number;
  elapsedMs: number;
  ended: boolean;
  endReason: "victory" | "defeat" | "time" | "stopped" | "empty" | null;
};

export type RuneAction =
  | { type: "tick" | "finish"; atMs: number }
  | { type: "pick"; cell: number; tileId: string; atMs: number };

export function findRunePair(cells: RuneState["cells"]): [number, number] | null {
  const from = cells.findIndex(tile => tile.face === "term");
  if (from < 0) return null;
  const to = cells.findIndex(tile => tile.face === "meaning" && tile.word.meaningKey === cells[from].word.meaningKey);
  return to < 0 ? null : [from, to];
}

function vocabularyFor(items: readonly ArcadeItem[]) {
  const words = new Map<string, RuneWord>();
  for (const item of items) {
    const term = item.term.trim();
    const termKey = normalizeMeaning(term);
    if (!termKey || words.has(termKey)) continue;
    const meaning = [item.thaiTranslation, item.translation, item.definition].find(label => {
      const key = normalizeMeaning(label);
      return key && key !== termKey;
    })?.trim();
    if (meaning) words.set(termKey, { term, termKey, meaning, meaningKey: normalizeMeaning(meaning), audioUrl: item.audioUrl });
  }
  return [...words.values()];
}

function prepareSlots(words: readonly RuneWord[], seed: number): RuneSlot[] {
  if (new Set(words.map(word => word.meaningKey)).size < 2) return [];
  const queue: RuneSlot[] = [];
  for (let cycle = 0; queue.length < RUNE_MATCH_GOAL; cycle++) {
    const deck = shuffle(words, seededRandom(seed + cycle * 113));
    for (const word of deck.slice(0, RUNE_MATCH_GOAL - queue.length)) {
      queue.push({ id: queue.length, word, missed: false });
    }
  }
  return queue;
}

function placeMeanings(choices: readonly RuneWord[], seed: number, wave: number) {
  const size = choices.length;
  const block = Math.floor((wave - 1) / size);
  const random = seededRandom(seed + 0x7c93b165 + block * 977);
  const indices = choices.map((_, index) => index);
  const columns = shuffle(indices, random);
  const offsets = shuffle(indices, random);
  // Each English position finds its meaning in every column once per block.
  // Shuffle both the columns and the order of rotations again for the next block.
  const offset = offsets[(wave - 1) % size];
  return columns.map(column => choices[(column + offset) % size]);
}

function deal(state: RuneState): RuneState {
  const wave = state.wave + 1;
  const random = seededRandom(state.seed + wave * 383);
  // The previous answer can return for practice only after other available terms.
  const previous = state.event?.word.termKey;
  const first = state.queue.find(slot => slot.word.termKey !== previous) ?? state.queue[0];
  const other = state.queue.find(slot => slot.word.meaningKey !== first.word.meaningKey && slot.word.termKey !== previous);
  const slots = other ? [first, other] : [first];
  const choices = slots.map(slot => slot.word);
  for (const word of shuffle(state.vocabulary, random)) {
    if (choices.length === 3) break;
    if (!choices.some(choice => choice.meaningKey === word.meaningKey)) choices.push(word);
  }
  const terms = slots.map(({ id, word }, index): RuneTile => ({ id: `${wave}-term-${index}`, face: "term", slotId: id, word }));
  const meanings = placeMeanings(choices, state.seed, wave)
    .map((word, index): RuneTile => ({ id: `${wave}-meaning-${index}`, face: "meaning", word }));
  return { ...state, cells: [...terms, ...meanings], selected: null, event: null, wave, guardTurn: wave % 3 === 2 };
}

export function createRunes(items: readonly ArcadeItem[], seed: number, durationMs = ROUND_MS): RuneState {
  const vocabulary = vocabularyFor(items);
  const queue = prepareSlots(vocabulary, seed);
  const budget = Number.isFinite(durationMs) ? Math.max(0, Math.min(ROUND_MS, durationMs)) : ROUND_MS;
  const endReason = !queue.length ? "empty" : budget === 0 ? "time" : null;
  const state: RuneState = {
    seed, vocabulary, queue, wave: 0, cells: [], selected: null, guardTurn: false, event: null,
    matched: 0, bossHp: RUNE_MATCH_GOAL, blocked: 0, correctAnswers: 0, missedWords: [], hearts: RUNE_MAX_HEARTS,
    durationMs: budget, elapsedMs: 0, ended: endReason !== null, endReason,
  };
  return endReason ? state : deal(state);
}

function advance(state: RuneState, atMs: number, stop: boolean): RuneState {
  const event = state.event;
  const terminal = state.bossHp === 0 ? "victory" : state.hearts === 0 ? "defeat" : null;
  const finishAt = terminal && event ? Math.min(event.untilMs, state.durationMs) : state.durationMs;
  if (stop || atMs >= finishAt) {
    // Health is committed at the tap. The deadline or teacher can shorten its animation.
    return { ...state, elapsedMs: Math.min(atMs, finishAt), selected: null, ended: true,
      endReason: terminal ?? (atMs >= state.durationMs ? "time" : "stopped") };
  }
  const next = atMs === state.elapsedMs ? state : { ...state, elapsedMs: atMs };
  return event && atMs >= event.untilMs ? deal(next) : next;
}

export function reduceRunes(state: RuneState, action: RuneAction): RuneState {
  if (state.ended || !Number.isFinite(action.atMs) || action.atMs < 0) return state;
  if (action.type !== "finish" && action.atMs < state.elapsedMs) return state;
  const atMs = Math.max(state.elapsedMs, action.atMs);
  const next = advance(state, atMs, action.type === "finish");
  if (action.type !== "pick" || next.ended || next.event) return next;
  const tile = next.cells[action.cell];
  if (!tile || tile.id !== action.tileId) return next;
  if (tile.face === "term") return next.selected === action.cell ? next : { ...next, selected: action.cell };

  const from = next.selected;
  const term = from === null ? undefined : next.cells[from];
  if (from === null || term?.face !== "term") return next;
  const slot = next.queue.find(candidate => candidate.id === term.slotId)!;
  const right = tile.word.meaningKey === slot.word.meaningKey;
  const guard = right && next.guardTurn;
  const event: RuneEvent = {
    id: next.wave, from, to: action.cell, kind: !right ? "wrong" : guard ? "guard" : "strike", word: slot.word,
    correctCell: next.cells.findIndex(cell => cell.face === "meaning" && cell.word.meaningKey === slot.word.meaningKey),
    startedAtMs: atMs, untilMs: atMs + (right ? RUNE_CAST_MS : RUNE_MISS_MS),
  };
  // Let unseen runes take a turn. An unchosen English tile retains its first-attempt entitlement.
  const offeredIds = new Set(next.cells.flatMap(cell => cell.face === "term" ? [cell.slotId] : []));
  const queue = [
    ...next.queue.filter(candidate => !offeredIds.has(candidate.id)),
    ...next.queue.filter(candidate => offeredIds.has(candidate.id) && candidate.id !== slot.id),
  ];
  if (!right) queue.push({ ...slot, missed: true });
  const addReview = !right && next.missedWords.length < 3 && !next.missedWords.some(word => word.termKey === slot.word.termKey);
  return {
    ...next, event, queue, selected: null,
    matched: next.matched + Number(right), bossHp: next.bossHp - Number(right),
    hearts: next.hearts - Number(!right), blocked: next.blocked + Number(guard),
    correctAnswers: next.correctAnswers + Number(right && !slot.missed),
    missedWords: addReview ? [...next.missedWords, slot.word] : next.missedWords,
  };
}

export function runeResult(state: RuneState): ArcadeRoundResult {
  return {
    correctAnswers: state.correctAnswers, totalAttempts: state.endReason === "empty" ? 0 : RUNE_MATCH_GOAL, durationMs: state.elapsedMs,
    recap: [
      ...(state.endReason ? [{ label: RUNE_OUTCOME_LABEL, value: RUNE_ENDINGS[state.endReason] }] : []),
      { label: "ผลึกที่ทำลาย", value: `${state.matched} / ${RUNE_MATCH_GOAL}` },
      { label: "สะท้อนเวท", value: `${state.blocked} ครั้ง` },
      { label: "หัวใจที่เหลือ", value: `${state.hearts}/${RUNE_MAX_HEARTS}` },
    ],
    ...(state.missedWords.length ? { review: { heading: "คำศัพท์ที่ควรทบทวน",
      missed: state.missedWords.map(({ term, meaning }) => ({ term, meaning })) } } : {}),
  };
}
