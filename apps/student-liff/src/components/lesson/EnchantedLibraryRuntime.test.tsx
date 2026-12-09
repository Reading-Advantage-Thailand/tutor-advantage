// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdvantageArcadeRuntime } from "./AdvantageArcadeRuntime";

// Only replace Next's async module loader. Play with the real student clock, game and result handoff.
vi.mock("./gameRegistry", async () => {
  const { default: Library } = await import("@tutor-advantage/lesson-arcade/enchanted-library");
  const { createStudentArcadeGame } = await import("./StudentArcadeGame");
  return {
    ArcadeGames: { EnchantedLibraryGame: createStudentArcadeGame("enchanted-library", Library) },
    GameErrorBoundary: ({ children }: { children: ReactNode }) => children,
    isGameLoaded: () => true,
    preloadGame: () => Promise.resolve(true),
    resolveGameId: (id: string) => id,
  };
});

describe("Enchanted Library Lesson handoff", () => {
  const meanings = new Map([["moon", "ดวงจันทร์"], ["sun", "ดวงอาทิตย์"], ["cloud", "เมฆ"], ["rain", "ฝน"]]);
  const submit = vi.fn();
  const unplayed = vi.fn();
  let host: HTMLDivElement;
  let root: Root;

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
    localStorage.removeItem("lesson-arcade.graphics");
    host.remove();
    vi.useRealTimers();
  });

  function render(closed = false, autoStart = true, wordCount = 2) {
    const article = { words: [...meanings].slice(0, wordCount).map(([vocabulary, translation]) => ({ vocabulary, translation })) };
    act(() => root.render(<AdvantageArcadeRuntime gameId="enchanted-library" category="vocabulary"
      articleData={article} autoStart={autoStart} roundClosed={closed} onRoundUnplayed={unplayed} onComplete={submit} />));
  }
  function choose(right: boolean) {
    const term = host.querySelector('[data-testid="library-prompt"] [lang="en"]')?.textContent
      ?? host.querySelector('[data-testid="library-prompt"]')?.textContent;
    const translation = meanings.get(term?.trim() ?? "");
    expect(translation).toBeDefined();
    const books = host.querySelectorAll<HTMLButtonElement>('button[data-scene-target^="book-"]:not(:disabled)');
    const target = [...books].find((b) => b.textContent!.includes(translation!) === right);
    expect(target).toBeDefined();
    act(() => target!.click());
    return { term, meaning: translation };
  }

  it("keeps a failed word for review and submits only the next rescued book once on early teacher stop", () => {
    render();
    const missed = choose(false);
    expect(host.querySelector('button[data-scene-target]:not(:disabled)')).toBeNull();
    expect(host.textContent).toContain(missed.meaning);
    act(() => { vi.advanceTimersByTime(1199); });
    expect(host.querySelector('button[data-scene-target]:not(:disabled)')).toBeNull();
    act(() => { vi.advanceTimersByTime(74); });
    // Socket reconnect rerenders the current class phase with freshly parsed lesson data.
    render();
    choose(true);
    render(true);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 1, correct: 1, total: 2, durationMs: 1273,
      review: { heading: "คำศัพท์ที่ควรทบทวน", missed: [missed] },
      recap: expect.arrayContaining([{ label: "หนังสือที่ส่ง", value: "1 / 2" }, { label: "ผลการกู้หนังสือ", value: "ครูจบรอบ" }]),
    }));
    act(() => { window.dispatchEvent(new Event("pagehide")); vi.advanceTimersByTime(60_000); });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(unplayed).not.toHaveBeenCalled();
  });

  it("shows the dark ending only after the third reveal and ignores repeated clicks during the lock", () => {
    render(false, true, 4);
    for (let i = 0; i < 3; i++) {
      choose(false);
      const buttons = [...host.querySelectorAll<HTMLButtonElement>('button[data-scene-target]')];
      expect(buttons.every((b) => b.disabled)).toBe(true);
      act(() => { for (const b of buttons) b.click(); vi.advanceTimersByTime(1199); });
      expect(host.querySelector('[data-testid="arcade-round-end"]')).toBeNull();
      act(() => { vi.advanceTimersByTime(1); });
    }
    expect(host.querySelector('[data-testid="arcade-round-end"]')?.textContent).toContain("โคมดับแล้ว");
    act(() => { vi.advanceTimersByTime(3_000); });
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ score: 0, total: 4, durationMs: 3600,
      recap: expect.arrayContaining([{ label: "หนังสือที่ส่ง", value: "0 / 4" }]) }));
    expect(submit.mock.calls[0][0].review.missed).toHaveLength(3);
  });

  it("passes a book once without losing a flame and includes its meaning in the final result", () => {
    render();
    choose(true);
    act(() => { vi.advanceTimersByTime(390); });
    const skip = host.querySelector<HTMLButtonElement>("button[data-pass]");
    expect(skip?.disabled).toBe(false);
    act(() => { skip!.click(); skip!.click(); });
    act(() => { vi.advanceTimersByTime(1_200); });
    expect(host.querySelector('[data-testid="arcade-round-end"]')?.textContent).toContain("จบชั้นหนังสือแล้ว");
    act(() => { vi.advanceTimersByTime(3_000); });
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ score: 1, total: 2, durationMs: 1590,
      recap: expect.arrayContaining([{ label: "ไฟที่เหลือ", value: "3/3" }, { label: "หนังสือที่ส่ง", value: "1 / 2" }]) }));
    expect(submit.mock.calls[0][0].review.missed).toHaveLength(1);
  });

  it("opens the second question before the first stamp and finishes a perfect thin lesson after the final delivery", () => {
    render();
    choose(true);
    act(() => { vi.advanceTimersByTime(390); });
    choose(true);
    act(() => { vi.advanceTimersByTime(989); });
    expect(host.querySelector('[data-testid="arcade-round-end"]')).toBeNull();
    act(() => { vi.advanceTimersByTime(121); });
    expect(host.querySelector('[data-testid="arcade-round-end"]')).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(3_000); });
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 2, correct: 2, total: 2, durationMs: 1_380,
    }));
    render(true);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("allows a fresh Solo sample after a miss and starts the actual round with a full lamp", () => {
    render(false, false);
    expect(host.querySelector('[data-testid="library-prompt"]')?.textContent).toBe("whale");
    act(() => { vi.advanceTimersByTime(5_000); });
    const wrong = host.querySelector<HTMLButtonElement>("button[data-scene-target]:not([data-cue]):not(:disabled)");
    expect(wrong).toBeTruthy();
    act(() => wrong!.click());
    expect(host.querySelector('[data-practice]')?.getAttribute("data-flames")).toBe("2");
    act(() => { vi.advanceTimersByTime(1_199); });
    expect(host.querySelector("button[data-cue]:not(:disabled)")).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(host.querySelector('[data-practice]')?.getAttribute("data-flames")).toBe("3");
    const sample = host.querySelector<HTMLButtonElement>('button[data-scene-target][data-cue]');
    expect(sample).toBeTruthy();
    act(() => sample!.click());
    act(() => { vi.advanceTimersByTime(1_200); });
    expect([...meanings.keys()]).toContain(host.querySelector('[data-testid="library-prompt"]')?.textContent);
    act(() => { vi.advanceTimersByTime(125); });
    render(true, false);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      correct: 0, score: 0, total: 2,
      recap: expect.arrayContaining([{ label: "หนังสือที่ส่ง", value: "0 / 2" }, { label: "ไฟที่เหลือ", value: "3/3" }, { label: "กางโล่ผ่านผี", value: "0 ครั้ง" }]),
    }));
    expect(submit.mock.calls[0][0].durationMs).toBeLessThan(1_000);
  });
});
