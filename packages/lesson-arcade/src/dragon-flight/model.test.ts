import { describe, expect, it } from "vitest";
import { getArcadeRoundDuration } from "../contracts";
import {
  createDragonFlight, dragonChoices, dragonFinale, dragonGateDuration, dragonQuestion, dragonResult,
  FIRST_GATE_MS, GATE_FLIGHT_MS, GATE_MS, stepDragonFlight, type DragonState,
} from "./model";

const items = [
  { term: "hill", thaiTranslation: "เนินเขา" }, { term: "bridge", thaiTranslation: "สะพาน" },
  { term: "breeze", thaiTranslation: "ลม" }, { term: "wind", thaiTranslation: " ลม " },
];

const correctSide = (state: DragonState) => dragonChoices(state)[0]?.correct ? 0 : 1;

function enterGate(state: DragonState, correct: boolean, elapsedMs: number) {
  const correctGate = correctSide(state);
  return stepDragonFlight(state, { type: "gate", side: correct ? correctGate : correctGate === 0 ? 1 : 0, gateId: state.cursor }, elapsedMs);
}

describe("dragon flight", () => {
  it("takes two distinct meanings from the active lesson and brings a companion on a correct pass", () => {
    let state = createDragonFlight(items, 66, 20_000);
    const choices = dragonChoices(state);
    expect(choices).toHaveLength(2);
    expect(choices.every(({ label }) => items.some((item) => item.thaiTranslation.trim() === label))).toBe(true);
    expect(choices.find(({ correct }) => correct)?.label).toBe(dragonQuestion(state)?.meaning);
    state = enterGate(state, true, 800);
    expect(state).toMatchObject({ phase: "flight", chosenSide: correctSide(state), flightStartedAtMs: 800, points: 1, rescued: [0], joined: true, outcome: "correct" });
  });

  it("allows the full bonus on the first gate while preserving the standard gate and flight lengths", () => {
    const first = createDragonFlight(items, 66, getArcadeRoundDuration("dragon-flight", items.length));
    expect(first.transitionAtMs).toBe(6_050);
    expect(dragonGateDuration(first)).toBe(6_050);

    const lastMoment = 6_049;
    const flight = enterGate(first, true, lastMoment);
    expect(flight).toMatchObject({ phase: "flight", points: 1, flightStartedAtMs: lastMoment });
    expect(flight.transitionAtMs - lastMoment).toBe(850);

    const next = stepDragonFlight(flight, { type: "tick" }, flight.transitionAtMs);
    expect(next).toMatchObject({ cursor: 1, phase: "gate" });
    expect(dragonGateDuration(next)).toBe(4_050);
    expect(next.transitionAtMs - next.elapsedMs).toBe(4_050);
    expect(enterGate(next, true, next.elapsedMs + GATE_MS)).toMatchObject({ outcome: "late", points: 1 });
  });

  it("closes the first gate at the actual deadline and rejects inputs addressed to a prior gate", () => {
    const first = createDragonFlight(items, 66, getArcadeRoundDuration("dragon-flight", items.length));
    const missed = enterGate(first, true, FIRST_GATE_MS);
    expect(missed).toMatchObject({ phase: "flight", chosenSide: null, points: 0, rescued: [], joined: false, outcome: "late" });
    const next = stepDragonFlight(missed, { type: "tick" }, missed.transitionAtMs);
    const stale = stepDragonFlight(next, { type: "gate", side: correctSide(next), gateId: first.cursor }, next.elapsedMs + 1);
    expect(stale).toMatchObject({ cursor: 1, phase: "gate", points: 0, outcome: null });
  });

  it("keeps a chosen route locked and deals the next portal automatically after flight", () => {
    const first = createDragonFlight(items, 66, 20_000);
    const flight = enterGate(first, true, 800);
    const extraTap = enterGate(flight, false, 900);
    expect(extraTap).toMatchObject({ chosenSide: flight.chosenSide, points: 1, rescued: [0] });
    expect(stepDragonFlight(extraTap, { type: "tick" }, 800 + GATE_FLIGHT_MS)).toMatchObject({ cursor: 1, phase: "gate", chosenSide: null, points: 1, rescued: [0] });
  });

  it("captures the launch lean only for the accepted input and clears it at the next gate", () => {
    const first = createDragonFlight(items, 66, 20_000);
    const action = { type: "gate" as const, side: correctSide(first), gateId: 0, launchStrength: 0.72 };
    const flight = stepDragonFlight(first, action, 800);
    expect(flight.launchStrength).toBe(0.72);
    expect(stepDragonFlight(flight, { ...action, launchStrength: 0.1 }, 900).launchStrength).toBe(0.72);
    expect(stepDragonFlight(flight, { type: "tick" }, flight.transitionAtMs).launchStrength).toBe(0);
    expect(stepDragonFlight(first, action, FIRST_GATE_MS)).toMatchObject({ outcome: "late", launchStrength: 0 });
  });

  it.each([2, 3, 6, 10, 15])("balances ten gates across %i eligible terms with no consecutive duplicate", (count) => {
    const lesson = Array.from({ length: count }, (_, index) => ({ term: "term " + index, translation: "คำ " + index }));
    for (const seed of [0, 13, 371, 4353]) {
      const { questions } = createDragonFlight(lesson, seed, 52_000);
      expect(questions).toHaveLength(10);
      expect(createDragonFlight(lesson, seed, 52_000).questions).toEqual(questions);
      const terms = questions.map(({ item }) => item.term);
      expect(terms.every((term, index) => term !== terms[index - 1])).toBe(true);
      const eligibleCount = Math.min(10, count);
      expect(new Set(terms.slice(0, eligibleCount)).size).toBe(eligibleCount);
      for (const term of new Set(terms)) {
        const appearances = terms.filter((candidate) => candidate === term).length;
        expect(appearances).toBeGreaterThanOrEqual(Math.floor(10 / eligibleCount));
        expect(appearances).toBeLessThanOrEqual(Math.ceil(10 / eligibleCount));
      }
    }
  });

  it("does not generate false alternatives from a lesson with no distinct choice", () => {
    for (const lesson of [[], [items[0]], items.slice(2)]) {
      const state = createDragonFlight(lesson, 21, 52_000);
      expect(state.phase).toBe("boss");
      expect(state.questions).toHaveLength(0);
      expect(dragonResult(state, 0)).toMatchObject({ correctAnswers: 0, totalAttempts: 0 });
    }
  });

  it("scores all ten gates of a six-word lesson and goes straight to the storm after gate ten", () => {
    const lesson = [...items, { term: "sun", thaiTranslation: "พระอาทิตย์" }, { term: "moon", thaiTranslation: "พระจันทร์" }];
    let state = createDragonFlight(lesson, 371, getArcadeRoundDuration("dragon-flight"));
    for (let gate = 0; gate < 10; gate++) {
      expect(state).toMatchObject({ phase: "gate", cursor: gate });
      const flight = enterGate(state, true, state.elapsedMs + 10);
      expect(flight).toMatchObject({ points: gate + 1, joined: true });
      expect(enterGate(flight, true, flight.transitionAtMs - 1).rescued).toHaveLength(gate + 1);
      state = stepDragonFlight(flight, { type: "tick" }, flight.transitionAtMs);
    }
    expect(state).toMatchObject({ phase: "boss", cursor: 9, points: 10 });
    expect(stepDragonFlight(state, { type: "gate", side: 0, gateId: 10 }, state.elapsedMs + 100)).toBe(state);
    expect(dragonResult(state, state.elapsedMs)).toMatchObject({
      correctAnswers: 10, totalAttempts: 10, recap: [{ value: "10/10" }, { value: "สลายแล้ว" }],
    });
  });

  it("counts wrong and timed-out gates toward the ten and lists repeated mistakes only once", () => {
    let state = createDragonFlight(items.slice(0, 2), 371, 52_000);
    const missedWord = dragonQuestion(state).item.term;
    for (let gate = 0; gate < 10; gate++) {
      const flight = gate === 0
        ? stepDragonFlight(state, { type: "tick" }, state.transitionAtMs)
        : enterGate(state, gate !== 2, state.elapsedMs + 10);
      state = stepDragonFlight(flight, { type: "tick" }, flight.transitionAtMs);
    }
    expect(state).toMatchObject({ phase: "boss", points: 8 });
    expect(state.rescued).toHaveLength(8);
    expect(dragonResult(state, state.elapsedMs).review?.missed.map(({ term }) => term)).toEqual([missedWord]);
  });

  it("gives ten gates enough time even when every gate times out and ticks arrive late", () => {
    let state = createDragonFlight(items, 13, 52_000);
    for (let gate = 0; gate < 10; gate++) {
      expect(state).toMatchObject({ phase: "gate", cursor: gate });
      state = stepDragonFlight(state, { type: "tick" }, state.transitionAtMs + 140);
      expect(state.outcome).toBe("late");
      state = stepDragonFlight(state, { type: "tick" }, state.transitionAtMs + 140);
    }
    expect(state).toMatchObject({ phase: "boss", points: 0 });
    expect(state.elapsedMs).toBeLessThan(52_000);
  });

  it("keeps the active duration independent of the flock finale and rejects inputs at round end", () => {
    const durationMs = getArcadeRoundDuration("dragon-flight", items.length);
    const first = createDragonFlight(items, 66, durationMs);
    const boss = enterGate(first, true, durationMs);
    expect(boss).toMatchObject({ phase: "boss", elapsedMs: 52_000, points: 0, rescued: [] });
    expect(dragonResult(boss, durationMs)).toMatchObject({ durationMs: 52_000, outroMs: 3_200, correctAnswers: 0, totalAttempts: 10 });
  });

  it("returns from a suspended tab with one fresh gate and rejects the old tap", () => {
    const first = createDragonFlight(items, 66, 52_000);
    const resumed = enterGate(first, true, 28_000);
    expect(resumed).toMatchObject({ phase: "gate", cursor: 1, points: 0, transitionAtMs: 32_050 });
    expect(dragonResult(resumed, 28_000).review?.missed).toHaveLength(1);
    expect(enterGate(resumed, true, 28_100)).toMatchObject({ phase: "flight", points: 1 });
    expect(enterGate(resumed, true, 60_000)).toMatchObject({ phase: "boss", points: 0, elapsedMs: 52_000 });
  });

  it("reviews the missed gate without including words that were not shown", () => {
    const first = createDragonFlight(items, 66, 20_000);
    const state = enterGate(first, false, 850);
    expect(dragonResult(state, 850).review?.missed).toEqual([
      { term: dragonQuestion(first)?.item.term, meaning: dragonQuestion(first)?.meaning },
    ]);
  });

  it("resolves the barrier encounter with flock size without awarding extra vocabulary points", () => {
    const state = createDragonFlight(items, 21, 20_000);
    expect(dragonFinale(state)).toMatchObject({ remaining: 6, opened: false });
    const flock = { ...state, rescued: [0, 1, 2, 3, 4, 5], points: 6 };
    expect(dragonFinale(flock)).toMatchObject({ remaining: 0, opened: true });
    expect(dragonResult(flock, 20_000).correctAnswers).toBe(6);
  });
});
