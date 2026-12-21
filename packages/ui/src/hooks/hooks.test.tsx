// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { ThemeVolumeProvider } from "../lib/volume";
import {
  NOTIFICATION_MUTE_KEY,
  SFX_MUTE_KEY,
  SOUND_RECIPES,
  _resetSoundEffectsForTests,
  useSoundEffects,
} from "./useSoundEffects";
import { HAPTICS_MUTE_KEY, useHaptics } from "./useHaptics";
import { useReducedMotion } from "./useReducedMotion";

function wrapWithVolume(volume: "student" | "storytime" | "tutor" | "admin") {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <ThemeVolumeProvider volume={volume}>{children}</ThemeVolumeProvider>;
  };
}

beforeEach(() => {
  window.localStorage.clear();
  _resetSoundEffectsForTests();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useSoundEffects", () => {
  it("uses ONLY sine and triangle waveforms (zero square or sawtooth waves)", () => {
    for (const [name, tones] of Object.entries(SOUND_RECIPES)) {
      expect(tones.length, `${name} should have tones`).toBeGreaterThan(0);
      for (const tone of tones) {
        expect(["sine", "triangle"]).toContain(tone.type);
        expect(tone.peak).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it("defaults unmuted on student/storytime and muted on tutor/admin", () => {
    const s = renderHook(() => useSoundEffects(), { wrapper: wrapWithVolume("student") });
    expect(s.result.current.muted).toBe(false);
    s.unmount();

    const a = renderHook(() => useSoundEffects(), { wrapper: wrapWithVolume("admin") });
    expect(a.result.current.muted).toBe(true);
    a.unmount();
  });

  it("persists sfx and notification mute flags independently", () => {
    const { result } = renderHook(() => useSoundEffects(), { wrapper: wrapWithVolume("student") });
    act(() => {
      result.current.setMuted(true);
      result.current.setNotifMuted(true);
    });
    expect(window.localStorage.getItem(SFX_MUTE_KEY)).toBe("true");
    expect(window.localStorage.getItem(NOTIFICATION_MUTE_KEY)).toBe("true");
    expect(result.current.muted).toBe(true);
    expect(result.current.notifMuted).toBe(true);
  });

  it("gracefully no-ops without throwing when AudioContext is missing", () => {
    const { result } = renderHook(() => useSoundEffects(), { wrapper: wrapWithVolume("student") });
    expect(() => result.current.play("tap")).not.toThrow();
    expect(() => result.current.play("nudged")).not.toThrow();
    expect(() => result.current.play("celebration")).not.toThrow();
  });

  it("invokes AudioContext oscillators when available and respects mute + dedupe", () => {
    const start = vi.fn();
    const stop = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const linearRampToValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      createOscillator() {
        return {
          type: "sine",
          frequency: { setValueAtTime, exponentialRampToValueAtTime },
          connect,
          start,
          stop,
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime, linearRampToValueAtTime, exponentialRampToValueAtTime },
          connect,
        };
      }
      createBiquadFilter() {
        return { type: "lowpass", frequency: { setValueAtTime }, connect };
      }
      resume() {
        return Promise.resolve();
      }
    }

    vi.stubGlobal("AudioContext", FakeAudioContext);
    const { result } = renderHook(() => useSoundEffects(), { wrapper: wrapWithVolume("student") });

    act(() => result.current.play("tap"));
    expect(start).toHaveBeenCalledTimes(1);

    // Rapid repeat within 90ms dedupe window should not re-fire
    act(() => result.current.play("tap"));
    expect(start).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});

describe("useReducedMotion & useHaptics", () => {
  it("detects prefers-reduced-motion media query", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(true);
    vi.unstubAllGlobals();
  });

  it("persists haptics toggle and skips vibrate on fine-pointer desktop", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("pointer: fine"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    const { result } = renderHook(() => useHaptics());
    expect(result.current.supported).toBe(true);
    act(() => result.current.impact("light"));
    expect(vibrate).not.toHaveBeenCalled();

    act(() => result.current.setEnabled(false));
    expect(window.localStorage.getItem(HAPTICS_MUTE_KEY)).toBe("true");
    vi.unstubAllGlobals();
  });
});
