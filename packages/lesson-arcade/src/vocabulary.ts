import type { ArcadeItem } from "./contracts";

export function normalizeMeaning(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFC")
    .replace(/[\s​]+/g, "")
    .replace(/^[.,;:!?'“”‘’"()[\]]+|[.,;:!?'“”‘’"()[\]]+$/g, "")
    .toLowerCase();
}

export function lessonMeaning(item: ArcadeItem): string {
  return item.thaiTranslation?.trim() || item.translation?.trim() || item.definition?.trim() || "";
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}
