import { getArcadeRoundDuration, type ArcadeItem, type ArcadeRoundResult } from "../contracts";
import { seededRandom, shuffle } from "../vocabulary";

export const FORGE_MAX_POINTS = 10;
export const FORGE_WORD_BUDGET = 20;
export const FORGE_QUENCH_MS = 850;
export const FORGE_HEAT_MIN = 15;
export const FORGE_HEAT_MAX = 100;
export const FORGE_HEAT_INITIAL = 42;

const STEP_MS = 100;
const HEAT_COOL_PER_STEP = 0.16; // Gentle cooling (~1.6/s); never causes failure.
const HEAT_GAIN_BASE = 14;
const HEAT_GAIN_STREAK = 3;
const HEAT_GAIN_CAP = 24;
const HEAT_WRONG_DIP = 8;
const HEAT_QUENCH_BONUS = 18;
const MAX_CHOICES = 4;
const WORD_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const FALLBACK_WORDS = ["the", "and", "we"] as const;

export type RelicKind = "sword" | "staff" | "shield" | "spear" | "axe";

export type ForgeRelic = {
  id: string;
  thaiName: string;
  kind: RelicKind;
};

export const FORGE_RELICS: readonly ForgeRelic[] = [
  { id: "crystal-sword", thaiName: "ดาบรูนคริสตัล", kind: "sword" },
  { id: "starlight-staff", thaiName: "คทาแสงดาว", kind: "staff" },
  { id: "guardian-shield", thaiName: "โล่ผู้พิทักษ์", kind: "shield" },
  { id: "wind-spear", thaiName: "หอกสายลม", kind: "spear" },
  { id: "flame-axe", thaiName: "ขวานเปลวเพลิง", kind: "axe" },
];

export type ForgeStage = 0 | 1 | 2 | 3;
export type ForgePhase = "forging" | "quench" | "ended";

export type ForgePassage = {
  item: ArcadeItem;
  words: readonly string[];
};

export type ForgeChoice = {
  id: string;
  label: string;
  slot: number;
};

export type ForgeNotice = {
  seq: number;
  kind: "strike" | "wrong" | "quench";
  at: number;
  choiceId?: string;
  label?: string;
  slot?: number;
  relic?: ForgeRelic;
};

export type ForgeState = {
  modelSeed: number;
  passages: readonly ForgePassage[];
  sentence: number;
  position: number;
  phase: ForgePhase;
  choices: readonly ForgeChoice[];
  correctChoice: string | null;
  heat: number;
  streak: number;
  bestStreak: number;
  elapsed: number;
  roundEndsAt: number;
  quenchStartedAt: number | null;
  quenchEndsAt: number | null;
  earnedWords: number;
  creditedPositions: readonly number[];
  completedSentences: number;
  forgedRelics: readonly ForgeRelic[];
  budget: number;
  noticeSeq: number;
  notice: ForgeNotice | null;
};

export type ForgeAction = { at: number } & (
  | { type: "tick" }
  | { type: "rune"; choice: string }
);

export const forgeWordKey = (word: string) =>
  word.normalize("NFC").replace(WORD_PUNCTUATION, "").toLowerCase();

export function forgePassage(state: ForgeState): ForgePassage | undefined {
  if (!state.passages.length) return undefined;
  return state.passages[state.sentence % state.passages.length];
}

export function forgeCurrentRelic(sentence: number): ForgeRelic {
  const index = ((sentence % FORGE_RELICS.length) + FORGE_RELICS.length) % FORGE_RELICS.length;
  return FORGE_RELICS[index];
}

export function forgeStage(position: number, wordCount: number, phase: ForgePhase): ForgeStage {
  if (phase === "quench" || (wordCount > 0 && position >= wordCount)) return 3;
  if (position <= 0 || wordCount <= 0) return 0;
  const ratio = position / wordCount;
  return ratio < 0.5 ? 1 : 2;
}

export function forgeStageName(stage: ForgeStage): string {
  switch (stage) {
    case 0:
      return "แท่งแร่ดิบ";
    case 1:
      return "ขึ้นรูปเรืองแสง";
    case 2:
      return "ตีคมชุบพลัง";
    case 3:
      return "ศาสตราคริสตัลสมบูรณ์";
  }
}

function clampHeat(value: number): number {
  return Math.round(Math.max(FORGE_HEAT_MIN, Math.min(FORGE_HEAT_MAX, value)) * 100) / 100;
}

function makeChoices(state: Pick<ForgeState, "modelSeed" | "passages" | "sentence" | "position">): Pick<ForgeState, "choices" | "correctChoice"> {
  const passage = state.passages.length ? state.passages[state.sentence % state.passages.length] : undefined;
  const next = passage?.words[state.position];
  if (!passage || !next) return { choices: [], correctChoice: null };

  const distinct = new Map<string, string>();
  const targetKey = forgeWordKey(next);
  distinct.set(targetKey, next.replace(WORD_PUNCTUATION, ""));

  const pool = [
    ...passage.words.slice(state.position + 1),
    ...passage.words.slice(0, state.position),
    ...state.passages.flatMap((candidate) => candidate.words),
  ];

  for (const candidate of pool) {
    const key = forgeWordKey(candidate);
    if (!key || distinct.has(key)) continue;
    distinct.set(key, candidate.replace(WORD_PUNCTUATION, ""));
    if (distinct.size === MAX_CHOICES) break;
  }

  if (distinct.size < 2) {
    for (const fallback of FALLBACK_WORDS) {
      if (!distinct.has(fallback)) {
        distinct.set(fallback, fallback);
        if (distinct.size >= 2) break;
      }
    }
  }

  const prefix = `${state.sentence}-${state.position}-`;
  const raw = Array.from(distinct.values(), (label, index) => ({
    id: `${prefix}${index}`,
    label,
  }));
  const random = seededRandom((state.modelSeed ^ 0x9e3779b9) + (state.sentence + 1) * 19_613 + (state.position + 1) * 523);
  const shuffled = shuffle(raw, random).map((choice, slot) => ({ ...choice, slot }));
  return {
    choices: shuffled,
    correctChoice: `${prefix}0`,
  };
}

function beginSentence(state: ForgeState, sentence: number): ForgeState {
  const next: ForgeState = {
    ...state,
    sentence,
    position: 0,
    phase: "forging",
    quenchStartedAt: null,
    quenchEndsAt: null,
  };
  return { ...next, ...makeChoices(next) };
}

export function prepareForge(
  items: readonly ArcadeItem[],
  seed: number,
  at: number,
  durationMs = getArcadeRoundDuration("rune-forge-chamber"),
): ForgeState {
  const seen = new Set<string>();
  const candidates: ForgePassage[] = [];
  for (const item of items) {
    const words = item.term.trim().split(/\s+/).filter(forgeWordKey);
    const sentenceKey = words.map(forgeWordKey).join(" ");
    if (!sentenceKey || seen.has(sentenceKey)) continue;
    seen.add(sentenceKey);
    candidates.push({ item, words });
  }

  const short = candidates.filter(({ words }) => words.length <= 8);
  const selected =
    short.length >= Math.min(3, candidates.length)
      ? short
      : [...candidates].sort((a, b) => a.words.length - b.words.length).slice(0, 3);
  const passages = shuffle(selected, seededRandom(seed)).sort(
    (a, b) => (a.words.length <= 8 ? 0 : a.words.length) - (b.words.length <= 8 ? 0 : b.words.length),
  );

  const roundEndsAt = Math.max(0, Math.floor(durationMs));
  const totalWords = passages.reduce((sum, passage) => sum + passage.words.length, 0);

  const base: ForgeState = {
    modelSeed: seed,
    passages,
    sentence: 0,
    position: 0,
    phase: passages.length === 0 || roundEndsAt === 0 ? "ended" : "forging",
    choices: [],
    correctChoice: null,
    heat: FORGE_HEAT_INITIAL,
    streak: 0,
    bestStreak: 0,
    elapsed: 0,
    roundEndsAt,
    quenchStartedAt: null,
    quenchEndsAt: null,
    earnedWords: 0,
    creditedPositions: passages.map(() => 0),
    completedSentences: 0,
    forgedRelics: [],
    budget: Math.min(FORGE_WORD_BUDGET, totalWords),
    noticeSeq: 0,
    notice: null,
  };

  if (base.phase === "ended") return base;
  const started = beginSentence(base, 0);
  return advanceForge(started, Math.max(0, Math.floor(at)));
}

function advanceForge(state: ForgeState, requestedAt: number): ForgeState {
  const at = Math.min(state.roundEndsAt, requestedAt);
  if (at <= state.elapsed) return state;

  let current = state;

  // Step heat cooling & quench completion on a fixed deterministic 100ms grid so
  // frame drops, low/high FPS, and suspended tabs settle identically.
  const firstStep = (Math.floor(state.elapsed / STEP_MS) + 1) * STEP_MS;
  for (let step = firstStep; step <= at; step += STEP_MS) {
    if (current.phase === "quench" && current.quenchEndsAt !== null && step >= current.quenchEndsAt) {
      if (current.quenchEndsAt < current.roundEndsAt) {
        current = beginSentence(current, current.sentence + 1);
      }
    }
    if (current.phase === "forging") {
      const cooled = clampHeat(current.heat - HEAT_COOL_PER_STEP);
      if (cooled !== current.heat) {
        current = { ...current, heat: cooled };
      }
    }
  }

  // Handle exact sub-100ms quench completion boundary before the round ends.
  if (
    current.phase === "quench" &&
    current.quenchEndsAt !== null &&
    at >= current.quenchEndsAt &&
    current.quenchEndsAt < current.roundEndsAt
  ) {
    current = beginSentence(current, current.sentence + 1);
  }

  if (at >= current.roundEndsAt) {
    return {
      ...current,
      elapsed: current.roundEndsAt,
      phase: "ended",
      choices: [],
      correctChoice: null,
    };
  }

  return current.elapsed === at ? current : { ...current, elapsed: at };
}

export function reduceForge(state: ForgeState, action: ForgeAction): ForgeState {
  if (state.phase === "ended" || !Number.isFinite(action.at) || action.at < state.elapsed) {
    return state;
  }
  const at = Math.floor(action.at);
  const current = advanceForge(state, at);
  if (current.phase === "ended" || action.type === "tick") return current;
  if (current.phase !== "forging") return current;

  const picked = current.choices.find(({ id }) => id === action.choice);
  if (!picked) return current;

  const noticeSeq = current.noticeSeq + 1;

  // Non-punitive wrong tap: keep forged words, gentle heat dip, reset streak.
  if (picked.id !== current.correctChoice) {
    return {
      ...current,
      heat: clampHeat(current.heat - HEAT_WRONG_DIP),
      streak: 0,
      noticeSeq,
      notice: {
        seq: noticeSeq,
        kind: "wrong",
        at,
        choiceId: picked.id,
        label: picked.label,
        slot: picked.slot,
      },
    };
  }

  const passage = forgePassage(current)!;
  const position = current.position + 1;
  const passageIndex = current.sentence % current.passages.length;
  const newCredit = position > current.creditedPositions[passageIndex];
  const streak = current.streak + 1;
  const bestStreak = Math.max(current.bestStreak, streak);
  const complete = position >= passage.words.length;
  const heatGain = Math.min(HEAT_GAIN_CAP, HEAT_GAIN_BASE + (streak - 1) * HEAT_GAIN_STREAK);
  const nextHeat = clampHeat(current.heat + heatGain + (complete ? HEAT_QUENCH_BONUS : 0));

  if (complete) {
    const relic = forgeCurrentRelic(current.sentence);
    return {
      ...current,
      phase: "quench",
      position,
      choices: [],
      correctChoice: null,
      heat: nextHeat,
      streak,
      bestStreak,
      quenchStartedAt: at,
      quenchEndsAt: at + FORGE_QUENCH_MS,
      earnedWords: current.earnedWords + Number(newCredit),
      creditedPositions: newCredit
        ? current.creditedPositions.map((value, idx) => (idx === passageIndex ? position : value))
        : current.creditedPositions,
      completedSentences: current.completedSentences + 1,
      forgedRelics: [...current.forgedRelics, relic],
      noticeSeq,
      notice: {
        seq: noticeSeq,
        kind: "quench",
        at,
        choiceId: picked.id,
        label: picked.label,
        slot: picked.slot,
        relic,
      },
    };
  }

  const next: ForgeState = {
    ...current,
    phase: "forging",
    position,
    heat: nextHeat,
    streak,
    bestStreak,
    earnedWords: current.earnedWords + Number(newCredit),
    creditedPositions: newCredit
      ? current.creditedPositions.map((value, idx) => (idx === passageIndex ? position : value))
      : current.creditedPositions,
    noticeSeq,
    notice: {
      seq: noticeSeq,
      kind: "strike",
      at,
      choiceId: picked.id,
      label: picked.label,
      slot: picked.slot,
    },
  };
  return { ...next, ...makeChoices(next) };
}

export function forgeScore(state: Pick<ForgeState, "budget" | "earnedWords">): number {
  if (!state.budget) return 0;
  return Math.min(FORGE_MAX_POINTS, Math.round((FORGE_MAX_POINTS * state.earnedWords) / state.budget));
}

export function forgeResult(state: ForgeState, durationMs: number): ArcadeRoundResult {
  const latestRelic = state.forgedRelics.at(-1)?.thaiName ?? "-";
  return {
    correctAnswers: forgeScore(state),
    totalAttempts: FORGE_MAX_POINTS,
    durationMs,
    recap: [
      { label: "คำที่หลอมถูก", value: String(state.earnedWords) },
      { label: "ศาสตราที่ตีสำเร็จ", value: String(state.forgedRelics.length) },
      { label: "คอมโบสูงสุด", value: String(state.bestStreak) },
      { label: "ศาสตราล่าสุด", value: latestRelic },
    ],
  };
}
