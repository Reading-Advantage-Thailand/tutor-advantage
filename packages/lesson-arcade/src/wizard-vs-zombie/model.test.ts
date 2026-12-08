import { describe, expect, it } from "vitest";
import {
  createWizardRound, stepWizard, wizardResult, WIZARD_APPROACH_MS, WIZARD_CHOICE_MS, WIZARD_FEEDBACK_MS,
  WIZARD_FINALE_MS, WIZARD_FIRST_CHOICE_MS, type WizardSide, type WizardState,
} from "./model";

const lesson = [
  ["cat", "แมว"], ["river", "แม่น้ำ"], ["tree", "ต้นไม้"], ["key", "กุญแจ"], ["fish", "ปลา"],
  ["hat", "หมวก"], ["fire", "ไฟ"], ["light", "แสง"], ["stone", "หิน"], ["rain", "ฝน"], ["sky", "ฟ้า"],
].map(([term, translation]) => ({ term, translation }));
const tick = (state: WizardState, at: number, durationMs?: number) => stepWizard(state, { type: "tick" }, at, durationMs);
function open(state: WizardState) {
  let next = state;
  if (next.phase === "feedback") next = tick(next, next.transitionAtMs);
  if (next.phase === "approach") next = tick(next, next.transitionAtMs);
  expect(next.phase).toBe("choice");
  return next;
}
function choose(state: WizardState, correct = true, at = state.elapsedMs) {
  const side = state.question!.choices.findIndex((choice) => choice.correct === correct) as WizardSide;
  return stepWizard(state, { type: "answer", encounterId: state.encounterId, side }, at);
}

describe("Wizard side-scrolling runner", () => {
  it("deals up to ten distinct Lesson words with two distinct meanings per obstacle", () => {
    const items = [...lesson, { term: "stream", translation: "แม่น้ำ" }, { term: "CAT", translation: "แมว" }];
    const { deck } = createWizardRound(items, 15);
    expect(deck).toHaveLength(10);
    expect(new Set(deck.map((word) => word.item.term.toLowerCase())).size).toBe(10);
    for (const { choices } of deck) {
      expect(new Set(choices.map((choice) => choice.label)).size).toBe(2);
      expect(choices.filter((choice) => choice.correct)).toHaveLength(1);
    }
    expect(createWizardRound(items, 15).deck).toEqual(deck);
    const empty = createWizardRound([{ term: "ocean", translation: "ทะเล" }, { term: "sea", translation: "ทะเล" }], 1);
    expect(empty).toMatchObject({ endReason: "empty", question: null, phase: "finished" });
    expect(wizardResult(empty)).toMatchObject({ correctAnswers: 0, totalAttempts: 0 });
  });

  it("keeps the gap steady while reading and advances scenery at one quarter speed", () => {
    const start = createWizardRound(lesson, 10);
    expect(start).toMatchObject({ phase: "approach", obstacle: "bridge", gap: 3 });
    expect(choose(start, true, 899).points).toBe(0);
    const read = open(start);
    expect(read.startedAtMs).toBe(WIZARD_APPROACH_MS);
    expect(read.transitionAtMs - read.startedAtMs).toBe(WIZARD_FIRST_CHOICE_MS);
    expect(read.worldDistance).toBeCloseTo(.9);
    const later = tick(read, read.elapsedMs + 1_000);
    expect(later.gap).toBe(read.gap);
    expect(later.worldDistance - read.worldDistance).toBeCloseTo(.25);
    const pass = choose(later);
    const next = open(pass);
    expect(next).toMatchObject({ obstacle: "cart", encounterId: 2 });
    expect(next.transitionAtMs - next.startedAtMs).toBe(WIZARD_CHOICE_MS);
    expect(next.encounterDistance).toBeCloseTo(later.worldDistance + WIZARD_FEEDBACK_MS / 1_000 * 1.2);
    expect(open(choose(next)).obstacle).toBe("vines");
  });

  it("keeps the same word throughout feedback then grants exactly one rune and first-attempt point", () => {
    const first = open(createWizardRound(lesson, 18));
    const pass = choose(first, true, first.elapsedMs + 65);
    expect(pass).toMatchObject({ question: first.question, outcome: "correct", phase: "feedback", runes: 1, points: 1 });
    const held = choose(pass, true, pass.transitionAtMs - 1);
    expect(held.question).toBe(first.question);
    expect(held.runes).toBe(1);
    const second = open(held);
    expect(second.question).not.toEqual(first.question);
    const stale = stepWizard(second, { type: "answer", encounterId: first.encounterId, side: 0 }, second.elapsedMs);
    expect(stale).toBe(second);
    expect(choose(second, true, second.elapsedMs - 1)).toBe(second);
  });

  it("queues a missed word behind pending words and recovers its rune without a first-try point", () => {
    const first = open(createWizardRound(lesson.slice(0, 6), 33));
    let round = choose(first, false);
    expect(round).toMatchObject({ outcome: "wrong", previousGap: 3, gap: 2, runes: 0, points: 0 });
    for (let i = 0; i < 5; i++) {
      const next = open(round);
      expect(next.question).not.toEqual(first.question);
      round = choose(next);
    }
    expect(round).toMatchObject({ gap: 3, runes: 5, points: 5 });
    const retry = open(round);
    expect(retry.question).toEqual(first.question);
    const win = choose(retry);
    expect(win).toMatchObject({ endReason: "complete", runes: 6, points: 5 });
    expect(wizardResult(win)).toMatchObject({
      correctAnswers: 5, totalAttempts: 6,
      review: { missed: [{ term: first.question!.item.term, meaning: first.question!.meaning }] },
      recap: [{ label: "รูนในบทเวท", value: "6/6" }, { label: "ผลการหนี", value: "ร่ายคาถาสลายฝูงสำเร็จ" }],
    });
  });

  it("awards ten first attempts, then holds the obstacle response before playing the spell finale", () => {
    let round = createWizardRound(lesson, 770);
    for (let i = 0; i < 10; i++) {
      const window = open(round);
      round = choose(window, true, window.transitionAtMs - 1);
    }
    const acceptedAt = round.elapsedMs;
    expect(acceptedAt + WIZARD_FEEDBACK_MS).toBeLessThan(60_000);
    expect(round).toMatchObject({ phase: "feedback", endReason: "complete", runes: 10, points: 10, finishedAtMs: acceptedAt });
    const celebration = tick(round, acceptedAt + WIZARD_FEEDBACK_MS);
    expect(celebration.phase).toBe("finale");
    expect(wizardResult(celebration)).toMatchObject({ correctAnswers: 10, totalAttempts: 10, durationMs: acceptedAt, outroMs: WIZARD_FINALE_MS });
    const finished = tick(celebration, acceptedAt + WIZARD_FEEDBACK_MS + WIZARD_FINALE_MS + 1);
    expect(finished.phase).toBe("finished");
    expect(wizardResult(finished).outroMs).toBeUndefined();
    expect(wizardResult(finished).durationMs).toBe(acceptedAt);
  });

  it("puts timed-out choices back into the queue and catches on the third consecutive miss", () => {
    const first = open(createWizardRound(lesson, 9));
    const missed = choose(first, true, first.transitionAtMs);
    expect(missed).toMatchObject({ phase: "feedback", outcome: "missed", selectedSide: null, gap: 2, points: 0 });
    const warning = choose(open(missed), false);
    expect(warning).toMatchObject({ gap: 1, previousGap: 2, endReason: null });
    const caught = choose(open(warning), false);
    expect(caught).toMatchObject({ phase: "finished", endReason: "caught", gap: 0, runes: 0 });
    expect(wizardResult(caught).review!.missed).toHaveLength(3);
    expect(tick(caught, 60_000).finishedAtMs).toBe(caught.elapsedMs);
  });

  it("makes class deadline precede any answer or obstacle timeout at the same timestamp", () => {
    const first = open(createWizardRound(lesson, 41));
    const action = { type: "answer", encounterId: first.encounterId, side: 0 } as const;
    const time = stepWizard(first, action, first.transitionAtMs, first.transitionAtMs);
    expect(time).toMatchObject({ phase: "finished", finishedAtMs: first.transitionAtMs, endReason: "time", gap: 3, points: 0, missed: [] });
    const accepted = choose(first, true, first.transitionAtMs - 1);
    const timeout = tick(accepted, first.transitionAtMs, first.transitionAtMs);
    expect(timeout).toMatchObject({ endReason: "time", runes: 1, points: 1 });
  });

  it("closes the class during a choice or the winning animation without extra decisions or result delay", () => {
    let state = createWizardRound(lesson.slice(0, 2), 5);
    const one = choose(open(state));
    const early = stepWizard(one, { type: "close" }, one.elapsedMs + 90);
    expect(early).toMatchObject({ endReason: "closed", phase: "finished", points: 1, missed: [] });
    expect(wizardResult(early).outroMs).toBeUndefined();
    expect(wizardResult(early).durationMs).toBe(one.elapsedMs + 90);
    expect(wizardResult(tick(early, 60_000))).toEqual(wizardResult(early));
    state = choose(open(one));
    const closedWin = stepWizard(state, { type: "close" }, state.elapsedMs + 300);
    expect(closedWin).toMatchObject({ endReason: "complete", runes: 2, points: 2 });
    expect(wizardResult(closedWin).outroMs).toBeUndefined();
    expect(wizardResult(closedWin).durationMs).toBe(state.elapsedMs);
  });

  it("handles delayed frames identically to many small ticks, even across multiple expiries", () => {
    const initial = createWizardRound(lesson, 111);
    for (const at of [1_001, 6_013, 12_710, 60_000]) {
      let frequent = initial;
      for (let ms = 19; ms < at; ms += 19) frequent = tick(frequent, ms);
      expect(tick(frequent, at)).toEqual(tick(initial, at));
    }
  });

  it("teaches one bridge without a deadline or score, retries misses and unlocks after its feedback", () => {
    let drill = open(createWizardRound(lesson, 94, { practice: true }));
    expect(drill.question!.choices).toHaveLength(2);
    expect(drill.deck).toHaveLength(1);
    expect(tick(drill, 90_000)).toMatchObject({ phase: "choice", endReason: null, gap: 3 });
    for (let i = 0; i < 4; i++) drill = open(choose(drill, false));
    expect(drill).toMatchObject({ obstacle: "bridge", gap: 1, endReason: null });
    const pass = choose(drill);
    expect(pass).toMatchObject({ points: 0, runes: 1, phase: "feedback", endReason: "complete" });
    expect(tick(pass, pass.transitionAtMs).phase).toBe("finished");
    expect(wizardResult(pass).outroMs).toBeUndefined();
  });
});
