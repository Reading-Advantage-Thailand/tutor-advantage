import { DRAGON_FIRST_GATE_BONUS_MS, DRAGON_GATE_COUNT, type ArcadeItem, type ArcadeRoundResult } from "../contracts";
import { dealVocabulary, type WordQuestion } from "../wizard-vs-zombie/questions";

export type GateSide = 0 | 1;
export type FlightOutcome = "correct" | "incorrect" | "late";
export const GATE_MS = 4_050;
export const FIRST_GATE_MS = GATE_MS + DRAGON_FIRST_GATE_BONUS_MS;
export const GATE_FLIGHT_MS = 850;
export const DRAGON_OUTRO_MS = 3_200;
const RESCUES_TO_OPEN_STORM = 6;

type DragonAction =
  | { type: "gate"; gateId: number; side: GateSide; launchStrength?: number }
  | { type: "tick" };

export type DragonState = {
  questions: readonly WordQuestion[];
  cursor: number;
  durationMs: number;
  elapsedMs: number;
  transitionAtMs: number;
  phase: "gate" | "flight" | "boss";
  outcome: FlightOutcome | null;
  joined: boolean;
  chosenSide: GateSide | null;
  launchStrength: number;
  flightStartedAtMs: number;
  points: number;
  rescued: readonly number[];
  missedWords: readonly WordQuestion[];
};

export function dragonGateDuration({ cursor }: Pick<DragonState, "cursor">) {
  return cursor === 0 ? FIRST_GATE_MS : GATE_MS;
}

function dealGates(items: readonly ArcadeItem[], seed: number) {
  const questions = dealVocabulary(items, seed, 2);
  if (!questions.length) return questions;
  // Deal each eligible term once before starting another shuffled pass.
  // A new pass also redraws the distractor and the correct side.
  for (let pass = 1; questions.length < DRAGON_GATE_COUNT; pass++) {
    const next = dealVocabulary(items, seed + pass, 2);
    if (next[0].item === questions[questions.length - 1].item) {
      [next[0], next[1]] = [next[1], next[0]];
    }
    questions.push(...next.slice(0, DRAGON_GATE_COUNT - questions.length));
  }
  return questions;
}

export function createDragonFlight(items: readonly ArcadeItem[], seed: number, durationMs: number): DragonState {
  const questions = dealGates(items, seed);
  return {
    questions,
    cursor: 0,
    durationMs,
    elapsedMs: 0,
    transitionAtMs: Math.min(durationMs, FIRST_GATE_MS),
    phase: questions.length > 0 ? "gate" : "boss",
    outcome: null,
    joined: false,
    chosenSide: null,
    launchStrength: 0,
    flightStartedAtMs: 0,
    points: 0,
    rescued: [],
    missedWords: [],
  };
}

export const dragonQuestion = (state: DragonState) => state.questions[state.cursor];

export function dragonChoices(state: DragonState) {
  return dragonQuestion(state)?.choices ?? [];
}

function flyThrough(state: DragonState, outcome: FlightOutcome, chosenSide: GateSide | null, launchStrength = 0): DragonState {
  const question = dragonQuestion(state);
  const rescues = outcome === "correct";
  const addMiss = !rescues && !state.missedWords.some(({ item }) => item === question.item);
  return {
    ...state,
    phase: "flight",
    outcome,
    joined: rescues,
    chosenSide,
    launchStrength,
    flightStartedAtMs: state.elapsedMs,
    transitionAtMs: Math.min(state.durationMs, state.elapsedMs + GATE_FLIGHT_MS),
    points: state.points + Number(rescues),
    rescued: rescues ? [...state.rescued, state.cursor] : state.rescued,
    missedWords: addMiss ? [...state.missedWords, question] : state.missedWords,
  };
}

function nextGate(state: DragonState): DragonState {
  const cursor = state.cursor + 1;
  // Keep the last pose available as the storm scene starts.
  if (cursor >= state.questions.length) return { ...state, phase: "boss" };
  return {
    ...state,
    phase: "gate",
    cursor,
    outcome: null,
    joined: false,
    chosenSide: null,
    launchStrength: 0,
    transitionAtMs: Math.min(state.durationMs, state.elapsedMs + GATE_MS),
  };
}

export function stepDragonFlight(state: DragonState, action: DragonAction, elapsedMs: number): DragonState {
  if (state.phase === "boss") return state;
  const now = Math.max(state.elapsedMs, elapsedMs);
  const timed = { ...state, elapsedMs: now };
  if (now >= state.durationMs) return { ...timed, phase: "boss", elapsedMs: state.durationMs };
  // Crossing the deadline resolves the old segment before taking any input.
  if (now >= state.transitionAtMs) {
    const flight = state.phase === "gate"
      ? flyThrough({ ...state, elapsedMs: state.transitionAtMs }, "late", null)
      : state;
    if (now < flight.transitionAtMs) return { ...flight, elapsedMs: now };
    // Keep normal polling jitter out of the ten-gate budget. A suspended
    // tab may have missed an entire reading window: open one fresh gate
    // when it returns instead of expiring questions the player never saw.
    const openedAt = now >= flight.transitionAtMs + GATE_MS ? now : flight.transitionAtMs;
    return { ...nextGate({ ...flight, elapsedMs: openedAt }), elapsedMs: now };
  }
  if (action.type === "tick" || action.gateId !== state.cursor) return timed;
  if (action.type === "gate" && state.phase === "gate") {
    const choice = dragonChoices(timed)[action.side];
    if (choice) return flyThrough(timed, choice.correct ? "correct" : "incorrect", action.side, action.launchStrength);
  }
  return timed;
}

export function dragonResult(state: DragonState, durationMs: number): ArcadeRoundResult {
  const finale = dragonFinale(state);
  return {
    correctAnswers: state.points,
    totalAttempts: state.questions.length,
    durationMs,
    outroMs: DRAGON_OUTRO_MS,
    recap: [
      { label: "มังกรที่ช่วยได้", value: `${state.rescued.length}/${state.questions.length}` },
      { label: "ม่านพายุ", value: finale.opened ? "สลายแล้ว" : "ยังไม่สลาย" },
    ],
    review: { heading: "คำศัพท์ที่ควรทบทวน", missed: state.missedWords.map(({ item, meaning }) => ({ term: item.term, meaning })) },
  };
}

export function dragonFinale(state: DragonState) {
  const barrier = 1 + RESCUES_TO_OPEN_STORM;
  const force = 1 + state.rescued.length;
  return { barrier, force, remaining: Math.max(0, barrier - force), opened: force >= barrier };
}
