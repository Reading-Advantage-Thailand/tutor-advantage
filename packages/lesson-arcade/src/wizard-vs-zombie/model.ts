import type { ArcadeItem, ArcadeRoundResult } from "../contracts";
import { dealVocabulary, type WordQuestion } from "./questions";

export const WIZARD_APPROACH_MS = 900;
export const WIZARD_FIRST_CHOICE_MS = 5_000;
export const WIZARD_CHOICE_MS = 4_200;
export const WIZARD_FEEDBACK_MS = 700;
export const WIZARD_FINALE_MS = 2_400;

const OBSTACLES = ["bridge", "cart", "vines"] as const;
export type WizardSide = 0 | 1;
export type WizardObstacle = (typeof OBSTACLES)[number];
export type WizardPhase = "approach" | "choice" | "feedback" | "finale" | "finished";
export type WizardEnd = "complete" | "caught" | "time" | "closed" | "empty";
export type WizardAction = { type: "tick" } | { type: "close" } |
  { type: "answer"; encounterId: number; side: WizardSide };

export type WizardState = {
  practice: boolean;
  deck: readonly WordQuestion[];
  /** Indices into deck. A miss moves the head to the tail; a hit removes it. */
  queue: readonly number[];
  missed: readonly number[];
  question: WordQuestion | null;
  encounterId: number;
  obstacle: WizardObstacle;
  phase: WizardPhase;
  startedAtMs: number;
  transitionAtMs: number;
  elapsedMs: number;
  /** Distance is in seconds of full-speed travel; the renderer chooses its units. */
  worldDistance: number;
  encounterDistance: number;
  distanceAtStart: number;
  previousGap: number;
  gap: number;
  runes: number;
  points: number;
  outcome: "correct" | "wrong" | "missed" | null;
  selectedSide: WizardSide | null;
  endReason: WizardEnd | null;
  /** The score is final at this instant even if its last animation is still playing. */
  finishedAtMs: number | null;
  outroEndsAtMs: number | null;
};

export function createWizardRound(
  items: readonly ArcadeItem[], seed: number,
  { practice = false, previousCrossing }: { practice?: boolean; previousCrossing?: WizardState } = {},
): WizardState {
  const questions = dealVocabulary(items, seed, 2);
  const deck = practice ? questions.slice(0, 1) : questions;
  const question = deck[0] ?? null;
  const startDistance = previousCrossing?.worldDistance ?? 0;
  return {
    practice, deck, queue: deck.map((_, index) => index), missed: [], question,
    encounterId: 1, obstacle: previousCrossing ? nextObstacle(previousCrossing.obstacle) : "bridge", phase: question ? "approach" : "finished",
    startedAtMs: 0, transitionAtMs: question ? WIZARD_APPROACH_MS : 0, elapsedMs: 0,
    worldDistance: startDistance, encounterDistance: startDistance, distanceAtStart: startDistance, previousGap: 3, gap: 3, runes: 0, points: 0,
    outcome: null, selectedSide: null, endReason: question ? null : "empty", finishedAtMs: question ? null : 0,
    outroEndsAtMs: question ? null : 0,
  };
}

function nextObstacle(obstacle: WizardObstacle): WizardObstacle {
  return OBSTACLES[(OBSTACLES.indexOf(obstacle) + 1) % OBSTACLES.length];
}

function speed(state: WizardState) {
  switch (state.phase) {
    case "approach": return 1;
    case "choice": return .25;
    case "feedback": return state.outcome === "correct" ? 1.2 : .33;
    default: return 0;
  }
}

function atTime(state: WizardState, at: number): WizardState {
  if (at === state.elapsedMs) return state;
  return { ...state, elapsedMs: at, worldDistance: state.distanceAtStart + speed(state) * (at - state.startedAtMs) / 1_000 };
}

function enter(state: WizardState, phase: WizardPhase, duration: number): WizardState {
  return {
    ...state, phase, startedAtMs: state.elapsedMs, transitionAtMs: state.elapsedMs + duration, distanceAtStart: state.worldDistance,
  };
}

/** Only called once for a choice window, on selection or expiry. */
function resolveChoice(state: WizardState, side: WizardSide | null): WizardState {
  const [word, ...pending] = state.queue;
  const correct = side !== null && state.question!.choices[side].correct;
  const firstTry = !state.missed.includes(word);
  const gap = correct ? Math.min(3, state.gap + 1) : Math.max(state.practice ? 1 : 0, state.gap - 1);
  const complete = correct && !pending.length;
  const caught = gap === 0;
  const hold = WIZARD_FEEDBACK_MS + (complete && !state.practice ? WIZARD_FINALE_MS : 0);
  const next = enter(state, caught ? "finished" : "feedback", WIZARD_FEEDBACK_MS);
  return {
    ...next, selectedSide: side, outcome: correct ? "correct" : side === null ? "missed" : "wrong",
    queue: correct ? pending : [...pending, word], missed: !correct && firstTry ? [...state.missed, word] : state.missed,
    previousGap: state.gap, gap, runes: state.runes + Number(correct),
    points: state.points + Number(correct && firstTry && !state.practice),
    endReason: complete ? "complete" : caught ? "caught" : null,
    finishedAtMs: complete || caught ? state.elapsedMs : null,
    outroEndsAtMs: complete || caught ? state.elapsedMs + hold : null,
  };
}

function advancePhase(state: WizardState): WizardState {
  if (state.phase === "approach") {
    const windowMs = state.encounterId === 1 ? WIZARD_FIRST_CHOICE_MS : WIZARD_CHOICE_MS;
    return enter(state, "choice", state.practice ? Infinity : windowMs);
  }
  if (state.phase === "choice") return resolveChoice(state, null);
  if (state.phase === "finale" || state.practice && state.endReason === "complete") return enter(state, "finished", 0);
  if (state.endReason === "complete") return enter(state, "finale", WIZARD_FINALE_MS);
  const encounterId = state.encounterId + 1;
  return {
    ...enter(state, "approach", WIZARD_APPROACH_MS),
    encounterId, obstacle: state.practice ? "bridge" : nextObstacle(state.obstacle),
    encounterDistance: state.worldDistance, question: state.deck[state.queue[0]],
    previousGap: state.gap, selectedSide: null, outcome: null,
  };
}

function advanceTo(state: WizardState, now: number, deadline: number): WizardState {
  let next = state;
  // Use scheduled instants, so a dropped frame cannot lengthen a choice window.
  while (next.phase !== "finished") {
    if (!next.endReason && deadline <= now && deadline <= next.transitionAtMs) {
      next = enter(atTime(next, deadline), "finished", WIZARD_FEEDBACK_MS);
      next = { ...next, previousGap: next.gap, endReason: "time", finishedAtMs: deadline, outroEndsAtMs: next.transitionAtMs };
      break;
    }
    if (now < next.transitionAtMs) return atTime(next, now);
    next = advancePhase(atTime(next, next.transitionAtMs));
  }
  return atTime(next, Math.min(now, next.outroEndsAtMs ?? next.elapsedMs));
}

export function stepWizard(state: WizardState, action: WizardAction, elapsedMs: number, durationMs = 60_000): WizardState {
  if (!Number.isFinite(elapsedMs)) return state;
  if (action.type === "close") {
    // A tutor can close a room between display frames. Freeze what the player actually earned.
    const at = Math.max(state.elapsedMs, elapsedMs);
    return {
      ...enter(atTime(state, at), "finished", 0),
      endReason: state.endReason ?? "closed", finishedAtMs: state.finishedAtMs ?? Math.max(0, elapsedMs), outroEndsAtMs: at,
    };
  }
  if (elapsedMs < state.elapsedMs) return state;
  const next = advanceTo(state, elapsedMs, state.practice ? Infinity : Math.max(0, durationMs));
  if (action.type !== "answer" || next.phase !== "choice" || next.encounterId !== action.encounterId) return next;
  return resolveChoice(next, action.side);
}

const endLabels: Record<WizardEnd, string> = {
  complete: "ร่ายคาถาสลายฝูงสำเร็จ", caught: "ถูกซอมบี้จับ", time: "หมดเวลา", closed: "ครูจบรอบ", empty: "คำศัพท์ไม่พอ",
};

export function wizardResult(state: WizardState, durationMs = state.finishedAtMs ?? state.elapsedMs): ArcadeRoundResult {
  const remaining = Math.max(0, (state.outroEndsAtMs ?? state.elapsedMs) - state.elapsedMs);
  return {
    correctAnswers: state.points, totalAttempts: state.deck.length,
    durationMs: Math.max(0, Math.min(durationMs, state.finishedAtMs ?? durationMs)),
    ...(remaining > 0 && !state.practice ? { outroMs: remaining } : {}),
    recap: [
      { label: "รูนในบทเวท", value: `${state.runes}/${state.deck.length}` },
      { label: "ผลการหนี", value: endLabels[state.endReason ?? "closed"] },
    ],
    review: {
      heading: "คำศัพท์ที่ควรทบทวน",
      missed: state.missed.slice(0, 3).map((index) => ({ term: state.deck[index].item.term, meaning: state.deck[index].meaning })),
    },
  };
}
