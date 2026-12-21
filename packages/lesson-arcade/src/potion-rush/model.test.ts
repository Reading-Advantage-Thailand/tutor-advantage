import { describe, expect, it } from "vitest";
import { nextPotionWord, potionOptions, potionResult, preparePotion, reducePotion, REAGENTS, type PotionState } from "./model";

const items = [{ term: "We started a long journey." }, { term: "Go go home!" }];

function drop(state: PotionState, id = nextPotionWord(state)!, at = state.elapsed + 10) {
  return reducePotion(state, { type: "word", id, orderId: state.order!.id, at });
}

function action(state: PotionState, type: "serve" | "dump", at = state.elapsed + 10) {
  return reducePotion(state, { type, at, orderId: state.order!.id });
}

function fill(state: PotionState) {
  for (let index = state.position; index < state.order!.words.length; index++) state = drop(state);
  return state;
}

function spoil(state: PotionState) {
  return drop(state, potionOptions(state).find(({ id }) => id !== nextPotionWord(state))!.id);
}

describe("Potion Rush conveyor", () => {
  it("mixes word ingredients into one cauldron, including a one-word order", () => {
    const start = preparePotion([{ term: "Go!" }], 12, 0);
    expect(potionOptions(start)).toHaveLength(2);
    const ingredient = potionOptions(start).find(({ id }) => id === nextPotionWord(start))!;
    expect(ingredient.label).toBe("Go");
    expect(REAGENTS).toContain(ingredient.reagent);
    expect(action(start, "serve").served).toBe(0);

    const ready = drop(start, ingredient.id);
    expect(ready).toMatchObject({ phase: "ready", position: 1, creditedWords: 1, completedSentences: 1,
      ingredients: [ingredient.reagent], served: 0, serviceMs: null, feedback: { kind: "ready", key: ingredient.id } });
    expect(potionOptions(ready)).toEqual([]);
    expect(drop(ready, ingredient.id).creditedWords).toBe(1);
    const served = action(ready, "serve", 1_000);
    expect(served).toMatchObject({ phase: "served", served: 1, serviceMs: 1_000 });
    expect(action(served, "serve")).toMatchObject({ served: 1, serviceMs: 1_000 });
    expect(reducePotion(served, { type: "tick", at: 1_759 }).phase).toBe("served");
    expect(reducePotion(served, { type: "tick", at: 1_760 })).toMatchObject({
      order: { id: 1, customer: 1 }, phase: "words", position: 0, ingredients: [], served: 1, serviceMs: 1_000,
    });
  });

  it("holds a spoiled brew for dumping and keeps already credited positions on the ticket", () => {
    const start = preparePotion([{ term: "Go go home!" }], 2, 0);
    const staleFirst = nextPotionWord(start)!;
    const first = drop(start);
    const second = drop(first);
    expect(second.position).toBe(2);
    expect(staleFirst).not.toBe(nextPotionWord(first));
    const thirdId = nextPotionWord(second)!;
    const spoiled = spoil(second);
    expect(spoiled).toMatchObject({ phase: "spoiled", position: 2, creditedWords: 2, served: 0,
      feedback: { kind: "wrong-word" } });
    expect(spoiled.ingredients).toHaveLength(3);
    expect(action(spoiled, "serve").served).toBe(0);
    expect(drop(spoiled, thirdId).phase).toBe("spoiled");

    const retry = action(spoiled, "dump");
    expect(retry).toMatchObject({ phase: "words", order: { id: 0, attempt: 1 }, position: 0,
      ingredients: [], creditedWords: 2, startedAt: start.startedAt });
    expect(drop(retry, staleFirst).position).toBe(0);
    expect(drop(drop(retry)).creditedWords).toBe(2);
    const served = action(fill(retry), "serve");
    expect(served).toMatchObject({ phase: "served", served: 1, position: 3, creditedWords: 3, completedSentences: 1 });
  });

  it("keeps a 10-point Lesson cap while handing out more potions after the cap", () => {
    let state = preparePotion(items, 12, 0);
    for (let order = 0; order < 4; order++) {
      if (order) state = reducePotion(state, { type: "tick", at: state.serviceMs! + 760 });
      state = action(fill(state), "serve");
    }
    expect(state.creditedWords).toBe(16);
    expect(potionResult(state, 60_000)).toMatchObject({
      correctAnswers: 10, totalAttempts: 10, durationMs: 60_000,
      potionRush: { served: 4, serviceMs: state.elapsed },
      recap: expect.arrayContaining([{ label: "ประโยคที่เรียงเสร็จ", value: "4" }]),
    });
  });

  it("keeps the next required word on a deterministic belt and clamps long-order patience", () => {
    const term = Array.from({ length: 32 }, () => "go").join(" ");
    let state = preparePotion([{ term }], 1350, 0);
    expect(state).toEqual(preparePotion([{ term }], 1350, 0));
    expect(state.order!.duration).toBe(30_000);
    const ids = new Set<string>();
    for (let i = 0; i < 32; i++) {
      const options = potionOptions(state);
      expect(new Set(options.map(({ label }) => label.toLowerCase())).size).toBe(options.length);
      const id = nextPotionWord(state)!;
      ids.add(id);
      state = drop(state, id);
    }
    expect(ids.size).toBe(32);
    expect(state).toMatchObject({ position: 32, phase: "ready", creditedWords: 32 });
  });

  it("expires before a handoff at the deadline and carries the earned words to the next customer", () => {
    const start = preparePotion([{ term: "Go" }], 12, 0);
    const ready = fill(start);
    const next = action(ready, "serve", start.order!.duration);
    expect(next).toMatchObject({ order: { id: 1 }, position: 0, creditedWords: 1, served: 0, feedback: { kind: "timeout" } });
    const stale = reducePotion(next, { type: "word", orderId: 0, id: nextPotionWord(next)!, at: next.elapsed + 10 });
    expect(stale.position).toBe(0);
    expect(action(ready, "serve", start.order!.duration - 1).served).toBe(1);
    expect(action(next, "serve", start.order!.duration - 1)).toBe(next);
  });

  it("keeps customer and scoring state deterministic through frame stalls and empty lessons", () => {
    const start = preparePotion(items, 3, 0);
    let frequent = start;
    for (let at = 500; at <= 60_000; at += 500) frequent = reducePotion(frequent, { type: "tick", at });
    expect(reducePotion(start, { type: "tick", at: 60_000 })).toEqual(frequent);
    const empty = preparePotion([{ term: " — " }], 2, 0);
    expect(empty.order).toBeNull();
    expect(reducePotion(empty, { type: "tick", at: 60_000 })).toBe(empty);
  });
});
