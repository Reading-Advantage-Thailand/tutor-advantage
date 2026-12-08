import { describe, expect, it } from "vitest";
import {
  CASTLE_MAX_HP, castleEnemyProgress, castleResult, castleScore, castleThreatLane,
  prepareCastle, reduceCastle, type CastleState, type Lane,
} from "./model";

const items = [{ term: "We started a journey." }, { term: "We found a castle." }];
const tick = (state: CastleState, at: number) => reduceCastle(state, { type: "tick", at });
const playWord = (state: CastleState, at = state.elapsed + 10) =>
  reduceCastle(state, { type: "word", choice: state.correctChoice!, at });
const build = (state: CastleState, lane: Lane = castleThreatLane(state)) =>
  reduceCastle(state, { type: "build", lane, sentence: state.sentence, at: state.elapsed });

function finishSentence(start: CastleState) {
  let state = start;
  while (state.phase === "words") state = playWord(state);
  return state;
}

describe("Castle Defense", () => {
  it("marches, auto-fires and credits combat at impact, independently of the sentence", () => {
    const start = prepareCastle(items, 23, 0);
    const first = start.enemies[0];
    expect(castleEnemyProgress(first, 0)).toBe(0);
    expect(castleEnemyProgress(first, 4_000)).toBe(.5);
    expect(tick(start, 4_300).shots).toEqual([]);
    const fired = tick(start, 4_400);
    expect(fired.shots).toEqual([{
      id: expect.any(Number), lane: first.lane, enemyId: first.id,
      firedAt: 4_400, impactAt: 4_800, targetProgress: .6, damage: 1,
    }]);
    expect(tick(fired, 4_799).enemies[0].hp).toBe(2);
    expect(tick(fired, 4_800).enemies[0].hp).toBe(1);
    const defended = tick(fired, 6_400);
    expect(defended).toMatchObject({ hp: CASTLE_MAX_HP, defended: 1, defeated: 1, phase: "words", earnedWords: 0 });
    expect(defended.enemies.some((enemy) => enemy.id === first.id)).toBe(false);
    expect(defended.enemies[0].lane).not.toBe(first.lane);
  });

  it("completing a sentence upgrades one chosen tower exactly once and changes that shot's damage", () => {
    const start = prepareCastle(items, 23, 4_100);
    const wrong = start.choices.find(({ id }) => id !== start.correctChoice)!;
    const retry = reduceCastle(start, { type: "word", choice: wrong.id, at: start.elapsed });
    expect(retry).toMatchObject({ position: 0, earnedWords: 0, choiceNotice: { kind: "wrong" } });
    const ready = finishSentence(retry);
    expect(ready).toMatchObject({ position: 4, phase: "build", completedSentences: 1 });
    const lane = castleThreatLane(ready);
    const other = lane === "west" ? "east" : "west";
    const built = build(ready, lane);
    expect(built).toMatchObject({ sentence: 1, phase: "words", towers: { [lane]: { level: 2 }, [other]: { level: 1 } } });
    expect(reduceCastle(built, { type: "build", sentence: ready.sentence, lane, at: built.elapsed })).toBe(built);
    expect(tick(built, 4_799)).toMatchObject({ defeated: 0, shots: [{ damage: 2 }] });
    const hit = tick(built, 4_800);
    expect(hit).toMatchObject({ defeated: 1, defended: 1, hp: CASTLE_MAX_HP });
    expect(tick(build(ready, other), 4_800).defeated).toBe(0);
    expect(castleResult(finishSentence(hit), 5_000)).toMatchObject({
      correctAnswers: 10, totalAttempts: 10, durationMs: 5_000,
      recap: expect.arrayContaining([{ label: "คำที่เรียงถูก", value: "8" }, { label: "ประโยคที่เรียงเสร็จ", value: "2" }]),
    });
  });

  it("scores each repeated token position once, including across a deadline retry", () => {
    const start = prepareCastle([{ term: "Go go go!" }], 0, 0);
    const first = playWord(start);
    expect(reduceCastle(first, { type: "word", choice: start.correctChoice!, at: first.elapsed })).toBe(first);
    const stale = reduceCastle(first, { type: "word", choice: first.correctChoice!, at: first.orderEndsAt });
    expect(stale).toMatchObject({ sentence: 1, position: 0, earnedWords: 1, choiceNotice: { kind: "timeout" } });
    expect(playWord(stale).earnedWords).toBe(1);
    const completed = finishSentence(stale);
    expect(completed).toMatchObject({ earnedWords: 3, completedSentences: 1, phase: "build" });
    expect(castleScore(completed)).toBe(10);
    expect(finishSentence(build(completed)).earnedWords).toBe(3);
  });

  it("gives longer orders more reading time and expires at the round boundary before accepting a tap", () => {
    const long = prepareCastle([{ term: Array(19).fill("go").join(" ") }], 0, 0);
    expect(long.orderEndsAt).toBe(35_000);
    expect(long.budget).toBe(19);
    const short = prepareCastle([{ term: "Go" }], 0, 0, 3_500);
    expect(short.orderEndsAt).toBe(3_500);
    const final = playWord(short, 3_500);
    expect(final).toMatchObject({ phase: "ended", earnedWords: 0, elapsed: 3_500 });
    expect(tick(final, 60_000)).toBe(final);
    expect(prepareCastle([], 0, 0)).toMatchObject({ phase: "ended", enemies: [], choices: [] });
  });

  it("holding an earned upgrade keeps the battle moving, with breaches and persistent gate wear", () => {
    const ready = finishSentence(prepareCastle(items, 34, 0));
    let battle = ready;
    let peakEnemies = 0;
    let peakShots = 0;
    for (let t = 100; t <= 59_000 && battle.phase !== "ended"; t += 100) {
      battle = tick(battle, t);
      peakEnemies = Math.max(peakEnemies, battle.enemies.length);
      peakShots = Math.max(peakShots, battle.shots.length);
    }
    expect(battle.sentence).toBe(0);
    expect(battle.hp).toBeLessThan(CASTLE_MAX_HP);
    expect(battle.wear.west + battle.wear.east).toBe(CASTLE_MAX_HP - battle.hp);
    expect(battle.defeated).toBeGreaterThan(2);
    expect(peakEnemies).toBeLessThanOrEqual(7);
    expect(peakShots).toBeLessThanOrEqual(4);
    expect(castleScore(battle)).toBe(castleScore(ready));
  });

  it("settles the same combat and orders at low or high FPS, on late join, and after a suspended tab", () => {
    for (const seed of [0, 23, 123]) {
      const start = prepareCastle(items, seed, 0);
      const target = 57_143;
      let fine = start;
      for (let ms = 0; ms < target; ms += 137) fine = tick(fine, ms);
      fine = tick(fine, target);
      expect(fine).toEqual(tick(start, target));
      expect(fine).toEqual(prepareCastle(items, seed, target));
      expect(tick(fine, 300)).toBe(fine);
    }
  });

  it("halts exactly at the final breach and ignores late taps and ticks", () => {
    const start = { ...prepareCastle(items, 34, 0), hp: 1 };
    const final = tick(start, 60_000);
    expect(final.phase).toBe("ended");
    expect(final.hp).toBe(0);
    expect(final.siegeNotice).toMatchObject({ kind: "breach", at: final.elapsed });
    expect(final.elapsed).toBeLessThan(60_000);
    const before = tick(start, final.elapsed - 1);
    expect(playWord(before, final.elapsed)).toEqual(final);
    expect(tick(final, 60_001)).toBe(final);
  });

  it("fortifying a max-level tower empowers exactly its next shot", () => {
    let current = prepareCastle([{ term: "Go" }], 3, 0);
    const lane = castleThreatLane(current);
    for (let upgrade = 0; upgrade < 3; upgrade++) current = build(finishSentence(current), lane);
    expect(current.towers[lane]).toMatchObject({ level: 3, fortified: true });
    const shot = tick(current, 4_400);
    expect(shot.shots[0].damage).toBe(5);
    expect(shot.towers[lane].fortified).toBe(false);
  });
});
