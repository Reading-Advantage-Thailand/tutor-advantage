import { describe, expect, it } from "vitest";
import { createLibrary, libraryCollected, libraryGhost, libraryResult, libraryRouteBlocked, libraryVisualTrips, reduceLibrary, LIBRARY_INPUT_MS, LIBRARY_MISS_MS, LIBRARY_STAMP_MS, LIBRARY_TRIP_MS, type LibraryState } from "./model";

const words = [
  { term: "idiom", thaiTranslation: "สำนวน" },
  { term: "expression", translation: "สำนวน!" },
  { term: "lantern", translation: "โคมไฟ" },
  { term: "path", translation: "เส้นทาง" },
];

function correctShelf(state: LibraryState) {
  return state.shelves.findIndex((book) => book?.key === state.prompts[state.promptIndex]?.key);
}

function take(state: LibraryState, shelf: number, atMs: number) {
  return reduceLibrary(state, { type: "take", shelf, bookKey: state.shelves[shelf]!.key, promptIndex: state.promptIndex, atMs });
}

const tick = (state: LibraryState, atMs: number) => reduceLibrary(state, { type: "tick", atMs });
const pass = (state: LibraryState, atMs = state.elapsedMs, promptIndex = state.promptIndex) =>
  reduceLibrary(state, { type: "pass", promptIndex, atMs });
const next = (state: LibraryState) => tick(state, state.unlockAtMs!);
function miss(state: LibraryState, atMs = state.elapsedMs) {
  const wrong = state.shelves.findIndex((book, shelf) => book && shelf !== correctShelf(state));
  return take(state, wrong, atMs);
}
const tenBooks = Array.from({ length: 10 }, (_, i) => ({ term: "word " + i, translation: "คำ " + i }));

describe("Enchanted Library round", () => {
  it("deals the same three shelves for a seed without visually equivalent decoys", () => {
    const state = createLibrary(words, 59);
    expect(createLibrary(words, 59).shelves).toEqual(state.shelves);
    expect(state.prompts).toHaveLength(4);
    expect(state.shelves).toHaveLength(3);
    expect(new Set(state.shelves.map((book) => book?.meaningKey)).size).toBe(3);
    expect(correctShelf(state)).toBeGreaterThanOrEqual(0);
    expect(createLibrary(words.slice(0, 3), 20).shelves.filter(Boolean)).toHaveLength(2);
  });

  it("spends one flame on a miss, locks the revealed pair for 1200ms and then deals a different word", () => {
    const initial = createLibrary(words, 11);
    const first = correctShelf(initial);
    const wrongShelf = initial.shelves.findIndex((book, shelf) => book && shelf !== first);
    const wrong = take(initial, wrongShelf, 100);
    expect(wrong).toMatchObject({ flames: 2, delivered: 0, correctAnswers: 0, trips: [], unlockAtMs: 1300,
      feedback: { kind: "wrong", shelf: wrongShelf, correctShelf: first, word: initial.prompts[0] } });
    let spam = wrong;
    for (const shelf of [wrongShelf, first, first]) spam = take(spam, shelf, 100);
    expect(spam).toBe(wrong);
    expect(take(wrong, first, 1299)).toMatchObject({ flames: 2, promptIndex: 0, delivered: 0 });
    const following = take(wrong, first, 1300);
    expect(following).toMatchObject({ flames: 2, promptIndex: 1, delivered: 0, unlockAtMs: null, feedback: null });
    expect(following.prompts[1].key).not.toBe(initial.prompts[0].key);
    const scored = take(following, correctShelf(following), 1400);
    expect(scored.correctAnswers).toBe(1);
    expect(libraryResult(scored, 1200)).toMatchObject({ correctAnswers: 1, totalAttempts: 4, durationMs: 1200 });
    expect(libraryResult(scored, 1200).review?.missed).toEqual([{
      term: initial.prompts[0].term, meaning: initial.prompts[0].translation,
    }]);
    expect(libraryResult(initial, 1200).review).toBeUndefined();
  });

  it("opens the next question before the old book stamps and rejects stale rapid repeats", () => {
    const first = createLibrary(words, 11);
    const shelf = correctShelf(first);
    const started = take(first, shelf, 150);
    const nextAt = 150 + LIBRARY_INPUT_MS;
    expect(LIBRARY_INPUT_MS).toBeLessThanOrEqual(450);
    expect(LIBRARY_INPUT_MS).toBeLessThan(LIBRARY_STAMP_MS);
    const next = take(started, shelf, nextAt);
    expect(next).toMatchObject({ delivered: 1, promptIndex: 1, trips: started.trips });
    const second = take(next, correctShelf(next), nextAt + 1);
    expect(second).toMatchObject({ delivered: 2, correctAnswers: 2 });
    expect(second.trips).toHaveLength(2);
    expect(reduceLibrary(second, { type: "tick", atMs: 150 + LIBRARY_TRIP_MS }).trips).toEqual(second.trips.slice(1));
  });

  it("automatically wards a correct trip if the shelf is haunted by pickup time", () => {
    const initial = createLibrary(words, 14);
    const shelf = correctShelf(initial);
    const sweep = (shelf + 3 - libraryGhost(initial.seed, 0).shelf) % 3;
    const departure = sweep * 6000 + 3930;
    expect(libraryGhost(initial.seed, departure)).toMatchObject({ shelf, phase: "warning" });
    expect(libraryRouteBlocked(initial.seed, shelf, departure)).toBe(true);
    expect(libraryRouteBlocked(initial.seed, (shelf + 1) % 3, departure)).toBe(false);
    const warded = take(initial, shelf, departure);
    expect(warded.reviewKeys.size).toBe(0);
    expect(warded.trips[0]?.warded).toBe(true);
    expect(warded.warded).toBe(1);
    expect(warded.correctAnswers).toBe(1);
  });

  it("caps the prompt count at ten without adding words to a small pool", () => {
    const many = Array.from({ length: 14 }, (_, index) => ({
      term: `term ${index}`, translation: `ความหมาย ${index}`,
    }));
    expect(createLibrary(many, 1).prompts).toHaveLength(10);
    expect(createLibrary([], 1).shelves).toEqual([null, null, null]);
    expect(createLibrary(words.slice(0, 1), 1)).toMatchObject({ ended: true, prompts: [], shelves: [null, null, null] });
  });

  it("requires two authentic meanings and never scores a copy of the English prompt", () => {
    const empty = createLibrary([...words.slice(0, 2), { term: " Sky ", translation: "sky!" }], 3);
    expect(empty.ended).toBe(true);
    expect(libraryResult(empty)).toMatchObject({ correctAnswers: 0, totalAttempts: 0 });
    const real = createLibrary([
      { term: "Fog", translation: "fog.", definition: "หมอก" },
      { term: "Moon", translation: "จันทร์" }, { term: "Fog", translation: "หมอก" },
    ], 3);
    expect(real.prompts).toHaveLength(2);
    expect(real.shelves.filter(Boolean).map((book) => book?.translation).sort()).toEqual(["จันทร์", "หมอก"].sort());
  });

  it("keeps individual confirmed flights and counts each stamp once across overlapping prompts", () => {
    const start = createLibrary(words, 3);
    const first = take(start, correctShelf(start), 0);
    const next = reduceLibrary(first, { type: "tick", atMs: LIBRARY_INPUT_MS });
    const second = take(next, correctShelf(next), LIBRARY_INPUT_MS);
    const atStamp = reduceLibrary(second, { type: "tick", atMs: LIBRARY_STAMP_MS });
    expect(libraryVisualTrips(atStamp)).toEqual([
      { id: 0, shelf: correctShelf(start), elapsedMs: LIBRARY_STAMP_MS, warded: false, star: false, restored: false },
      { id: 1, shelf: correctShelf(next), elapsedMs: LIBRARY_STAMP_MS - LIBRARY_INPUT_MS, warded: false, star: false, restored: false },
    ]);
    expect(libraryCollected(atStamp)).toBe(1);
    const settled = reduceLibrary(second, { type: "tick", atMs: LIBRARY_TRIP_MS + LIBRARY_INPUT_MS });
    expect(libraryVisualTrips(settled)).toEqual([]);
    expect(libraryCollected(settled)).toBe(2);
    expect(reduceLibrary(atStamp, { type: "tick", atMs: settled.elapsedMs })).toEqual(settled);
  });

  it("rejects late, stale and invalid taps and freezes the accepted result when a teacher stops", () => {
    const start = createLibrary(words, 8, 1_000);
    const at = (time: number) => take(start, correctShelf(start), time);
    for (const invalid of [NaN, Infinity, -1]) expect(at(invalid)).toBe(start);
    expect(at(1_000)).toMatchObject({ ended: true, elapsedMs: 1_000, delivered: 0 });
    const last = at(999);
    expect(take(last, correctShelf(last), 998)).toBe(last);
    expect(at(1_250)).toMatchObject({ ended: true, delivered: 0 });
    const expired = reduceLibrary(last, { type: "tick", atMs: 1_250 });
    expect(expired).toMatchObject({ elapsedMs: 1_000, ended: true, delivered: 1, correctAnswers: 1 });
    const stopped = reduceLibrary(last, { type: "finish", atMs: 900 });
    expect(libraryResult(stopped)).toMatchObject({ correctAnswers: 1, durationMs: 999 });
    expect(reduceLibrary(stopped, { type: "finish", atMs: 1_200 })).toBe(stopped);
    expect(take(stopped, correctShelf(stopped), 1_000)).toBe(stopped);
    expect(libraryCollected(stopped, 2_000)).toBe(0);
  });

  it("finishes ten perfect prompts once the final book lands, even if the finishing tick is late", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ term: "word " + i, translation: "คำ " + i }));
    let state = createLibrary(many, 7);
    for (let i = 0; i < 10; i++) {
      state = reduceLibrary(state, { type: "tick", atMs: i * LIBRARY_INPUT_MS });
      state = take(state, correctShelf(state), state.elapsedMs);
    }
    const finishes = state.elapsedMs + LIBRARY_TRIP_MS;
    expect(reduceLibrary(state, { type: "tick", atMs: finishes - 1 }).ended).toBe(false);
    const final = reduceLibrary(state, { type: "tick", atMs: 60_000 });
    expect(libraryResult(final)).toMatchObject({ correctAnswers: 10, totalAttempts: 10, durationMs: finishes });
    expect(final).toMatchObject({ delivered: 10, ended: true, endReason: "complete", trips: [], stars: 3, streak: 1, flames: 3 });
    expect(libraryResult(final).recap).toContainEqual({ label: "ผลการกู้หนังสือ", value: "ช่วยหนังสือครบทุกเล่ม!" });
    expect(libraryCollected(final)).toBe(10);
    expect(libraryResult(final).review).toBeUndefined();
  });

  it("shows the final correction before the third unrecovered miss ends a round", () => {
    let state = createLibrary(words, 9);
    const missed = [];
    for (let i = 0; i < 3; i++) {
      state = miss(tick(state, i * LIBRARY_MISS_MS));
      missed.push({ term: state.prompts[i].term, meaning: state.prompts[i].translation });
    }
    expect(tick(state, 3599)).toMatchObject({ flames: 0, ended: false, delivered: 0, promptIndex: 2 });
    const dark = tick(state, 60_000);
    expect(dark).toMatchObject({ ended: true, endReason: "dark", flames: 0, elapsedMs: 3600, delivered: 0 });
    expect(take(dark, correctShelf(dark), 3700)).toBe(dark);
    expect(libraryResult(dark)).toMatchObject({ correctAnswers: 0, totalAttempts: 4, review: { missed },
      recap: expect.arrayContaining([{ label: "ผลการกู้หนังสือ", value: "โคมดับแล้ว" }]) });
  });

  it("restores a spent flame once on the third consecutive rescue and preserves its star during the next flight", () => {
    let state = next(miss(createLibrary(tenBooks, 8)));
    for (let i = 0; i < 2; i++) state = next(take(state, correctShelf(state), state.elapsedMs));
    expect(state).toMatchObject({ stars: 0, streak: 2, flames: 2 });
    const star = take(state, correctShelf(state), state.elapsedMs);
    expect(star).toMatchObject({ stars: 1, streak: 0, flames: 3,
      feedback: { kind: "delivered", restored: true, star: true } });
    const following = next(star);
    const overlapping = take(following, correctShelf(following), following.elapsedMs);
    expect(libraryVisualTrips(overlapping)).toContainEqual(expect.objectContaining({ id: 3, restored: true, star: true }));
    const later = miss(next(overlapping));
    expect(later).toMatchObject({ stars: 1, streak: 0, flames: 2 });
  });

  it("allows one pass on an open prompt, resets its streak, and keeps that book for review", () => {
    const initial = createLibrary(tenBooks, 7);
    const saved = take(initial, correctShelf(initial), 0);
    expect(pass(saved)).toBe(saved);
    const second = next(saved);
    expect(pass(second, second.elapsedMs, 0)).toBe(second);
    const skipped = pass(second);
    expect(skipped).toMatchObject({ delivered: 1, correctAnswers: 1, passAvailable: false, flames: 3, streak: 0, stars: 0,
      feedback: { kind: "passed", word: second.prompts[1], correctShelf: correctShelf(second) } });
    expect(libraryResult(skipped).review?.missed).toEqual([{ term: second.prompts[1].term, meaning: second.prompts[1].translation }]);
    expect(take(skipped, correctShelf(skipped), skipped.elapsedMs)).toBe(skipped);
    const third = next(skipped);
    expect(third.promptIndex).toBe(2);
    expect(pass(third)).toBe(third);
    expect(pass(initial, initial.durationMs)).toMatchObject({ ended: true, endReason: "time", passAvailable: true });
  });

  it("settles a final pass after the full reveal, retaining stars, and lists at most three review pairs", () => {
    let state = createLibrary(tenBooks, 2);
    for (let i = 0; i < 9; i++) state = next(take(state, correctShelf(state), state.elapsedMs));
    const skipped = pass(state);
    expect(tick(skipped, skipped.elapsedMs + LIBRARY_MISS_MS - 1).ended).toBe(false);
    const final = tick(skipped, 60_000);
    expect(final).toMatchObject({ endReason: "complete", stars: 3, streak: 0, flames: 3, delivered: 9, correctAnswers: 9 });
    expect(libraryResult(final).recap).toContainEqual({ label: "ผลการกู้หนังสือ", value: "จบชั้นหนังสือแล้ว" });
    let partial = next(pass(createLibrary(tenBooks, 8)));
    for (let i = 0; i < 3; i++) partial = next(miss(partial));
    expect(partial.reviewKeys.size).toBe(4);
    expect(libraryResult(partial).review?.missed).toHaveLength(3);
  });
});
