import { getArcadeRoundDuration, type ArcadeItem, type ArcadeRoundResult } from "../contracts";

export const LANES = ["west", "east"] as const;
export type Lane = (typeof LANES)[number];

export const CASTLE_MAX_HP = 12;
export const MAX_TOWER_LEVEL = 3;
const WORD_BUDGET = 24;
const MAX_POINTS = 10;
const STEP_MS = 100;
const SHOT_TRAVEL_MS = 400;
const IMPACT_EFFECT_MS = 350;
const RANGE_START = .54;
const MARCH_MS = 8_000;
const WAVE_INTERVAL_MS = 5_800;
const ENEMY_SPACING_MS = 1_000;
const WORD_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

type Passage = { item: ArcadeItem; words: readonly string[] };
export type CastleChoice = { id: string; label: string };
type Tower = { level: number; fortified: boolean; readyAt: number };
export type CastleWave = { index: number; lane: Lane; force: number; at: number };
export type CastleEnemy = { id: number; wave: number; lane: Lane; spawnAt: number; arriveAt: number; hp: number; maxHp: number };
export type CastleShot = { id: number; enemyId: number; lane: Lane; firedAt: number; impactAt: number; targetProgress: number; damage: number };
type Notice = {
  kind: "wrong" | "word" | "build" | "blocked" | "breach" | "timeout";
  id?: string;
  at: number;
  lane?: Lane;
  damage?: number;
};

export type CastleState = {
  modelSeed: number;
  passages: readonly Passage[];
  sentence: number;
  position: number;
  phase: "words" | "build" | "ended";
  choices: readonly CastleChoice[];
  correctChoice: string | null;
  towers: Readonly<Record<Lane, Tower>>;
  wave: CastleWave;
  waveMember: number;
  activeWaves: Readonly<Record<number, { remaining: number; breached: boolean }>>;
  enemies: readonly CastleEnemy[];
  shots: readonly CastleShot[];
  defeated: number;
  hp: number;
  defended: number;
  wear: Readonly<Record<Lane, number>>;
  elapsed: number;
  roundEndsAt: number;
  orderStartedAt: number;
  orderEndsAt: number;
  earnedWords: number;
  creditedPositions: readonly number[];
  completedSentences: number;
  budget: number;
  choiceNotice: Notice | null;
  siegeNotice: Notice | null;
};

export type CastleAction = { at: number } & (
  | { type: "tick" }
  | { type: "word"; choice: string }
  | { type: "build"; lane: Lane; sentence: number }
);

const wordKey = (word: string) => word.normalize("NFC").replace(WORD_PUNCTUATION, "").toLowerCase();

function draw(seed: number) {
  const mixed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  const value = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
  return (value ^ (value >>> 16)) >>> 0;
}

export function castlePassage(state: CastleState): Passage | undefined {
  return state.passages[state.sentence % state.passages.length];
}

function makeChoices(state: CastleState): Pick<CastleState, "choices" | "correctChoice"> {
  const passage = castlePassage(state);
  const next = passage?.words[state.position];
  if (!next) return { choices: [], correctChoice: null };

  const labels = new Map<string, string>();
  for (const word of [
    next,
    ...passage.words.slice(state.position + 1),
    ...passage.words.slice(0, state.position),
    ...state.passages.flatMap((candidate) => candidate.words),
  ]) {
    if (!labels.has(wordKey(word))) labels.set(wordKey(word), word.replace(WORD_PUNCTUATION, ""));
    if (labels.size === 3) break;
  }
  if (labels.size === 1) {
    const fallback = wordKey(next) === "the" ? "and" : "the";
    labels.set(fallback, fallback);
  }
  const first = String(state.sentence) + "-" + state.position + "-";
  const choices = Array.from(labels.values(), (label, index) => ({ id: first + index, label }));
  const random = draw(state.modelSeed + (state.sentence + 1) * 19_613 + (state.position + 1) * 523);
  for (let index = choices.length - 1; index > 0; index--) {
    const swap = draw(random + index) % (index + 1);
    [choices[index], choices[swap]] = [choices[swap], choices[index]];
  }
  return { choices, correctChoice: first + "0" };
}

function makeWave(seed: number, index: number): CastleWave {
  // Both flanks appear in the opening. Later waves use the shared class seed.
  const front = draw(seed) % LANES.length;
  const lane = LANES[index < 2 ? (front + index) % LANES.length : draw(seed + index * 127) % LANES.length];
  return {
    index,
    lane,
    force: index < 2 ? 1 : index < 6 ? 2 : 3,
    at: index * WAVE_INTERVAL_MS,
  };
}

export const castleEnemyProgress = (enemy: CastleEnemy, at: number) =>
  Math.max(0, Math.min(1, (at - enemy.spawnAt) / (enemy.arriveAt - enemy.spawnAt)));

export const castleThreatLane = (state: CastleState): Lane => state.enemies[0]?.lane ?? state.wave.lane;

function beginOrder(state: CastleState, sentence: number, at: number): CastleState {
  const words = state.passages[sentence % state.passages.length].words;
  const allowance = Math.min(35_000, Math.max(14_000, 8_000 + words.length * 1_700));
  const next: CastleState = {
    ...state, sentence, position: 0, phase: "words", orderStartedAt: at,
    orderEndsAt: Math.min(at + allowance, state.roundEndsAt),
  };
  return { ...next, ...makeChoices(next) };
}

export function prepareCastle(items: readonly ArcadeItem[], seed: number, at: number, durationMs = getArcadeRoundDuration("castle-defense")): CastleState {
  const seen = new Set<string>();
  const candidates = items.flatMap((item) => {
    const words = item.term.trim().split(/\s+/).filter(wordKey);
    const sentence = words.map(wordKey).join(" ");
    if (!sentence || seen.has(sentence)) return [];
    seen.add(sentence);
    return [{ item, words }];
  });
  const short = candidates.filter(({ words }) => words.length <= 8);
  const passages = short.length >= Math.min(3, candidates.length)
    ? short
    : [...candidates].sort((a, b) => a.words.length - b.words.length).slice(0, 3);

  const base: CastleState = {
    modelSeed: seed,
    passages,
    sentence: 0,
    position: 0,
    phase: passages.length === 0 ? "ended" : "words",
    choices: [],
    correctChoice: null,
    towers: {
      west: { level: 1, fortified: false, readyAt: 0 },
      east: { level: 1, fortified: false, readyAt: 0 },
    },
    wave: makeWave(seed, 0),
    waveMember: 0,
    activeWaves: {},
    enemies: [],
    shots: [],
    defeated: 0,
    hp: CASTLE_MAX_HP,
    defended: 0,
    wear: { west: 0, east: 0 },
    elapsed: 0,
    roundEndsAt: Math.max(0, Math.floor(durationMs)),
    orderStartedAt: 0,
    orderEndsAt: 0,
    earnedWords: 0,
    creditedPositions: passages.map(() => 0),
    completedSentences: 0,
    budget: Math.min(WORD_BUDGET, passages.reduce((sum, { words }) => sum + words.length, 0)),
    choiceNotice: null,
    siegeNotice: null,
  };
  if (!passages.length || !base.roundEndsAt) return { ...base, phase: "ended" };
  const start = spawnEnemy(beginOrder(base, 0, 0), 0);
  return advanceCastle(start, Math.max(0, Math.floor(at)));
}

function spawnEnemy(state: CastleState, at: number): CastleState {
  const { wave, waveMember } = state;
  const hp = wave.index < 3 ? 2 : wave.index < 7 ? 3 : 4;
  const enemy: CastleEnemy = {
    id: wave.index * 3 + waveMember, wave: wave.index, lane: wave.lane,
    spawnAt: at, arriveAt: at + MARCH_MS, hp, maxHp: hp,
  };
  const last = waveMember + 1 === wave.force;
  return {
    ...state,
    activeWaves: waveMember ? state.activeWaves : { ...state.activeWaves, [wave.index]: { remaining: wave.force, breached: false } },
    wave: last ? makeWave(state.modelSeed, wave.index + 1) : wave,
    waveMember: last ? 0 : waveMember + 1,
    enemies: [...state.enemies, enemy],
  };
}

function resolveEnemy(state: CastleState, enemy: CastleEnemy, breached: boolean, at: number): CastleState {
  const activeWaves = { ...state.activeWaves };
  const wave = activeWaves[enemy.wave];
  const remaining = wave.remaining - 1;
  const lost = wave.breached || breached;
  if (remaining) activeWaves[enemy.wave] = { remaining, breached: lost };
  else delete activeWaves[enemy.wave];
  const blocked = !remaining && !lost;
  const hp = state.hp - Number(breached);
  return {
    ...state, activeWaves, hp,
    enemies: state.enemies.filter(({ id }) => id !== enemy.id),
    wear: breached ? { ...state.wear, [enemy.lane]: state.wear[enemy.lane] + 1 } : state.wear,
    defeated: state.defeated + Number(!breached),
    defended: state.defended + Number(blocked),
    siegeNotice: breached || blocked
      ? { kind: breached ? "breach" : "blocked", lane: enemy.lane, damage: Number(breached), at }
      : state.siegeNotice,
  };
}

function fireTower(state: CastleState, lane: Lane, at: number): CastleState {
  const tower = state.towers[lane];
  if (tower.readyAt > at) return state;
  const impactAt = at + SHOT_TRAVEL_MS;
  // Prioritize the enemy nearest the gate that can still be hit before it arrives.
  const target = state.enemies.find((enemy) =>
    enemy.lane === lane && enemy.arriveAt >= impactAt && castleEnemyProgress(enemy, at) >= RANGE_START,
  );
  if (!target) return state;
  const shot: CastleShot = {
    id: at * 2 + Number(lane === "east"), enemyId: target.id, lane, firedAt: at, impactAt,
    targetProgress: castleEnemyProgress(target, impactAt), damage: tower.level + (tower.fortified ? 2 : 0),
  };
  const cooldown = [0, 1_600, 1_100, 800][tower.level];
  return {
    ...state,
    towers: { ...state.towers, [lane]: { ...tower, fortified: false, readyAt: at + cooldown } },
    shots: [...state.shots, shot],
  };
}

function stepBattle(state: CastleState, at: number): CastleState {
  const spawnAt = state.wave.at + state.waveMember * ENEMY_SPACING_MS;
  let current = at === spawnAt ? spawnEnemy(state, at) : state;
  for (const shot of current.shots) {
    if (shot.impactAt !== at) continue;
    const enemy = current.enemies.find(({ id }) => id === shot.enemyId);
    if (!enemy) continue;
    const hp = enemy.hp - shot.damage;
    if (hp <= 0) current = resolveEnemy(current, enemy, false, at);
    else current = { ...current, enemies: current.enemies.map((e) => e.id === enemy.id ? { ...e, hp } : e) };
  }
  for (const enemy of current.enemies) {
    if (enemy.arriveAt > at) continue;
    current = resolveEnemy(current, enemy, true, at);
    if (!current.hp) return current;
  }
  if (current.shots.some((shot) => at - shot.impactAt >= IMPACT_EFFECT_MS)) {
    current = { ...current, shots: current.shots.filter((shot) => at - shot.impactAt < IMPACT_EFFECT_MS) };
  }
  for (const lane of LANES) current = fireTower(current, lane, at);
  return current;
}

function advanceCastle(state: CastleState, requestedAt: number): CastleState {
  let at = Math.min(state.roundEndsAt, requestedAt);
  if (at <= state.elapsed) return state;
  let current = state;
  // Spawn, cooldown and impact times share this grid, independent of render FPS and tab suspension.
  for (let step = (Math.floor(state.elapsed / STEP_MS) + 1) * STEP_MS; step <= at; step += STEP_MS) {
    current = stepBattle(current, step);
    if (current.hp === 0) { at = step; break; }
  }
  while (current.phase === "words" && current.orderEndsAt <= at && current.orderEndsAt < current.roundEndsAt) {
    const expires = current.orderEndsAt;
    current = beginOrder(current, current.sentence + 1, expires);
    current = { ...current, choiceNotice: { kind: "timeout", at: expires } };
  }
  if (!current.hp || at === current.roundEndsAt) {
    return { ...current, elapsed: at, phase: "ended", choices: [], correctChoice: null };
  }
  return { ...current, elapsed: at };
}

export function reduceCastle(state: CastleState, action: CastleAction): CastleState {
  if (state.phase === "ended" || !Number.isFinite(action.at) || action.at < state.elapsed) return state;
  const at = Math.floor(action.at);
  const current = advanceCastle(state, at);
  if (current.phase === "ended" || action.type === "tick") return current;

  if (action.type === "build") {
    if (current.phase !== "build" || action.sentence !== current.sentence) return current;
    const old = current.towers[action.lane];
    return beginOrder({
      ...current,
      towers: {
        ...current.towers,
        [action.lane]: { ...old, level: Math.min(MAX_TOWER_LEVEL, old.level + 1), fortified: old.level === MAX_TOWER_LEVEL },
      },
      choiceNotice: { kind: "build", lane: action.lane, at },
    }, current.sentence + 1, at);
  }

  if (current.phase !== "words" || !current.choices.some(({ id }) => id === action.choice)) return current;
  if (action.choice !== current.correctChoice) {
    return { ...current, choiceNotice: { kind: "wrong", id: action.choice, at } };
  }

  const position = current.position + 1;
  const passageIndex = current.sentence % current.passages.length;
  const newCredit = position > current.creditedPositions[passageIndex];
  const complete = position >= (castlePassage(current)?.words.length ?? 0);
  const next: CastleState = {
    ...current,
    phase: complete ? "build" : "words",
    position,
    earnedWords: current.earnedWords + Number(newCredit),
    creditedPositions: newCredit ? current.creditedPositions.map((n, i) => i === passageIndex ? position : n) : current.creditedPositions,
    completedSentences: current.completedSentences + Number(complete),
    choiceNotice: { kind: "word", id: action.choice, at },
  };
  return complete ? { ...next, choices: [], correctChoice: null } : { ...next, ...makeChoices(next) };
}

export const castleScore = ({ budget, earnedWords }: CastleState) =>
  budget ? Math.min(MAX_POINTS, Math.round(MAX_POINTS * earnedWords / budget)) : 0;

export function castleResult(state: CastleState, durationMs: number): ArcadeRoundResult {
  return {
    correctAnswers: castleScore(state),
    totalAttempts: MAX_POINTS,
    durationMs,
    recap: [
      { label: "คำที่เรียงถูก", value: String(state.earnedWords) },
      { label: "ประโยคที่เรียงเสร็จ", value: String(state.completedSentences) },
      { label: "ระลอกที่กันได้", value: String(state.defended) },
      { label: "ศัตรูที่ป้อมหยุดได้", value: String(state.defeated) },
      { label: "กำแพงเหลือ", value: `${state.hp}/${CASTLE_MAX_HP}` },
    ],
  };
}
