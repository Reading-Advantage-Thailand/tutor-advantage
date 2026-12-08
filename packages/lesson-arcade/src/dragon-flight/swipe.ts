import type { GateSide } from "./model";

export const DRAGON_SWIPE_DISTANCE = 44;
export const DRAGON_SWIPE_EDGE = 24;

export function dragonSwipeSide(deltaX: number, deltaY: number, minimumDistance = DRAGON_SWIPE_DISTANCE): GateSide | null {
  const horizontal = Math.abs(deltaX);
  if (horizontal < minimumDistance || horizontal <= Math.abs(deltaY) * 1.25) return null;
  return deltaX < 0 ? 0 : 1;
}
