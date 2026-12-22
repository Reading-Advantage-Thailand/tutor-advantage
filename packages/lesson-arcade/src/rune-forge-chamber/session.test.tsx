// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArcadeGameProps } from "../contracts";
import { FORGE_QUENCH_MS } from "./model";
import RuneForgeChamber, { RuneForgePractice } from "./index";

vi.mock("../three/ThreeStage", () => ({
  ThreeStage: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div data-mock-stage="" className={className}>
      {children}
    </div>
  ),
}));

const items = [
  { term: "We read books", thaiTranslation: "พวกเราอ่านหนังสือ" },
  { term: "Stars shine bright", thaiTranslation: "ดวงดาวส่องสว่าง" },
];

let host: HTMLDivElement;
let root: Root;
let elapsed = 0;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  elapsed = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderGame(overrides: Partial<ArcadeGameProps> = {}) {
  const props: ArcadeGameProps = {
    items,
    seed: 32,
    durationMs: 60_000,
    elapsedMs: elapsed,
    ended: false,
    mode: "play",
    getElapsedMs: () => elapsed,
    audioEnabled: false,
    onComplete: vi.fn(),
    ...overrides,
  };
  act(() => root.render(<RuneForgeChamber {...props} />));
  return props;
}

function clickRune(selector: string) {
  const button = host.querySelector<HTMLButtonElement>(selector);
  expect(button, `expected button matching ${selector}`).not.toBeNull();
  expect(button!.disabled).toBe(false);
  act(() => button!.click());
}

describe("RuneForgeChamber session & modes", () => {
  it("runs Solo practice first on the same ThreeStage, keeps progress on wrong tap, and excludes practice points", () => {
    const onPracticeComplete = vi.fn();
    const onComplete = vi.fn();
    renderGame({ onPracticeComplete, onComplete });

    const board = host.querySelector("[data-testid='rune-forge-chamber-v3']");
    expect(board?.getAttribute("data-motion")).toBe("full");
    expect(board?.getAttribute("data-practice")).toBe("true");
    const stageNode = host.querySelector("[data-mock-stage]");
    expect(stageNode).not.toBeNull();

    // 2D fallback renders with flat v3 WebP asset paths
    const flat = host.querySelector("[data-forge-flat]");
    expect(flat).not.toBeNull();
    const imgSrcs = [...flat!.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(imgSrcs).toEqual(
      expect.arrayContaining([
        "/games/v3/rune-forge-chamber/portrait.webp",
        "/games/v3/rune-forge-chamber/actor.webp",
        "/games/v3/rune-forge-chamber/anvil.webp",
        "/games/v3/rune-forge-chamber/ember.webp",
      ]),
    );

    // Tap first guided word, then tap wrong word — forged word must remain intact!
    clickRune("button[data-forge-rune][data-cue]");
    expect(board?.getAttribute("data-position")).toBe("1");
    clickRune("button[data-forge-rune]:not([data-cue])");
    expect(board?.getAttribute("data-position")).toBe("1");
    expect(host.querySelector("button[data-error='true']")).not.toBeNull();

    // Finish second word -> quench finale -> after 850ms seamlessly enters real lesson
    clickRune("button[data-forge-rune][data-cue]");
    expect(board?.getAttribute("data-phase")).toBe("quench");
    expect(board?.getAttribute("data-stage")).toBe("3");
    expect(flat?.getAttribute("data-stage")).toBe("3");
    expect(host.querySelector("[data-testid='forge-flat-trophies']")).not.toBeNull();
    expect(host.querySelector("[data-testid='forge-quench-banner']")).not.toBeNull();
    expect(onPracticeComplete).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(FORGE_QUENCH_MS + 20));
    expect(onPracticeComplete).toHaveBeenCalledTimes(1);
    expect(host.querySelector("[data-mock-stage]")).toBe(stageNode); // Same mounted ThreeStage!
    expect(board?.getAttribute("data-practice")).toBeNull();
    expect(board?.getAttribute("data-position")).toBe("0");

    // End immediately -> score must be 0 (practice excluded) and onComplete fires strictly once
    elapsed = 300;
    renderGame({ ended: true, onPracticeComplete, onComplete });
    renderGame({ ended: true, onPracticeComplete, onComplete });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ correctAnswers: 0, totalAttempts: 10, durationMs: 300 }),
    );
  });

  it("supports 1-9 keyboard shortcuts for forging runes and ignores shortcuts inside <select>", () => {
    const onComplete = vi.fn();
    renderGame({ onComplete });

    const firstSentence = host.querySelector("[data-testid='rune-forge-chamber-v3']");
    expect(firstSentence?.getAttribute("data-phase")).toBe("forging");

    // Open graphics menu select and verify pressing '1' inside <select> does NOT forge a rune
    const select = document.createElement("select");
    host.append(select);
    act(() => {
      select.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    });
    expect(firstSentence?.getAttribute("data-position")).toBe("0");
    select.remove();

    // Forge full sentence using keyboard keys 1..4 matching the exact target word
    const expectedWords = host.textContent?.includes("พวกเราอ่านหนังสือ")
      ? ["We", "read", "books"]
      : ["Stars", "shine", "bright"];

    for (const word of expectedWords) {
      elapsed += 200;
      const buttons = [...host.querySelectorAll<HTMLButtonElement>("button[data-forge-rune]")];
      const idx = buttons.findIndex((btn) => btn.querySelector("span:last-child")?.textContent === word);
      expect(idx).toBeGreaterThanOrEqual(0);
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: String(idx + 1), bubbles: true }));
      });
    }

    expect(firstSentence?.getAttribute("data-phase")).toBe("quench");
    expect(host.querySelector("[data-testid='forge-relics-count']")?.textContent).toContain("1");

    elapsed += FORGE_QUENCH_MS;
    renderGame({ onComplete });
    expect(firstSentence?.getAttribute("data-phase")).toBe("forging");
    expect(firstSentence?.getAttribute("data-sentence")).toBe("1");

    elapsed = 60_000;
    renderGame({ ended: true, onComplete });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        correctAnswers: 5,
        totalAttempts: 10,
        durationMs: 60_000,
      }),
    );
  });

  it("completes teacher classroom demo strictly once after the first relic finishes quenching", () => {
    const onDemoComplete = vi.fn();
    const onComplete = vi.fn();
    renderGame({ mode: "teacher", onDemoComplete, onComplete });

    const expectedWords = host.textContent?.includes("พวกเราอ่านหนังสือ")
      ? ["We", "read", "books"]
      : ["Stars", "shine", "bright"];

    for (const word of expectedWords) {
      elapsed += 200;
      const btn = [...host.querySelectorAll<HTMLButtonElement>("button[data-forge-rune]")].find(
        (b) => b.querySelector("span:last-child")?.textContent === word,
      );
      expect(btn).toBeDefined();
      act(() => btn!.click());
    }

    expect(host.querySelector("[data-phase='quench']")).not.toBeNull();
    expect(onDemoComplete).not.toHaveBeenCalled();

    elapsed += FORGE_QUENCH_MS;
    renderGame({ mode: "teacher", onDemoComplete, onComplete });
    expect(onDemoComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("runs tutorial auto-play loop and RuneForgePractice countdown demo cleanly", () => {
    const onDemoComplete = vi.fn();
    act(() => root.render(<RuneForgePractice autoDemo onComplete={onDemoComplete} />));

    const buttons = [...host.querySelectorAll<HTMLButtonElement>("button[data-forge-rune]")];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    expect(buttons.every((b) => b.disabled)).toBe(true);

    // Auto-forges both practice words + 850ms quench -> calls onComplete once
    act(() => vi.advanceTimersByTime(550));
    expect(host.querySelector("[data-position='1']")).not.toBeNull();
    act(() => vi.advanceTimersByTime(550));
    expect(host.querySelector("[data-phase='quench']")).not.toBeNull();
    expect(onDemoComplete).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(FORGE_QUENCH_MS + 20));
    expect(onDemoComplete).toHaveBeenCalledTimes(1);

    // Full tutorial mode auto-loops across real lesson sentences (step each chained effect timer)
    renderGame({ mode: "tutorial" });
    for (let step = 0; step < 3; step++) {
      act(() => vi.advanceTimersByTime(700));
    }
    expect(host.querySelector("[data-phase='quench']")).not.toBeNull();
    act(() => vi.advanceTimersByTime(FORGE_QUENCH_MS + 50));
    expect(host.querySelector("[data-sentence='1']")).not.toBeNull();
    expect(host.querySelector("[data-phase='forging']")).not.toBeNull();
  });

  it("renders a warm Thai empty notice when a lesson has no usable sentences", () => {
    renderGame({ items: [{ term: " — " }] });
    expect(host.textContent).toContain("ยังไม่มีประโยคสำหรับเตาหลอมเวทมนตร์");
  });
});
