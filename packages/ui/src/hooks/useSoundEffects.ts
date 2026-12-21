"use client";

import { useCallback, useEffect, useState } from "react";
import { useThemeVolume } from "../lib/volume";

export const SFX_MUTE_KEY = "app-sfx-muted";
export const NOTIFICATION_MUTE_KEY = "app-notif-muted";

export type SoundEffectName =
  | "tap"
  | "select"
  | "submit"
  | "correct"
  | "incorrect"
  | "star"
  | "celebration"
  | "phaseChange"
  | "nudged"
  | "notification";

const REPEAT_GAP_MS = 90;
const STALE_AFTER_MS = 250;
const LOWPASS_HZ = 2800;

let sharedCtx: AudioContext | null = null;
let unlockAttached = false;
const lastPlayedAt = new Map<SoundEffectName, number>();

type AudioWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

function getOrCreateContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as AudioWindow;
  const Ctor = win.AudioContext || win.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function attachUnlockListeners() {
  if (typeof window === "undefined" || unlockAttached) return;
  unlockAttached = true;
  const handler = () => {
    try {
      getOrCreateContext();
    } catch {
      // Best effort unlock.
    }
  };
  window.addEventListener("pointerdown", handler, { capture: true, passive: true });
  window.addEventListener("touchend", handler, { capture: true, passive: true });
  window.addEventListener("keydown", handler, { capture: true, passive: true });
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  delaySec?: number;
  durationSec: number;
  type: "sine" | "triangle"; // Strictly sine / triangle — NEVER square or sawtooth!
  peak: number;
}

function playTones(tones: readonly ToneSpec[]) {
  const ctx = getOrCreateContext();
  if (!ctx) return;
  const baseTime = ctx.currentTime;
  const filter = ctx.createBiquadFilter?.();
  if (filter) {
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(LOWPASS_HZ, baseTime);
    filter.connect(ctx.destination);
  }
  const dest = filter ?? ctx.destination;

  for (const t of tones) {
    const start = baseTime + (t.delaySec ?? 0);
    const attack = Math.min(0.012, t.durationSec * 0.25);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = t.type;
    osc.frequency.setValueAtTime(t.freq, start);
    if (t.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(t.endFreq, start + t.durationSec);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(t.peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + t.durationSec);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + t.durationSec + 0.02);
  }
}

/** Synthesized calm kid-safe sound palette (pure Web Audio API, zero external files). */
export const SOUND_RECIPES: Readonly<Record<SoundEffectName, readonly ToneSpec[]>> = {
  tap: [{ freq: 660, durationSec: 0.055, type: "sine", peak: 0.09 }],
  select: [{ freq: 660, durationSec: 0.055, type: "sine", peak: 0.09 }],
  submit: [
    { freq: 784, durationSec: 0.08, type: "sine", peak: 0.12 },
    { freq: 988, delaySec: 0.055, durationSec: 0.09, type: "sine", peak: 0.12 },
  ],
  correct: [
    { freq: 523.25, durationSec: 0.12, type: "triangle", peak: 0.14 },
    { freq: 659.25, delaySec: 0.08, durationSec: 0.12, type: "triangle", peak: 0.15 },
    { freq: 783.99, delaySec: 0.16, durationSec: 0.22, type: "triangle", peak: 0.16 },
  ],
  // Warm descending interval — non-punitive, never a harsh buzzer.
  incorrect: [
    { freq: 392, endFreq: 330, durationSec: 0.24, type: "triangle", peak: 0.11 },
  ],
  star: [
    { freq: 1046.5, durationSec: 0.16, type: "sine", peak: 0.12 },
    { freq: 1567.98, delaySec: 0.05, durationSec: 0.17, type: "sine", peak: 0.13 },
  ],
  celebration: [
    { freq: 523.25, durationSec: 0.14, type: "sine", peak: 0.14 },
    { freq: 659.25, delaySec: 0.1, durationSec: 0.14, type: "sine", peak: 0.15 },
    { freq: 783.99, delaySec: 0.2, durationSec: 0.14, type: "sine", peak: 0.16 },
    { freq: 1046.5, delaySec: 0.3, durationSec: 0.26, type: "sine", peak: 0.18 },
  ],
  phaseChange: [
    { freq: 523.25, durationSec: 0.12, type: "sine", peak: 0.11 },
    { freq: 659.25, delaySec: 0.09, durationSec: 0.16, type: "sine", peak: 0.11 },
  ],
  // Dual sine gentle chime replacing legacy square-wave nudge.
  nudged: [
    { freq: 880, durationSec: 0.12, type: "sine", peak: 0.13 },
    { freq: 1046.5, delaySec: 0.08, durationSec: 0.14, type: "sine", peak: 0.14 },
  ],
  notification: [
    { freq: 880, durationSec: 0.32, type: "sine", peak: 0.14 },
    { freq: 1108.73, delaySec: 0.1, durationSec: 0.36, type: "sine", peak: 0.15 },
  ],
};

function readBoolStorage(key: string, defaultValue: boolean): boolean {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === "true";
  } catch {
    return defaultValue;
  }
}

function writeBoolStorage(key: string, value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage blocked — keep in-memory state.
  }
}

/** Reset internal dedupe/context caches (useful in unit tests). */
export function _resetSoundEffectsForTests(): void {
  lastPlayedAt.clear();
  sharedCtx = null;
  unlockAttached = false;
}

export interface UseSoundEffectsReturn {
  play: (name: SoundEffectName, queuedAtMs?: number) => void;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  notifMuted: boolean;
  setNotifMuted: (muted: boolean) => void;
  unlock: () => void;
}

/**
 * Lightweight Web Audio API sound synthesizer hook.
 * - Zero audio file downloads, strictly `sine` & `triangle` waveforms.
 * - Default unmuted on `student` / `storytime`; default muted on `tutor` / `admin`.
 * - Persists `app-sfx-muted` and preserves legacy `app-notif-muted`.
 * - Safe SSR/test no-op when Web Audio is unavailable.
 */
export function useSoundEffects(): UseSoundEffectsReturn {
  const volume = useThemeVolume();
  const defaultMuted = volume === "tutor" || volume === "admin";
  const [muted, setMutedState] = useState(defaultMuted);
  const [notifMuted, setNotifMutedState] = useState(false);

  useEffect(() => {
    setMutedState(readBoolStorage(SFX_MUTE_KEY, defaultMuted));
    setNotifMutedState(readBoolStorage(NOTIFICATION_MUTE_KEY, false));
    attachUnlockListeners();
  }, [defaultMuted]);

  const setMuted = useCallback((next: boolean) => {
    setMutedState(next);
    writeBoolStorage(SFX_MUTE_KEY, next);
  }, []);

  const setNotifMuted = useCallback((next: boolean) => {
    setNotifMutedState(next);
    writeBoolStorage(NOTIFICATION_MUTE_KEY, next);
  }, []);

  const unlock = useCallback(() => {
    try {
      getOrCreateContext();
    } catch {
      // Ignore unsupported environments.
    }
  }, []);

  const play = useCallback(
    (name: SoundEffectName, queuedAtMs?: number) => {
      if (typeof window === "undefined") return;
      if (name === "notification" ? notifMuted : muted) return;

      const now = Date.now();
      if (queuedAtMs !== undefined && now - queuedAtMs > STALE_AFTER_MS) {
        return;
      }
      const prev = lastPlayedAt.get(name) ?? 0;
      if (now - prev < REPEAT_GAP_MS) {
        return;
      }
      lastPlayedAt.set(name, now);

      try {
        playTones(SOUND_RECIPES[name]);
      } catch {
        // Sound is best-effort and must never throw.
      }
    },
    [muted, notifMuted],
  );

  return { play, muted, setMuted, notifMuted, setNotifMuted, unlock };
}
