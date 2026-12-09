import { getArcadeRoundDuration, LIBRARY_OUTCOME_LABEL, type ArcadeItem, type ArcadeRoundResult } from "../contracts";
import { normalizeMeaning, seededRandom, shuffle } from "../vocabulary";

export const LIBRARY_PICKUP_MS = 300;
export const LIBRARY_INPUT_MS = 390;
export const LIBRARY_STAMP_MS = 700;
export const LIBRARY_TRIP_MS = 990;
export const LIBRARY_MISS_MS = 1_200;
export const LIBRARY_MAX_FLAMES = 3;
const STAR_STREAK = 3;
const SWEEP_MS = 6000;
const WARNING_START_MS = 2600;
const ATTACK_START_MS = 4050;
const ATTACK_END_MS = 5050;
const SHELVES = 3;
const ROUND_MS = getArcadeRoundDuration("enchanted-library");

type LibraryWord = ArcadeItem & { translation: string; key: string; meaningKey: string };
type LibraryFeedback = { startedAtMs: number; untilMs: number; promptIndex: number; word: LibraryWord } & (
  | { kind: "wrong"; shelf: number; correctShelf: number }
  | { kind: "passed"; correctShelf: number }
  | { kind: "delivered"; point: boolean; warded: boolean; star: boolean; restored: boolean }
);

type LibraryTrip = { shelf: number; promptIndex: number; startedAtMs: number; warded: boolean; star: boolean; restored: boolean };

export type LibraryState = {
  seed: number;
  words: readonly LibraryWord[];
  prompts: readonly LibraryWord[];
  promptIndex: number;
  shelves: readonly (LibraryWord | null)[];
  reviewKeys: ReadonlySet<string>;
  correctAnswers: number;
  delivered: number;
  warded: number;
  flames: number;
  stars: number;
  streak: number;
  passAvailable: boolean;
  unlockAtMs: number | null;
  trips: readonly LibraryTrip[];
  feedback: LibraryFeedback | null;
  elapsedMs: number;
  durationMs: number;
  ended: boolean;
  endReason: "complete" | "dark" | "time" | "stopped" | "empty" | null;
};

export type LibraryAction =
  | { type: "tick"; atMs: number }
  | { type: "finish"; atMs: number }
  | { type: "pass"; promptIndex: number; atMs: number }
  | { type: "take"; shelf: number; bookKey: string; promptIndex: number; atMs: number };

function shelve(words: readonly LibraryWord[], prompt: LibraryWord | undefined, seed: number) {
  if (!prompt) return Array<null>(SHELVES).fill(null);
  const meaningKeys = new Set([prompt.meaningKey]);
  const choices: LibraryWord[] = [prompt];
  for (const word of shuffle(words, seededRandom(seed))) {
    if (choices.length === SHELVES) break;
    if (word.key === prompt.key || meaningKeys.has(word.meaningKey)) continue;
    meaningKeys.add(word.meaningKey);
    choices.push(word);
  }
  const shelfItems: (LibraryWord | null)[] = [...choices];
  while (shelfItems.length < SHELVES) shelfItems.push(null);
  return shuffle(shelfItems, seededRandom(seed + 19));
}

export function createLibrary(items: readonly ArcadeItem[], seed: number, durationMs = ROUND_MS, promptLimit = 10): LibraryState {
  const words = new Map<string, LibraryWord>();
  for (const item of items) {
    const term = item.term.trim();
    const termKey = normalizeMeaning(term);
    if (!termKey || words.has(termKey)) continue;
    const translation = [item.thaiTranslation, item.translation, item.definition].find((label) => {
      const key = normalizeMeaning(label);
      return key && key !== termKey;
    })?.trim();
    if (!translation) continue;
    words.set(termKey, { ...item, term, translation, key: termKey, meaningKey: normalizeMeaning(translation) });
  }
  const vocabulary = [...words.values()];
  const distinctMeanings = new Set(vocabulary.map((word) => word.meaningKey)).size;
  const prompts = distinctMeanings < 2 ? [] : shuffle(vocabulary, seededRandom(seed)).slice(0, Math.max(1, Math.min(10, promptLimit)));
  const budget = Number.isFinite(durationMs) ? Math.max(0, Math.min(ROUND_MS, durationMs)) : ROUND_MS;
  return {
    words: vocabulary,
    prompts,
    seed,
    promptIndex: 0,
    shelves: shelve(vocabulary, prompts[0], seed),
    reviewKeys: new Set(),
    correctAnswers: 0,
    delivered: 0,
    warded: 0,
    flames: LIBRARY_MAX_FLAMES,
    stars: 0,
    streak: 0,
    passAvailable: true,
    unlockAtMs: null,
    trips: [],
    feedback: null,
    durationMs: budget,
    elapsedMs: 0,
    ended: prompts.length === 0 || budget === 0,
    endReason: !prompts.length ? "empty" : !budget ? "time" : null,
  };
}

export function libraryGhost(seed: number, atMs: number): {
  shelf: number;
  phase: "away" | "warning" | "attack";
} {
  const sweep = Math.floor(atMs / SWEEP_MS);
  const position = atMs % SWEEP_MS;
  const shelf = ((seed >>> 0) + sweep) % SHELVES;
  if (position >= ATTACK_START_MS && position < ATTACK_END_MS) {
    return { shelf, phase: "attack" };
  }
  if (position >= WARNING_START_MS && position < ATTACK_START_MS) {
    return { shelf, phase: "warning" };
  }
  return { shelf, phase: "away" };
}

export function libraryRouteBlocked(seed: number, shelf: number, atMs: number) {
  return [atMs, atMs + LIBRARY_PICKUP_MS].some((time) => {
    const ghost = libraryGhost(seed, time);
    return ghost.shelf === shelf && ghost.phase === "attack";
  });
}

function advanceLibrary(state: LibraryState, requestedAt: number): LibraryState {
  const feedback = state.feedback;
  const finalChoice = feedback && (!state.flames || feedback.promptIndex + 1 === state.prompts.length);
  const naturalEnd = finalChoice
    ? feedback.kind === "delivered" ? feedback.startedAtMs + LIBRARY_TRIP_MS : feedback.untilMs
    : Infinity;
  const finishAt = Math.min(state.durationMs, naturalEnd);
  const atMs = Math.min(requestedAt, finishAt);
  if (atMs === state.elapsedMs) return state;
  let next: LibraryState = { ...state, elapsedMs: atMs };
  if (state.unlockAtMs !== null && atMs >= state.unlockAtMs) {
    const promptIndex = state.flames > 0 ? state.promptIndex + 1 : state.promptIndex;
    next = {
      ...next,
      unlockAtMs: null,
      promptIndex,
      shelves: state.flames && state.prompts[promptIndex]
        ? shelve(state.words, state.prompts[promptIndex], state.seed + promptIndex * 89)
        : state.shelves,
    };
  }
  if (next.trips.some((trip) => atMs >= trip.startedAtMs + LIBRARY_TRIP_MS)) {
    next = { ...next, trips: next.trips.filter((trip) => atMs < trip.startedAtMs + LIBRARY_TRIP_MS) };
  }
  if (atMs === finishAt) {
    const endReason = naturalEnd > state.durationMs ? "time" : state.flames === 0 ? "dark" : "complete";
    return { ...next, unlockAtMs: null, ended: true, endReason };
  }
  if (feedback && atMs >= feedback.untilMs) next = { ...next, feedback: null };
  return next;
}

export function reduceLibrary(state: LibraryState, action: LibraryAction): LibraryState {
  if (state.ended || !Number.isFinite(action.atMs) || action.atMs < 0) return state;
  if (action.type === "finish") {
    const next = advanceLibrary(state, Math.max(state.elapsedMs, action.atMs));
    return next.ended ? next : { ...next, unlockAtMs: null, ended: true, endReason: "stopped" };
  }
  if (action.atMs < state.elapsedMs) return state;
  const atMs = action.atMs;
  const next = advanceLibrary(state, atMs);
  const prompt = next.prompts[next.promptIndex];
  if (action.type === "tick" || next.ended || !prompt || next.unlockAtMs !== null || action.promptIndex !== next.promptIndex) return next;
  const book = action.type === "take" ? next.shelves[action.shelf] : null;
  if (action.type === "take" && (!book || book.key !== action.bookKey)) return next;
  if (action.type === "pass" && !next.passAvailable) return next;
  const choice = { word: prompt, promptIndex: next.promptIndex, startedAtMs: atMs };
  if (action.type === "pass" || book?.meaningKey !== prompt.meaningKey) {
    const untilMs = atMs + LIBRARY_MISS_MS;
    const reveal = { ...choice, untilMs, correctShelf: next.shelves.findIndex((candidate) => candidate?.key === prompt.key) };
    return {
      ...next,
      unlockAtMs: untilMs,
      flames: next.flames - Number(action.type === "take"),
      passAvailable: next.passAvailable && action.type !== "pass",
      streak: 0,
      reviewKeys: new Set(next.reviewKeys).add(prompt.key),
      feedback: action.type === "pass" ? { ...reveal, kind: "passed" } : { ...reveal, kind: "wrong", shelf: action.shelf },
    };
  }
  const warded = libraryRouteBlocked(next.seed, action.shelf, atMs);
  const star = next.streak + 1 === STAR_STREAK;
  const restored = star && next.flames < LIBRARY_MAX_FLAMES;
  const trip = { shelf: action.shelf, promptIndex: next.promptIndex, startedAtMs: atMs, warded, star, restored };
  return {
    ...next,
    unlockAtMs: atMs + LIBRARY_INPUT_MS,
    delivered: next.delivered + 1,
    warded: next.warded + Number(warded),
    correctAnswers: next.correctAnswers + 1,
    stars: next.stars + Number(star),
    streak: star ? 0 : next.streak + 1,
    flames: next.flames + Number(restored),
    trips: [...next.trips, trip],
    feedback: { ...choice, kind: "delivered", untilMs: atMs + 1150, point: true, warded, star, restored },
  };
}

export function libraryCollected(state: LibraryState, atMs = state.elapsedMs) {
  const now = state.ended ? state.elapsedMs : Math.min(state.durationMs, atMs);
  return state.delivered - state.trips.filter((trip) => now < trip.startedAtMs + LIBRARY_STAMP_MS).length;
}

export function libraryVisualTrips(state: LibraryState, atMs = state.elapsedMs) {
  const now = state.ended ? state.elapsedMs : Math.min(state.durationMs, atMs);
  return state.trips.flatMap((trip) => {
    const elapsedMs = Math.max(0, now - trip.startedAtMs);
    return elapsedMs < LIBRARY_TRIP_MS ? [{ id: trip.promptIndex, shelf: trip.shelf, elapsedMs, warded: trip.warded, star: trip.star, restored: trip.restored }] : [];
  });
}

export function libraryResult(state: LibraryState, durationMs = state.elapsedMs): ArcadeRoundResult {
  const missed = state.prompts.filter((word) => state.reviewKeys.has(word.key)).slice(0, 3)
    .map((word) => ({ term: word.term, meaning: word.translation }));
  const endings = {
    complete: state.delivered === state.prompts.length ? "ช่วยหนังสือครบทุกเล่ม!" : "จบชั้นหนังสือแล้ว",
    empty: "ไม่มีหนังสือให้เลือก", time: "หมดเวลา", stopped: "ครูจบรอบ", dark: "โคมดับแล้ว",
  };
  return {
    correctAnswers: state.correctAnswers,
    totalAttempts: state.prompts.length,
    durationMs: state.ended ? state.elapsedMs : Math.min(state.durationMs, Math.max(0, durationMs)),
    recap: [
      ...(state.endReason ? [{ label: LIBRARY_OUTCOME_LABEL, value: endings[state.endReason] }] : []),
      { label: "หนังสือที่ส่ง", value: `${state.delivered} / ${state.prompts.length}` },
      { label: "ดาวที่จุดได้", value: String(state.stars) },
      { label: "ไฟที่เหลือ", value: `${state.flames}/${LIBRARY_MAX_FLAMES}` },
      { label: "กางโล่ผ่านผี", value: `${state.warded} ครั้ง` },
    ],
    ...(missed.length > 0 ? { review: { heading: "คำศัพท์ที่ควรทบทวน", missed } } : {}),
  };
}
