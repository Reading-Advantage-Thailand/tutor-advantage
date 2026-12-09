import {
  RUNE_CAST_MS,
  RUNE_GUARD_CONTACT_MS,
  RUNE_GUARD_HIT_MS,
  RUNE_MISS_MS,
  RUNE_STRIKE_HIT_MS,
  RUNE_WRONG_HIT_MS,
} from "../../rune-match/model";

export type RunePoint = { x: number; y: number; z: number };
export type RuneVisualState = {
  hearts: number;
  bossHp: number;
  matched: number;
  guardTurn: boolean;
  selection: number | null;
  columns: number;
  event: { id: number; kind: "strike" | "guard" | "wrong"; from: number; ageMs: number } | null;
};
export const RUNE_VIEW = { minWidth: 6.35, minHeight: 3.65, targetY: 1.41, pitch: 0.18 };
export const RUNE_GOLEM = { x: 1.04, y: 0.12, z: -0.45 };
export const RUNE_CASTER = { x: -1.58, y: 0, z: 1.2 };
export const RUNE_CORE_POINT = { x: RUNE_GOLEM.x, y: RUNE_GOLEM.y + 1.34, z: RUNE_GOLEM.z + 0.51 };
export const RUNE_SHIELD_POINT = { x: -0.99, y: 1.07, z: 1.48 };
export const RUNE_CASTER_HIT = { x: RUNE_CASTER.x, y: 0.83, z: RUNE_CASTER.z + 0.17 };
export const RUNE_ENEMY_CAST = { x: -0.29, y: 1.43, z: 0.06 };
export function runePadPoint(index: number, columns: number): RunePoint {
  return { x: RUNE_CASTER.x + (columns < 2 ? 0 : index === 0 ? -0.33 : 0.33), y: 0.87, z: RUNE_CASTER.z + 0.02 };
}
export function runeViewSpan(w: number, h: number) {
  const hOverW = h / Math.max(1, w);
  const portraitZoom = 1 + 0.15 * ease((hOverW - 0.89) / 0.51);
  return Math.max(RUNE_VIEW.minHeight, (RUNE_VIEW.minWidth * hOverW) / portraitZoom);
}
export function runeScreenPoint(p: RunePoint, w: number, h: number) {
  const span = runeViewSpan(w, h);
  const elevation = (p.y - RUNE_VIEW.targetY) * Math.cos(RUNE_VIEW.pitch) - p.z * Math.sin(RUNE_VIEW.pitch);
  return { x: 0.5 + (p.x * h) / (span * w), y: 0.5 - elevation / span };
}
export const runeArmorLoss = (hp: number) => Number(hp <= 7) + Number(hp <= 4) + Number(hp <= 1);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const n = clamp(x);
  return n * n * (3 - 2 * n);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type RuneTone = "cyan" | "gold" | "ember" | "reflect";
export const RUNE_SPELL_COLORS: Record<RuneTone, number> = {
  cyan: 0x7bf2fa,
  gold: 0xffd17a,
  ember: 0xff8753,
  reflect: 0x94fff4,
};
type Missile = { point: RunePoint; trail: RunePoint[]; angle: number; tone: RuneTone; scale: number };
type Impact = { point: RunePoint; kind: "strike" | "catch" | "hit"; progress: number };
function shot(a: RunePoint, b: RunePoint, t: number, arch: number, tone: RuneTone, motion: boolean): Missile {
  const at = (f: number) => {
    const k = clamp(f);
    return {
      x: mix(a.x, b.x, k),
      y: mix(a.y, b.y, k) + Math.sin(k * Math.PI) * arch,
      z: mix(a.z, b.z, k) + Math.sin(k * Math.PI) * 0.15,
    };
  };
  const k = clamp(t),
    f = motion ? k : k < 0.23 ? 0.02 : k < 0.76 ? 0.52 : 0.94,
    point = at(f);
  const trail = motion ? [0.07, 0.14, 0.22, 0.3].filter((offset) => f > offset).map((offset) => at(f - offset)) : [];
  const before = at(f - 0.01),
    after = at(f + 0.01);
  return {
    point,
    trail,
    angle: Math.atan2(after.y - before.y, after.x - before.x),
    tone,
    scale: tone === "ember" ? 1.24 : tone === "reflect" ? 1.2 : 1,
  };
}
export function runeBattleFrame(s: RuneVisualState, motion = true) {
  const e = s.event,
    age = Math.max(0, e?.ageMs ?? 0),
    wrong = e?.kind === "wrong",
    guard = e?.kind === "guard";
  const hitAt = wrong ? RUNE_WRONG_HIT_MS : guard ? RUNE_GUARD_HIT_MS : RUNE_STRIKE_HIT_MS;
  const hp = s.bossHp + Number(!!e && !wrong && age < hitAt);
  const hearts = s.hearts + Number(wrong && age < hitAt);
  const activePad = e?.from ?? s.selection;
  const pad = runePadPoint(activePad ?? 0, s.columns);
  pad.y += 0.091;
  let charge = s.guardTurn ? 0.9 : 0,
    telegraph = charge,
    shield = 0,
    cast = 0,
    recoil = 0,
    casterHit = 0;
  let missile: Missile | null = null,
    impact: Impact | null = null;
  if (e) {
    if (wrong || guard) {
      const launch = wrong ? 165 : 45,
        contact = wrong ? RUNE_WRONG_HIT_MS : RUNE_GUARD_CONTACT_MS;
      charge =
        age < launch
          ? (s.guardTurn ? 0.9 : 0.14) + (s.guardTurn ? 0.1 : 0.86) * ease(age / launch)
          : 1 - ease((age - launch) / 260);
      telegraph = age < launch ? charge : 0;
      if (age >= launch && age < contact)
        missile = shot(
          RUNE_ENEMY_CAST,
          wrong ? RUNE_CASTER_HIT : RUNE_SHIELD_POINT,
          (age - launch) / (contact - launch),
          0.21,
          "ember",
          motion,
        );
      if (guard) {
        shield = age < contact ? 0.22 + 0.78 * ease(age / (contact * 0.75)) : 1 - ease((age - contact - 135) / 270);
        cast = 1 - ease(age / 300);
        if (age >= contact && age < contact + 120)
          impact = { point: RUNE_SHIELD_POINT, kind: "catch", progress: (age - contact) / 120 };
        if (age >= contact && age < RUNE_GUARD_HIT_MS)
          missile = shot(
            RUNE_SHIELD_POINT,
            RUNE_CORE_POINT,
            (age - contact) / (RUNE_GUARD_HIT_MS - contact),
            0.25,
            "reflect",
            motion,
          );
      }
    } else {
      cast = 1 - ease(age / 300);
      if (age >= 45 && age < RUNE_STRIKE_HIT_MS)
        missile = shot(
          pad,
          RUNE_CORE_POINT,
          (age - 45) / (RUNE_STRIKE_HIT_MS - 45),
          0.31,
          activePad === 1 ? "gold" : "cyan",
          motion,
        );
    }
    if (age >= hitAt) {
      const p = (age - hitAt) / (wrong ? 380 : 240);
      if (p < 1)
        impact = { point: wrong ? RUNE_CASTER_HIT : RUNE_CORE_POINT, kind: wrong ? "hit" : "strike", progress: p };
      const hit = motion ? Math.sin(Math.min(1, Math.max(0.1, p)) * Math.PI) : Number(p < 0.85) * 0.75;
      if (wrong) casterHit = hit;
      else recoil = hit;
    }
  }
  const collapse =
    hp > 0 ? 0 : e && !wrong ? (motion ? ease((age - hitAt) / (RUNE_CAST_MS - hitAt - 20)) : Number(age >= hitAt)) : 1;
  return { hp, hearts, activePad, charge, telegraph, recoil, collapse, shield, cast, casterHit, missile, impact };
}
/** Interpolate visible travel but wait for each model-published impact/reveal boundary. */
export function runeFrameState(s: RuneVisualState, leadMs: number): RuneVisualState {
  const e = s.event;
  if (!e || leadMs <= 0) return s;
  const limits =
    e.kind === "wrong"
      ? [RUNE_WRONG_HIT_MS, RUNE_MISS_MS]
      : e.kind === "guard"
        ? [RUNE_GUARD_CONTACT_MS, RUNE_GUARD_HIT_MS, RUNE_CAST_MS]
        : [RUNE_STRIKE_HIT_MS, RUNE_CAST_MS];
  const boundary = limits.find((n) => n > e.ageMs);
  return {
    ...s,
    event: {
      ...e,
      ageMs: Math.min(boundary === undefined ? e.ageMs : boundary - 0.01, e.ageMs + Math.min(99, leadMs)),
    },
  };
}
