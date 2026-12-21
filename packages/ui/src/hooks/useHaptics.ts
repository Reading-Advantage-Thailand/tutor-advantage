"use client";

import { useCallback, useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

export const HAPTICS_MUTE_KEY = "app-haptics-muted";

export type HapticImpactStyle = "light" | "medium";
export type HapticNotifyType = "success" | "warning";

const PATTERNS = {
  light: [8],
  medium: [14],
  success: [12, 45, 20],
  warning: [18, 60, 18],
} as const;

export interface UseHapticsReturn {
  impact: (style?: HapticImpactStyle) => void;
  notify: (type?: HapticNotifyType) => void;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  supported: boolean;
}

function readStoredMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(HAPTICS_MUTE_KEY) === "true";
  } catch {
    return false;
  }
}

function isFinePointerDesktop(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(pointer: fine)").matches;
}

/**
 * Calm, brief tactile vibration feedback for mobile touch devices.
 * Automatically no-ops when unsupported (e.g., iOS Safari), on fine-pointer desktops,
 * under `prefers-reduced-motion: reduce`, or when muted via `localStorage["app-haptics-muted"]`.
 */
export function useHaptics(): UseHapticsReturn {
  const reducedMotion = useReducedMotion();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabledState] = useState(true);

  useEffect(() => {
    setSupported(typeof navigator !== "undefined" && typeof navigator.vibrate === "function");
    setEnabledState(!readStoredMuted());
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(HAPTICS_MUTE_KEY, String(!next));
    } catch {
      // Storage blocked in private mode — keep in-memory state.
    }
  }, []);

  const vibratePattern = useCallback(
    (pattern: readonly number[]) => {
      if (!supported || !enabled || reducedMotion || isFinePointerDesktop()) return;
      try {
        navigator.vibrate([...pattern]);
      } catch {
        // Ignore platform errors.
      }
    },
    [enabled, reducedMotion, supported],
  );

  const impact = useCallback(
    (style: HapticImpactStyle = "light") => vibratePattern(PATTERNS[style]),
    [vibratePattern],
  );

  const notify = useCallback(
    (type: HapticNotifyType = "success") => vibratePattern(PATTERNS[type]),
    [vibratePattern],
  );

  return { impact, notify, enabled, setEnabled, supported };
}
