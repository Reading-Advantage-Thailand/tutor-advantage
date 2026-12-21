export {
  PRIMITIVES,
  FONT_SYSTEM,
  FONT_MONO_SYSTEM,
  EASING,
  Z_INDEX,
  TUTOR_PRESENTER_Z_INDEX,
  SAFE_AREAS,
  THAI_LINE_HEIGHTS_STANDARD,
  THAI_LINE_HEIGHTS_ADMIN,
  SHARED_SEMANTIC_LIGHT,
  SHARED_SEMANTIC_DARK,
  ADVENTURE_PATH_LIGHT,
  ADVENTURE_PATH_DARK,
  DERIVED_ALIASES,
  VOLUMES,
  LEGACY_GAMES_COMPAT_LIGHT,
  LEGACY_GAMES_COMPAT_DARK,
  BRAND_CONTRAST_EXCEPTIONS,
  FROZEN_LEGACY_TOKEN_NAMES,
  type ThemeVolume,
  type ThemeMode,
  type TokenMap,
  type VolumeThemeTokens,
  type VolumeDefinition,
} from "./tokens.js";

import { VOLUMES, type ThemeMode, type ThemeVolume, type TokenMap } from "./tokens.js";

/** Return the flat resolved token map for a specific volume dial and theme mode. */
export function getVolumeTokens(volume: ThemeVolume, mode: ThemeMode): TokenMap {
  return VOLUMES[volume][mode].tokens;
}

/** Answer tile token bundle shared by Student phone and Tutor presenter. */
export const ANSWER_TILE_KEYS = ["a", "b", "c", "d"] as const;
export type AnswerTileKey = (typeof ANSWER_TILE_KEYS)[number];

export const ANSWER_TILE_SHAPES: Readonly<Record<AnswerTileKey, "triangle" | "diamond" | "circle" | "square">> = {
  a: "triangle",
  b: "diamond",
  c: "circle",
  d: "square",
};
