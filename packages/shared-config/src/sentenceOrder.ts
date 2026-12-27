/**
 * Deterministic sentence-ordering helpers shared between the tutor presenter
 * (`tutor-pwa`), student app (`student-liff`), and grading server
 * (`learning-service`).
 *
 * Guarantees:
 * 1. The scrambled prompt word order NEVER matches the original sentence
 *    (exact or case/punctuation-normalized) whenever at least two distinct
 *    words exist.
 * 2. Distractor options NEVER match the original sentence (exact or
 *    case/punctuation-normalized) and never duplicate each other when enough
 *    unique permutations exist.
 * 3. For standard 4+ distinct-word sentences whose default distractors
 *    (rotate-left, rotate-right, reverse) are already valid and unique, option
 *    ordering remains identical to the original algorithm.
 */

export const SENTENCE_ORDER_MIN_WORDS = 3;

/** Deterministic Fisher-Yates shuffle shared across frontend and backend. */
export function seededShuffle<T>(array: readonly T[], seedInput: string): T[] {
  const result = [...array];
  if (!seedInput) return result;

  let seed = 0;
  for (let i = 0; i < seedInput.length; i++) {
    seed += seedInput.charCodeAt(i);
  }

  for (let i = result.length - 1; i > 0; i--) {
    // Stable sine-based pseudo-random generator kept byte-for-byte compatible
    // with existing session seeds.
    const x = Math.sin(seed + i) * 10000;
    const rand = x - Math.floor(x);
    const j = Math.floor(rand * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Normalize a word for semantic order comparisons (case + outer punctuation). */
export function normalizeSentenceWord(word: string): string {
  const stripped = String(word)
    .normalize("NFC")
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .toLowerCase();
  return stripped || String(word).trim().toLowerCase();
}

/** Split a sentence into non-empty word tokens. */
export function splitSentenceWords(sentence: string): string[] {
  return String(sentence || "")
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

/** Canonical key of a word sequence, ignoring case and outer punctuation. */
export function sentenceOrderKey(words: readonly string[]): string {
  return words.map(normalizeSentenceWord).join(" ");
}

/** True when two word arrays represent the same sentence word order. */
export function isSameWordOrder(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  return sentenceOrderKey(a) === sentenceOrderKey(b);
}

function extractSentenceText(sentence: unknown): string {
  if (typeof sentence === "object" && sentence !== null) {
    const obj = sentence as Record<string, unknown>;
    return String(obj.sentences ?? obj.text ?? obj.sentence ?? "");
  }
  return String(sentence ?? "");
}

/** Count how many unique normalized words appear in a sentence. */
function countDistinctNormalizedWords(words: readonly string[]): number {
  return new Set(words.map(normalizeSentenceWord)).size;
}

/**
 * Compute upper bound on distinct normalized permutations (capped at 4 since
 * we only ever need 1 correct + 3 wrong choices).
 */
function distinctOrderCapacity(words: readonly string[]): number {
  const counts = new Map<string, number>();
  for (const word of words) {
    const key = normalizeSentenceWord(word);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size < 2) return 1;

  // Multinomial n! / prod(c_i!), capped early at 4 so long sentences stay O(n).
  let total = 1;
  let n = 0;
  for (const count of counts.values()) {
    for (let k = 1; k <= count; k++) {
      n += 1;
      total = (total * n) / k;
      if (total >= 4) return 4;
    }
  }
  return Math.round(total);
}

/** True when a sentence can produce at least one non-matching scrambled order. */
export function canScrambleSentence(sentence: string): boolean {
  const words = splitSentenceWords(sentence);
  return words.length >= 2 && countDistinctNormalizedWords(words) >= 2;
}

/** True when a sentence can yield 1 correct sentence + 3 unique wrong orders. */
export function hasFullSentenceOrderOptions(sentence: string): boolean {
  const words = splitSentenceWords(sentence);
  return words.length >= SENTENCE_ORDER_MIN_WORDS && distinctOrderCapacity(words) >= 4;
}

/**
 * Pick a random sentence index suitable for Phase 11/12.
 * Prefers sentences with >= 4 words that can yield 4 distinct word orders,
 * falling back to >= 3 words with 4 distinct orders, then any scrambleable
 * sentence, and finally any non-empty sentence.
 */
export function pickSentenceOrderIndex(
  sentences: readonly unknown[],
  random: () => number = Math.random,
): number {
  if (!sentences?.length) return 0;

  const preferred4: number[] = [];
  const fullOptions: number[] = [];
  const scrambleable: number[] = [];

  sentences.forEach((item, index) => {
    const text = extractSentenceText(item);
    const words = splitSentenceWords(text);
    if (words.length >= 4 && distinctOrderCapacity(words) >= 4) {
      preferred4.push(index);
    }
    if (words.length >= SENTENCE_ORDER_MIN_WORDS && distinctOrderCapacity(words) >= 4) {
      fullOptions.push(index);
    }
    if (words.length >= 2 && countDistinctNormalizedWords(words) >= 2) {
      scrambleable.push(index);
    }
  });

  const pool =
    preferred4.length > 0
      ? preferred4
      : fullOptions.length > 0
        ? fullOptions
        : scrambleable.length > 0
          ? scrambleable
          : sentences.map((_, index) => index);

  return pool[Math.floor(random() * pool.length)] ?? 0;
}

function rotateLeft<T>(items: readonly T[], steps: number): T[] {
  if (items.length <= 1) return [...items];
  const offset = ((steps % items.length) + items.length) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

function rotateRight<T>(items: readonly T[], steps: number): T[] {
  if (items.length <= 1) return [...items];
  return rotateLeft(items, items.length - (steps % items.length));
}

function swapAt<T>(items: readonly T[], i: number, j: number): T[] {
  const copy = [...items];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
}

/**
 * Build deterministic candidate permutations of `words` for distractors or
 * scrambled prompts. The first three candidates match the legacy distractors
 * (rotate left 1, rotate right 1, reverse) so standard sentences keep the
 * exact same option set across frontend and backend.
 */
function buildCandidatePermutations(words: readonly string[], seedBase: string): string[][] {
  const candidates: string[][] = [];
  const n = words.length;
  if (n < 2) return candidates;

  // Legacy distractors first for backwards-compatible option sets.
  candidates.push(rotateLeft(words, 1));
  candidates.push(rotateRight(words, 1));
  candidates.push([...words].reverse());

  // Deterministic swaps of distinct-word pairs.
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (normalizeSentenceWord(words[i]) !== normalizeSentenceWord(words[j])) {
        candidates.push(swapAt(words, i, j));
      }
    }
  }

  // Additional rotations and reversed rotations.
  for (let shift = 2; shift < n - 1; shift++) {
    candidates.push(rotateLeft(words, shift));
    candidates.push(rotateLeft([...words].reverse(), shift));
  }

  // Deterministic seeded shuffles as a final pool.
  for (let attempt = 1; attempt <= 12; attempt++) {
    candidates.push(seededShuffle(words, `${seedBase}_alt_${attempt}`));
  }

  return candidates;
}

export interface SentenceOrderOptionsResult {
  /** Normalised target sentence text (exact text used as the correct option). */
  targetSentence: string;
  /** Word tokens of the target sentence. */
  words: string[];
  /** Unshuffled options: [correct, distractor1, distractor2, distractor3]. */
  optionsArray: string[];
  /** Deterministically shuffled options in A–D display order. */
  shuffledOptions: string[];
  /** Zero-based index of the correct sentence inside `shuffledOptions`. */
  correctIndex: number;
  /** Letter label ("A"–"D") of the correct option. */
  correctLabel: string;
}

/**
 * Build the 4 A–D options for Phase 12 (Sentence Order), guaranteeing that:
 * - No distractor ever matches the original sentence (exact or normalized).
 * - All distractors are distinct from each other (when enough permutations exist).
 * - Both tutor-pwa and learning-service produce the exact same A–D mapping.
 */
export function buildSentenceOrderOptions(
  rawSentence: string,
  sessionId?: string,
): SentenceOrderOptionsResult | null {
  const targetSentence = String(rawSentence || "").trim();
  const words = splitSentenceWords(targetSentence);
  if (words.length < 2 || countDistinctNormalizedWords(words) < 2) {
    return null;
  }

  const normalizedCorrectText = words.join(" ");
  const correctKey = sentenceOrderKey(words);
  const seed = sessionId || "fallback";
  const usedExact = new Set<string>([targetSentence, normalizedCorrectText]);
  const usedKeys = new Set<string>([correctKey]);
  const distractors: string[] = [];

  const candidates = buildCandidatePermutations(words, `${seed}_phase12d_${targetSentence}`);
  for (const candidate of candidates) {
    if (distractors.length >= 3) break;
    const text = candidate.join(" ");
    const key = sentenceOrderKey(candidate);
    if (usedExact.has(text) || usedKeys.has(key)) continue;
    usedExact.add(text);
    usedKeys.add(key);
    distractors.push(text);
  }

  // Only emit distinct non-matching options (up to 4 total). Short or heavily
  // repeated sentences (e.g., "Mom sits." or "Run, Pip, run.") return only as
  // many distinct wrong orders as mathematically exist rather than repeating
  // duplicates or leaking the correct sentence as a distractor.
  const optionsArray = [targetSentence, ...distractors];
  const shuffledOptions = seededShuffle(optionsArray, `${seed}_phase12b_${targetSentence}`);
  const correctIndex = shuffledOptions.indexOf(targetSentence);
  const correctLabel = correctIndex !== -1 ? String.fromCharCode(65 + correctIndex) : "A";

  return {
    targetSentence,
    words,
    optionsArray,
    shuffledOptions,
    correctIndex,
    correctLabel,
  };
}

/**
 * Scramble the words of a sentence for display as a word-ordering prompt
 * (`word1 / word2 / ...`), guaranteeing the scrambled order NEVER matches the
 * original sentence (exact or normalized) and preferring an order that also
 * differs from any excluded distractor word orders when alternatives exist.
 */
export function buildScrambledSentenceWords(
  words: readonly string[],
  sessionId?: string,
  targetSentence?: string,
  excludedOrders: readonly string[] = [],
): string[] {
  if (words.length < 2 || countDistinctNormalizedWords(words) < 2) {
    return [...words];
  }

  const seed = sessionId || "fallback";
  const sentence = targetSentence ?? words.join(" ");
  const correctKey = sentenceOrderKey(words);
  const excludedKeys = new Set<string>(
    excludedOrders.map((order) => sentenceOrderKey(splitSentenceWords(order))),
  );

  const initial = seededShuffle(words, `${seed}_phase12_words_${sentence}`);
  const isOriginal = (candidate: readonly string[]) =>
    isSameWordOrder(candidate, words) || sentenceOrderKey(candidate) === correctKey;

  if (!isOriginal(initial) && !excludedKeys.has(sentenceOrderKey(initial))) {
    return initial;
  }

  // First try deterministic seeded permutations that match neither the sentence
  // nor any distractor option.
  let firstNonOriginal: string[] | null = !isOriginal(initial) ? initial : null;
  for (let attempt = 1; attempt <= 24; attempt++) {
    const candidate = seededShuffle(words, `${seed}_phase12_words_${sentence}_${attempt}`);
    if (isOriginal(candidate)) continue;
    if (!firstNonOriginal) firstNonOriginal = candidate;
    if (!excludedKeys.has(sentenceOrderKey(candidate))) {
      return candidate;
    }
  }

  // Deterministic structural fallbacks (swaps / rotations / reverse) guarantee
  // termination for every sentence with >= 2 distinct words (including palindromes).
  for (const candidate of buildCandidatePermutations(words, `${seed}_phase12_words_${sentence}`)) {
    if (isOriginal(candidate)) continue;
    if (!firstNonOriginal) firstNonOriginal = candidate;
    if (!excludedKeys.has(sentenceOrderKey(candidate))) {
      return candidate;
    }
  }

  return firstNonOriginal ?? [...words].reverse();
}
