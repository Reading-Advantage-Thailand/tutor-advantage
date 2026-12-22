// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLiveRoundStartedAt } from "@/lib/games/roundClock";
import { AdvantageArcadeRuntime } from "./AdvantageArcadeRuntime";

// Mount the real shared game immediately, bypassing only Next's dynamic chunk loader.
vi.mock("./gameRegistry", async () => {
  const { default: RuneForgeChamber } = await import("@tutor-advantage/lesson-arcade/rune-forge-chamber");
  const { createStudentArcadeGame } = await import("./StudentArcadeGame");
  return {
    ArcadeGames: { RuneForgeChamberGame: createStudentArcadeGame("rune-forge-chamber", RuneForgeChamber) },
    GameErrorBoundary: ({ children }: { children: ReactNode }) => children,
    isGameLoaded: () => true,
    preloadGame: () => Promise.resolve(true),
    resolveGameId: (id: string) => id,
  };
});

describe("Rune Forge Chamber Lesson handoff", () => {
  let host: HTMLDivElement;
  let root: Root;
  const submit = vi.fn();
  const unplayed = vi.fn();

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    localStorage.setItem("lesson-arcade.graphics", "2d");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    submit.mockClear();
    unplayed.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    setLiveRoundStartedAt(null);
    localStorage.removeItem("lesson-arcade.graphics");
    host.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function render(roundClosed = false, autoStart = true) {
    // A reconnect can deliver the same article as a freshly parsed object.
    act(() => root.render(
      <AdvantageArcadeRuntime
        gameId="rune-forge-chamber"
        category="sentence"
        articleData={{
          sentences: [
            { sentence: "We forge the blade", translation: "พวกเราตีดาบ" },
            { sentence: "We heat the iron", translation: "พวกเราเผาเหล็ก" },
          ],
        }}
        autoStart={autoStart}
        roundClosed={roundClosed}
        onRoundUnplayed={unplayed}
        onComplete={submit}
      />,
    ));
  }

  function activeWords() {
    return host.textContent?.includes("พวกเราตีดาบ")
      ? ["We", "forge", "the", "blade"]
      : ["We", "heat", "the", "iron"];
  }

  function choose(word: string) {
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button[data-forge-rune]"))
      .find((candidate) => candidate.querySelector("span:last-child")?.textContent === word);
    expect(button).toBeDefined();
    act(() => button!.click());
  }

  it("submits forged words once on teacher stop, including a tap after the latest clock frame", () => {
    render();
    const words = activeWords();
    choose(words[0]);
    act(() => { vi.advanceTimersByTime(2_073); });
    render();
    expect(host.querySelector("[data-position]")?.getAttribute("data-position")).toBe("1");
    choose(words[1]);
    render(true);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 3,
      correct: 3,
      total: 10,
      durationMs: 2_073,
      recap: expect.arrayContaining([{ label: "คำที่หลอมถูก", value: "2" }]),
    }));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
      vi.advanceTimersByTime(60_000);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(unplayed).not.toHaveBeenCalled();
  });

  it("honors the resumed round budget and submits after expiry with a forged relic", () => {
    setLiveRoundStartedAt(performance.now() - 40_000);
    render();
    expect(host.querySelector('[data-testid="forge-round-clock"]')?.textContent).toContain("20 วิ");
    for (const word of activeWords()) choose(word);
    expect(host.querySelector("[data-phase]")?.getAttribute("data-phase")).toBe("quench");
    act(() => { vi.advanceTimersByTime(900); });
    expect(host.querySelector("[data-sentence]")?.getAttribute("data-sentence")).toBe("1");
    act(() => { vi.advanceTimersByTime(19_100); });
    expect(host.querySelector('[data-testid="arcade-round-end"]')).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(3_000); });
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 5,
      correct: 5,
      total: 10,
      durationMs: 20_000,
      recap: expect.arrayContaining([{ label: "ศาสตราที่ตีสำเร็จ", value: "1" }]),
    }));
    render(true);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("runs Solo practice first on the same board and excludes practice words from the lesson score", () => {
    render(false, false);
    const board = host.querySelector('[data-testid="rune-forge-chamber-v3"]');
    expect(board?.getAttribute("data-practice")).toBe("true");
    for (let step = 0; step < 2; step++) {
      const cue = host.querySelector<HTMLButtonElement>("button[data-forge-rune][data-cue]");
      expect(cue).not.toBeNull();
      act(() => cue!.click());
    }
    expect(board?.getAttribute("data-phase")).toBe("quench");
    act(() => { vi.advanceTimersByTime(900); });
    expect(host.querySelector('[data-testid="rune-forge-chamber-v3"]')).toBe(board);
    expect(board?.getAttribute("data-practice")).toBeNull();
    expect(board?.getAttribute("data-position")).toBe("0");

    act(() => { vi.advanceTimersByTime(150); });
    render(true, false);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 0,
      correct: 0,
      total: 10,
      durationMs: 150,
    }));
  });
});
