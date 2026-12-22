import { describe, expect, it } from "vitest";
import {
  ARCADE_COPY,
  getArcadeAsset,
  getArcadePreloadAssets,
  getArcadeRoundDuration,
  isLessonArcadeGame,
  LESSON_ARCADE_IDS,
} from "../contracts";
import {
  FORGE_HEAT_INITIAL,
  FORGE_HEAT_MAX,
  FORGE_HEAT_MIN,
  FORGE_QUENCH_MS,
  FORGE_RELICS,
  forgeCurrentRelic,
  forgePassage,
  forgeResult,
  forgeScore,
  forgeStage,
  prepareForge,
  reduceForge,
  type ForgeState,
} from "./model";

const items = [
  { term: "We forge a bright blade.", thaiTranslation: "พวกเราหลอมดาบส่องประกาย" },
  { term: "Fire wakes the crystal!", thaiTranslation: "เปลวไฟปลุกคริสตัล" },
];

const tick = (state: ForgeState, at: number) => reduceForge(state, { type: "tick", at });
const strikeRight = (state: ForgeState, at = state.elapsed + 100) =>
  reduceForge(state, { type: "rune", choice: state.correctChoice!, at });
const strikeWrong = (state: ForgeState, at = state.elapsed + 100) => {
  const wrong = state.choices.find(({ id }) => id !== state.correctChoice)!;
  return reduceForge(state, { type: "rune", choice: wrong.id, at });
};

function finishCurrentSentence(start: ForgeState, stepMs = 100): ForgeState {
  let state = start;
  while (state.phase === "forging") {
    state = strikeRight(state, state.elapsed + stepMs);
  }
  return state;
}

describe("Rune Forge Chamber contracts", () => {
  it("registers rune-forge-chamber with flat v3 WebP assets and 60s round duration", () => {
    expect(LESSON_ARCADE_IDS).toContain("rune-forge-chamber");
    expect(isLessonArcadeGame("rune-forge-chamber")).toBe(true);
    expect(getArcadeRoundDuration("rune-forge-chamber")).toBe(60_000);
    expect(getArcadeAsset("rune-forge-chamber", "cover")).toBe("/games/v3/rune-forge-chamber/cover.webp");
    expect(getArcadePreloadAssets("rune-forge-chamber", true)).toEqual([
      "/games/v3/rune-forge-chamber/wide.webp",
      "/games/v3/rune-forge-chamber/actor.webp",
      "/games/v3/rune-forge-chamber/anvil.webp",
      "/games/v3/rune-forge-chamber/relic.webp",
      "/games/v3/rune-forge-chamber/ember.webp",
    ]);
    expect(getArcadePreloadAssets("rune-forge-chamber", false)[0]).toBe(
      "/games/v3/rune-forge-chamber/portrait.webp",
    );
    expect(ARCADE_COPY["rune-forge-chamber"].steps).toHaveLength(3);
  });
});

describe("Rune Forge Chamber model", () => {
  it("evolves weapon stages 0 -> 1 -> 2 -> 3 across a sentence and triggers the 850ms quench finale", () => {
    const start = prepareForge([{ term: "We forge magic blades." }], 17, 0);
    const wordCount = forgePassage(start)!.words.length;
    expect(wordCount).toBe(4);
    expect(forgeStage(start.position, wordCount, start.phase)).toBe(0);
    expect(start.heat).toBe(FORGE_HEAT_INITIAL);
    expect(start.choices).toHaveLength(4);
    expect(new Set(start.choices.map((c) => c.label.toLowerCase())).size).toBe(4);

    const w1 = strikeRight(start, 200);
    expect(w1.position).toBe(1);
    expect(w1.streak).toBe(1);
    expect(w1.heat).toBeGreaterThan(start.heat);
    expect(w1.notice?.kind).toBe("strike");
    expect(forgeStage(w1.position, wordCount, w1.phase)).toBe(1);

    const w2 = strikeRight(w1, 400);
    expect(w2.position).toBe(2);
    expect(forgeStage(w2.position, wordCount, w2.phase)).toBe(2);

    const w3 = strikeRight(w2, 600);
    expect(w3.position).toBe(3);
    expect(forgeStage(w3.position, wordCount, w3.phase)).toBe(2);

    const quenched = strikeRight(w3, 800);
    expect(quenched.phase).toBe("quench");
    expect(quenched.quenchStartedAt).toBe(800);
    expect(quenched.quenchEndsAt).toBe(800 + FORGE_QUENCH_MS);
    expect(quenched.forgedRelics).toEqual([FORGE_RELICS[0]]);
    expect(quenched.completedSentences).toBe(1);
    expect(quenched.choices).toEqual([]);
    expect(quenched.notice).toMatchObject({ kind: "quench", relic: FORGE_RELICS[0] });
    expect(forgeStage(quenched.position, wordCount, quenched.phase)).toBe(3);

    // Still quenching 1ms before quenchEndsAt; advances cleanly right at quenchEndsAt
    expect(tick(quenched, 800 + FORGE_QUENCH_MS - 1).phase).toBe("quench");
    const nextSentence = tick(quenched, 800 + FORGE_QUENCH_MS);
    expect(nextSentence).toMatchObject({
      phase: "forging",
      sentence: 1,
      position: 0,
      completedSentences: 1,
    });
    expect(forgeCurrentRelic(nextSentence.sentence)).toEqual(FORGE_RELICS[1]);
  });

  it("handles wrong taps non-punitively: keeps forged words, dips heat gently, and never fails on cool-down", () => {
    const start = prepareForge(items, 42, 0);
    const w1 = strikeRight(start, 200);
    const w2 = strikeRight(w1, 400);
    const heatBeforeWrong = w2.heat;

    const missed = strikeWrong(w2, 500);
    expect(missed.phase).toBe("forging");
    expect(missed.position).toBe(2); // Forged words preserved!
    expect(missed.streak).toBe(0);
    expect(missed.heat).toBeLessThan(heatBeforeWrong);
    expect(missed.heat).toBeGreaterThanOrEqual(FORGE_HEAT_MIN);
    expect(missed.notice?.kind).toBe("wrong");

    // Repeated wrong taps & long cooling never drop below FORGE_HEAT_MIN and never end the round early
    let cooled = missed;
    for (let i = 0; i < 12; i++) {
      cooled = strikeWrong(cooled, cooled.elapsed + 100);
    }
    cooled = tick(cooled, 50_000);
    expect(cooled.phase).toBe("forging");
    expect(cooled.position).toBe(2);
    expect(cooled.heat).toBe(FORGE_HEAT_MIN);

    // Tapping the right rune rekindles the fire immediately
    const rekindled = strikeRight(cooled, 50_200);
    expect(rekindled.position).toBe(3);
    expect(rekindled.heat).toBeGreaterThan(FORGE_HEAT_MIN);
    expect(rekindled.streak).toBe(1);
  });

  it("rotates through all 5 Thai relic names and credits each word position once across loops", () => {
    let state = prepareForge([{ term: "Go now" }], 7, 0);
    for (let i = 0; i < 6; i++) {
      state = finishCurrentSentence(state, 100);
      expect(state.forgedRelics[i]).toEqual(FORGE_RELICS[i % FORGE_RELICS.length]);
      state = tick(state, state.quenchEndsAt!);
    }
    expect(state.forgedRelics.map((r) => r.thaiName)).toEqual([
      "ดาบรูนคริสตัล",
      "คทาแสงดาว",
      "โล่ผู้พิทักษ์",
      "หอกสายลม",
      "ขวานเปลวเพลิง",
      "ดาบรูนคริสตัล",
    ]);
    // Single 2-word sentence loops 6 times: earnedWords stays 2, score caps cleanly at 10
    expect(state.earnedWords).toBe(2);
    expect(state.completedSentences).toBe(6);
    expect(forgeScore(state)).toBe(10);
    expect(forgeResult(state, state.elapsed)).toMatchObject({
      correctAnswers: 10,
      totalAttempts: 10,
      durationMs: state.elapsed,
      recap: expect.arrayContaining([
        { label: "คำที่หลอมถูก", value: "2" },
        { label: "ศาสตราที่ตีสำเร็จ", value: "6" },
      ]),
    });
  });

  it("handles 1-word lessons, punctuation-only lessons, empty lessons, and caps heat cleanly", () => {
    const oneWord = prepareForge([{ term: "Forge!" }], 5, 0);
    expect(oneWord.choices).toHaveLength(2);
    expect(oneWord.choices.some((c) => c.label === "Forge")).toBe(true);

    const empty = prepareForge([{ term: "   " }, { term: "— ! ?" }], 5, 0);
    expect(empty.phase).toBe("ended");
    expect(forgePassage(empty)).toBeUndefined();
    expect(forgeScore(empty)).toBe(0);
    expect(tick(empty, 10_000)).toBe(empty);

    // Rapid streak caps heat at FORGE_HEAT_MAX
    let hot = prepareForge([{ term: "One two three four five six seven eight" }], 9, 0);
    while (hot.phase === "forging") {
      hot = strikeRight(hot, hot.elapsed + 50);
    }
    expect(hot.heat).toBeLessThanOrEqual(FORGE_HEAT_MAX);
  });

  it("settles identically across fine ticks, coarse jumps, late join, and strict round boundary", () => {
    for (const seed of [0, 32, 99]) {
      const base = prepareForge(items, seed, 0);
      const afterQuench = finishCurrentSentence(base, 120);
      const target = 42_350;

      let fine = afterQuench;
      for (let t = afterQuench.elapsed + 137; t < target; t += 137) {
        fine = tick(fine, t);
      }
      fine = tick(fine, target);

      expect(fine).toEqual(tick(afterQuench, target));
      expect(tick(fine, 500)).toBe(fine); // Ignores backwards time
    }

    const shortRound = prepareForge([{ term: "We forge" }], 1, 0, 5_000);
    expect(strikeRight(shortRound, 5_000)).toMatchObject({
      phase: "ended",
      earnedWords: 0,
      elapsed: 5_000,
    });
  });
});
