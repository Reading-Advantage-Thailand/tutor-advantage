import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildScrambledSentenceWords,
  buildSentenceOrderOptions,
  canScrambleSentence,
  hasFullSentenceOrderOptions,
  isSameWordOrder,
  pickSentenceOrderIndex,
  sentenceOrderKey,
  splitSentenceWords,
} from "./sentenceOrder";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.resolve(__dirname, "../../../packages/database/catalog-157-articles.json");

describe("sentenceOrder", () => {
  it("never produces a scrambled prompt or distractor matching the target sentence across 500 seeds", () => {
    const sentence = "Pip feels the rug.";
    const words = splitSentenceWords(sentence);
    const targetKey = sentenceOrderKey(words);

    for (let i = 0; i < 500; i++) {
      const sessionId = i === 0 ? "be43cd92-eac0-4071-9861-4c6b8de0623a" : `session-${i}`;
      const built = buildSentenceOrderOptions(sentence, sessionId);
      expect(built).not.toBeNull();
      if (!built) continue;

      expect(built.optionsArray).toHaveLength(4);
      expect(built.shuffledOptions[built.correctIndex]).toBe(sentence);
      expect(built.correctLabel).toBe(String.fromCharCode(65 + built.correctIndex));

      const distractors = built.optionsArray.slice(1);
      const optionKeys = built.optionsArray.map((opt) => sentenceOrderKey(splitSentenceWords(opt)));
      expect(new Set(built.optionsArray).size).toBe(4);
      expect(new Set(optionKeys).size).toBe(4);

      for (const distractor of distractors) {
        expect(isSameWordOrder(splitSentenceWords(distractor), words)).toBe(false);
        expect(sentenceOrderKey(splitSentenceWords(distractor))).not.toBe(targetKey);
      }

      const scrambled = buildScrambledSentenceWords(built.words, sessionId, built.targetSentence, distractors);
      expect(scrambled).toHaveLength(words.length);
      expect(isSameWordOrder(scrambled, words)).toBe(false);
      expect(sentenceOrderKey(scrambled)).not.toBe(targetKey);
      for (const distractor of distractors) {
        expect(sentenceOrderKey(scrambled)).not.toBe(sentenceOrderKey(splitSentenceWords(distractor)));
      }
    }
  });

  it("keeps backwards-compatible default distractors for standard 4+ distinct-word sentences", () => {
    const built = buildSentenceOrderOptions("Pip feels the rug.", "session-compat");
    expect(built?.optionsArray).toEqual([
      "Pip feels the rug.",
      "feels the rug. Pip",
      "rug. Pip feels the",
      "rug. the feels Pip",
    ]);
  });

  it("handles palindromes, case/punctuation duplicates, and repeated words without matching the sentence", () => {
    const edgeCases = [
      "Run, Pip, run.",
      "a b c b a",
      "Sometimes happy, sometimes sad.",
      "Run, run, run, Pip!",
      "This is Pip.",
      "Mom sits.",
      "  Pip   feels  the   rug.  ",
    ];

    for (const raw of edgeCases) {
      const built = buildSentenceOrderOptions(raw, "edge-session");
      expect(built).not.toBeNull();
      if (!built) continue;

      const targetKey = sentenceOrderKey(built.words);
      const distractors = built.optionsArray.slice(1);
      expect(distractors.length).toBeGreaterThanOrEqual(1);
      expect(new Set(built.optionsArray.map((opt) => sentenceOrderKey(splitSentenceWords(opt)))).size).toBe(
        built.optionsArray.length,
      );

      for (const distractor of distractors) {
        expect(isSameWordOrder(splitSentenceWords(distractor), built.words)).toBe(false);
      }

      for (let s = 0; s < 50; s++) {
        const scrambled = buildScrambledSentenceWords(built.words, `edge-${s}`, built.targetSentence, distractors);
        expect(isSameWordOrder(scrambled, built.words)).toBe(false);
        expect(sentenceOrderKey(scrambled)).not.toBe(targetKey);
      }
    }
  });

  it("returns null for un-scrambleable sentences (empty, 1-word, or all identical words)", () => {
    expect(buildSentenceOrderOptions("", "s1")).toBeNull();
    expect(buildSentenceOrderOptions("Wow!", "s1")).toBeNull();
    expect(buildSentenceOrderOptions("No, no, no, no!", "s1")).toBeNull();
    expect(canScrambleSentence("Wow!")).toBe(false);
    expect(canScrambleSentence("No, no, no, no!")).toBe(false);
    expect(canScrambleSentence("Mom sits.")).toBe(true);
    expect(hasFullSentenceOrderOptions("Mom sits.")).toBe(false);
    expect(hasFullSentenceOrderOptions("Run, Pip, run.")).toBe(false);
    expect(hasFullSentenceOrderOptions("This is Pip.")).toBe(true);
    expect(hasFullSentenceOrderOptions("Run, run, run, Pip!")).toBe(true);
  });

  it("pickSentenceOrderIndex prefers 4+ word sentences with 4 distinct permutations over short or repetitive ones", () => {
    const sentences = [
      { sentences: "Wow!" },
      { sentences: "Mom sits." },
      { sentences: "Run, Pip, run." },
      { sentences: "No, no, no, no!" },
      { sentences: "Pip feels the rug." },
    ];
    for (let i = 0; i < 30; i++) {
      expect(pickSentenceOrderIndex(sentences, () => i / 30)).toBe(4);
    }

    const threeWordOnly = [
      { sentences: "Wow!" },
      { sentences: "Mom sits." },
      { sentences: "This is Pip." },
    ];
    expect(pickSentenceOrderIndex(threeWordOnly, () => 0)).toBe(2);
  });

  it("guarantees zero sentence-order collisions across every sentence in the article catalog", () => {
    if (!fs.existsSync(catalogPath)) return;
    const raw = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
    const articles: Array<{ sentences?: Array<string | { sentences?: string }> }> = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.articles)
        ? raw.articles
        : [];

    let checked = 0;
    for (const article of articles) {
      for (const entry of article.sentences ?? []) {
        const text = typeof entry === "string" ? entry : String(entry?.sentences ?? "");
        const built = buildSentenceOrderOptions(text, "catalog-audit");
        if (!canScrambleSentence(text)) {
          expect(built).toBeNull();
          continue;
        }
        expect(built).not.toBeNull();
        if (!built) continue;
        checked += 1;

        const targetKey = sentenceOrderKey(built.words);
        const distractors = built.optionsArray.slice(1);
        for (const distractor of distractors) {
          expect(sentenceOrderKey(splitSentenceWords(distractor))).not.toBe(targetKey);
        }
        const scrambled = buildScrambledSentenceWords(built.words, "catalog-audit", built.targetSentence, distractors);
        expect(sentenceOrderKey(scrambled)).not.toBe(targetKey);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
