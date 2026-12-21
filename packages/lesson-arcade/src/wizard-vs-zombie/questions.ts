import type { ArcadeItem } from "../contracts";
import { lessonMeaning, normalizeMeaning, seededRandom, shuffle } from "../vocabulary";

export type MeaningChoice = { label: string; correct: boolean };
export type WordQuestion = {
  item: ArcadeItem;
  meaning: string;
  choices: readonly MeaningChoice[];
};

/** Keep every choice in the article and exclude identical meanings, including synonyms. */
export function dealVocabulary(items: readonly ArcadeItem[], seed: number, maxChoices: number): WordQuestion[] {
  const seenTerms = new Set<string>();
  const eligible = items.flatMap((item) => {
    const term = normalizeMeaning(item.term);
    const meaning = lessonMeaning(item);
    const key = normalizeMeaning(meaning);
    if (!term || !key || term === key || seenTerms.has(term)) return [];
    seenTerms.add(term);
    return [{ item, meaning, key }];
  });
  if (new Set(eligible.map(({ key }) => key)).size < 2) return [];

  const random = seededRandom(seed);
  return shuffle(eligible, random).slice(0, 10).map(({ item, meaning, key }) => {
    const seenMeanings = new Set([key]);
    const choices: MeaningChoice[] = [{ label: meaning, correct: true }];
    for (const candidate of shuffle(eligible, random)) {
      if (choices.length >= maxChoices) break;
      if (seenMeanings.has(candidate.key)) continue;
      seenMeanings.add(candidate.key);
      choices.push({ label: candidate.meaning, correct: false });
    }
    return { item, meaning, choices: shuffle(choices, random) };
  });
}
