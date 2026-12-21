import { describe, expect, it } from "vitest";
import { RUNE_ENDINGS, RUNE_OUTCOME_LABEL } from "../contracts";
import { createRunes, findRunePair, reduceRunes, runeResult, RUNE_CAST_MS, RUNE_MATCH_GOAL, RUNE_MISS_MS, type RuneState } from "./model";

const words = [
  { term: "idiom", thaiTranslation: "สำนวน" }, { term: "expression", translation: "สำนวน!" },
  { term: "lantern", translation: "โคมไฟ" }, { term: "path", translation: "เส้นทาง" },
  { term: "branch", translation: "กิ่งไม้" }, { term: "moon", translation: "ดวงจันทร์" },
];

function tick(state: RuneState, atMs: number) {
  return reduceRunes(state, { type: "tick", atMs });
}
function pick(state: RuneState, cell: number, atMs = state.elapsedMs) {
  return reduceRunes(state, { type: "pick", cell, tileId: state.cells[cell].id, atMs });
}
function answer(state: RuneState, right = true, from = 0, atMs = state.elapsedMs + 20) {
  const term = state.cells[from];
  const to = state.cells.findIndex(tile => tile.face === "meaning" && (tile.word.meaningKey === term.word.meaningKey) === right);
  expect(to).toBeGreaterThanOrEqual(0);
  return pick(pick(state, from, atMs), to, atMs);
}
function settle(state: RuneState) {
  return tick(state, state.event!.untilMs);
}
function checkBoard(state: RuneState) {
  const terms = state.cells.filter(tile => tile.face === "term");
  const meanings = state.cells.filter(tile => tile.face === "meaning");
  expect([1, 2]).toContain(terms.length);
  expect([2, 3]).toContain(meanings.length);
  expect(new Set(terms.map(tile => tile.word.meaningKey)).size).toBe(terms.length);
  expect(new Set(meanings.map(tile => tile.word.meaningKey)).size).toBe(meanings.length);
  for (const term of terms) {
    expect(meanings.some(choice => choice.word.meaningKey === term.word.meaningKey)).toBe(true);
  }
  expect(state.cells.map(tile => tile.face)).toEqual([...terms, ...meanings].map(tile => tile.face));
}

describe("Rune Match duels", () => {
  it("deals ten reproducible challenges and real distractors across equivalent meanings, two-word cycles and the final slot", () => {
    for (const pool of [words, words.slice(1, 3)]) {
      for (let seed = 0; seed < 15; seed++) {
        let state = createRunes(pool, seed);
        expect(state.cells).toEqual(createRunes(pool, seed).cells);
        const resolved = new Set<number>();
        while (!state.ended) {
          checkBoard(state);
          const slot = state.cells.find(tile => tile.face === "term")!;
          expect(resolved.has(slot.slotId)).toBe(false);
          resolved.add(slot.slotId);
          const ids = state.cells.map(tile => tile.id);
          const hit = answer(state);
          expect(hit.queue).toHaveLength(state.queue.length - 1);
          state = settle(hit);
          if (!state.ended) expect(state.cells.some(tile => ids.includes(tile.id))).toBe(false);
        }
        expect(resolved.size).toBe(10);
        expect(state).toMatchObject({ matched: 10, bossHp: 0, blocked: 3, hearts: 3, endReason: "victory" });
        expect(runeResult(state)).toMatchObject({ correctAnswers: 10, totalAttempts: 10 });
      }
    }
  });

  it.each([2, 3])("balances each block of %i meaning columns across retries so a fixed-position pair cannot beat the boss", size => {
    const pool = size === 2 ? words.slice(1, 3) : words;
    const openings = new Set<string>();
    let repeatedColumnAtBoundary = false;
    for (let seed = 0; seed < 64; seed++) {
      let game = createRunes(pool, seed);
      let block: number[] = [];
      let previous = -1;
      while (!game.ended) {
        const rowStart = game.cells.findIndex(tile => tile.face === "meaning");
        const [, correct] = findRunePair(game.cells)!;
        const column = correct - rowStart;
        if (!block.length && previous === column) repeatedColumnAtBoundary = true;
        block.push(column);
        if (block.length === size) {
          expect(new Set(block).size).toBe(size);
          if (game.wave === size) openings.add(block.join(","));
          block = [];
        }
        previous = column;
        game = settle(answer(game, game.wave !== 2));
      }

      for (let column = 0; column < size; column++) {
        let blind = createRunes(pool, seed);
        while (!blind.ended) {
          const rowStart = blind.cells.findIndex(tile => tile.face === "meaning");
          blind = settle(pick(pick(blind, 0), rowStart + column));
        }
        expect(blind.endReason).toBe("defeat");
        expect(blind.matched).toBeLessThanOrEqual(size === 2 ? 3 : 2);
      }
    }
    expect(openings.size).toBeGreaterThan(1);
    expect(repeatedColumnAtBoundary).toBe(true);
  });

  it("handles no choices, a single meaning, duplicate English terms and a self translation safely", () => {
    for (const pool of [[], words.slice(0, 1), words.slice(0, 2),
      [{ term: "Branch", translation: "branch!" }, { term: "one", translation: "หนึ่ง" }],
      [{ term: "branch", translation: "กิ่งไม้" }, { term: "BRANCH!", translation: "สาขา" }]]) {
      const empty = createRunes(pool, 3);
      expect(empty).toMatchObject({ ended: true, endReason: "empty", cells: [] });
      expect(findRunePair(empty.cells)).toBeNull();
      expect(runeResult(empty)).toMatchObject({ correctAnswers: 0, totalAttempts: 0, durationMs: 0 });
    }
    const board = createRunes([{ term: "branch", thaiTranslation: "Branch!", translation: "กิ่งไม้" }, words[2]], 8);
    expect(board.ended).toBe(false);
    expect(board.vocabulary[0].meaning).toBe("กิ่งไม้");
  });

  it("prefers a real Thai meaning and keeps useful English, mixed-script or numerical glossary entries", () => {
    const glossary = createRunes([
      { term: "photon", thaiTranslation: "โฟตอน", definition: "particle of light" },
      { term: "forest", translation: "Forest!", definition: "a large area of trees" },
      { term: "gene", translation: "ส่วนหนึ่งของ DNA" }, { term: "dozen", translation: "12" },
      { term: "none", translation: " NONE. " },
    ], 11);
    expect(glossary.vocabulary.map(word => word.meaning)).toEqual(["โฟตอน", "a large area of trees", "ส่วนหนึ่งของ DNA", "12"]);
    checkBoard(glossary);
  });

  it("allows choosing either English term, switching before commit, and only one result per board", () => {
    const start = createRunes(words, 4);
    const term = start.cells[1];
    expect(term.face).toBe("term");
    const to = start.cells.findIndex(tile => tile.face === "meaning" && tile.word.meaningKey === term.word.meaningKey);
    expect(pick(start, to)).toBe(start);
    const switched = pick(pick(start, 0), 1);
    expect(switched.selected).toBe(1);
    expect(pick(switched, 1)).toBe(switched);
    const hit = pick(switched, to, 250);
    expect(hit.event).toMatchObject({ id: 1, kind: "strike", from: 1, to, correctCell: to, word: term.word, untilMs: 250 + RUNE_CAST_MS });
    expect(hit.cells).toBe(start.cells);
    expect(pick(hit, to, 250)).toBe(hit);
    const fresh = pick(hit, 0, hit.event!.untilMs);
    expect(fresh).toMatchObject({ wave: 2, selected: null, matched: 1, bossHp: 9 });
    expect(fresh.cells.every(tile => start.cells.every(old => old.id !== tile.id))).toBe(true);
    expect(pick(fresh, 0, 249)).toBe(fresh);
  });

  it("lets slower readers cast the same telegraphed counter and deflect the hit into a crystal automatically", () => {
    const start = createRunes(words, 7);
    const first = settle(answer(start));
    expect(first.guardTurn).toBe(true);
    const selected = pick(first, 0);
    const waiting = tick(selected, 45_000);
    expect(waiting).toMatchObject({ selected: 0, event: null, guardTurn: true, hearts: 3, bossHp: 9, blocked: 0 });
    const counter = answer(waiting);
    expect(counter.event?.kind).toBe("guard");
    expect(counter).toMatchObject({ hearts: 3, matched: 2, bossHp: 8, blocked: 1, correctAnswers: 2 });
    expect(settle(counter).guardTurn).toBe(false);
  });

  it("locks all choices on a miss, shows the actual correction, and sends only that slot to the back", () => {
    const start = createRunes(words, 24);
    const from = findRunePair(start.cells)![0];
    const term = start.cells[from];
    if (term.face !== "term") throw new Error("missing term");
    const wrong = answer(start, false, from);
    const event = wrong.event!;
    expect(wrong).toMatchObject({ hearts: 2, matched: 0, correctAnswers: 0, bossHp: 10 });
    expect(event).toMatchObject({ kind: "wrong", word: term.word, correctCell: findRunePair(start.cells)![1], untilMs: event.startedAtMs + RUNE_MISS_MS });
    expect(wrong.queue.at(-1)).toMatchObject({ id: term.slotId, missed: true });
    const spam = pick(wrong, event.correctCell, event.untilMs - 1);
    expect(spam.event).toBe(event);
    expect(spam.hearts).toBe(2);
    const fresh = pick(spam, from, event.untilMs);
    expect(fresh.selected).toBeNull();
    expect(fresh.cells.some(tile => tile.face === "term" && tile.word.termKey === term.word.termKey)).toBe(false);
    let state = fresh;
    let recovered = false;
    while (!state.ended) {
      const current = state.cells[0];
      if (current.face !== "term") throw new Error("missing term");
      const hit = answer(state);
      if (current.slotId === term.slotId) {
        expect(hit.correctAnswers).toBe(state.correctAnswers);
        expect(hit.bossHp).toBe(state.bossHp - 1);
        recovered = true;
      }
      state = settle(hit);
    }
    expect(recovered).toBe(true);
    expect(state.endReason).toBe("victory");
    expect(runeResult(state)).toMatchObject({ correctAnswers: 9, totalAttempts: 10,
      review: { missed: [{ term: term.word.term, meaning: term.word.meaning }] } });
  });

  it("shows the third miss, then ends once, caps review at missed distinct terms and preserves the recorded end time on catch-up", () => {
    let state = createRunes(words, 14);
    for (let i = 0; i < 2; i++) state = settle(answer(state, false));
    const final = answer(state, false);
    expect(final).toMatchObject({ hearts: 0, ended: false, matched: 0, bossHp: 10 });
    expect(tick(final, final.event!.untilMs - 1).ended).toBe(false);
    const end = tick(final, 70_000);
    expect(end).toMatchObject({ endReason: "defeat", elapsedMs: final.event!.untilMs });
    expect(tick(end, 80_000)).toBe(end);
    expect(runeResult(end).recap).toContainEqual({ label: RUNE_OUTCOME_LABEL, value: RUNE_ENDINGS.defeat });
    const terms = runeResult(end).review!.missed.map(word => word.term);
    expect(terms.length).toBeLessThanOrEqual(3);
    expect(new Set(terms).size).toBe(terms.length);
  });

  it("honors the round deadline and an early teacher stop during a cast without discarding accepted damage", () => {
    const start = createRunes(words, 2, 100);
    const [from, to] = findRunePair(start.cells)!;
    const late = pick(pick(start, from, 99), to, 100);
    expect(late).toMatchObject({ ended: true, endReason: "time", correctAnswers: 0, elapsedMs: 100 });
    const cast = answer(start, true, from, 99);
    const cutoff = tick(cast, 130);
    expect(cutoff).toMatchObject({ ended: true, endReason: "time", matched: 1, correctAnswers: 1, elapsedMs: 100 });
    const stopped = reduceRunes(cast, { type: "finish", atMs: 95 });
    expect(stopped).toMatchObject({ ended: true, endReason: "stopped", matched: 1, elapsedMs: 99 });
    expect(reduceRunes(stopped, { type: "finish", atMs: 110 })).toBe(stopped);
    expect(createRunes(words, 2, 200_000).durationMs).toBe(60_000);
    expect(createRunes(words, 2, 0).endReason).toBe("time");
  });

  it.each([
    { outcome: "victory" as const, right: true, prior: RUNE_MATCH_GOAL - 1 },
    { outcome: "defeat" as const, right: false, prior: 2 },
  ])("preserves an earned $outcome when the deadline or the teacher interrupts the final impact", ({ outcome, right, prior }) => {
    let state = createRunes(words, 2);
    for (let i = 0; i < prior; i++) state = settle(answer(state, right));
    const cast = answer(state, right, 0, 59_900);
    expect(cast.event!.untilMs).toBeGreaterThan(state.durationMs);
    expect(tick(cast, 59_999).ended).toBe(false);
    const deadline = tick(cast, 60_400);
    expect(deadline).toMatchObject({ ended: true, endReason: outcome, elapsedMs: 60_000 });
    expect(runeResult(deadline)).toMatchObject({ correctAnswers: right ? 10 : 0, totalAttempts: 10,
      recap: expect.arrayContaining([{ label: RUNE_OUTCOME_LABEL, value: RUNE_ENDINGS[outcome] }]) });
    const closed = reduceRunes(cast, { type: "finish", atMs: 59_940 });
    expect(closed).toMatchObject({ ended: true, endReason: outcome, elapsedMs: 59_940 });
    expect(tick(closed, 60_000)).toBe(closed);

    // A selected English tile alone cannot earn the last hit/defeat before the deadline.
    const selected = pick(state, 0, 59_999);
    for (const atMs of [60_000, 60_001]) {
      const late = pick(selected, cast.event!.to, atMs);
      expect(late).toMatchObject({ ended: true, endReason: "time", elapsedMs: 60_000,
        correctAnswers: state.correctAnswers, bossHp: state.bossHp, hearts: state.hearts });
    }
  });
});
