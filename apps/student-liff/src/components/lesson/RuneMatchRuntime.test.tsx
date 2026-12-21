// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdvantageArcadeRuntime } from "./AdvantageArcadeRuntime";

vi.mock("./gameRegistry", async () => {
  // Resolve the Next dynamic import synchronously, keeping the student clock and shared game intact.
  const { default: Game } = await import("@tutor-advantage/lesson-arcade/rune-match");
  const { createStudentArcadeGame } = await import("./StudentArcadeGame");
  return {
    ArcadeGames: { RuneMatchGame: createStudentArcadeGame("rune-match", Game) },
    GameErrorBoundary: ({ children }: { children: ReactNode }) => children,
    isGameLoaded: () => true, preloadGame: () => Promise.resolve(true), resolveGameId: (id: string) => id,
  };
});

const lesson = new Map([["cloud", "เมฆ"], ["rain", "ฝน"], ["snow", "หิมะ"], ["wind", "ลม"], ["river", "แม่น้ำ"], ["leaf", "ใบไม้"]]);
const sample = new Map([["sun", "ดวงอาทิตย์"], ["moon", "ดวงจันทร์"], ["star", "ดาว"]]);

describe("Rune Match student round", () => {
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
    host.remove();
    localStorage.removeItem("lesson-arcade.graphics");
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  function render(closed = false, autoStart = true) {
    const articleData = { words: [...lesson].map(([vocabulary, translation]) => ({ vocabulary, translation })) };
    act(() => root.render(<AdvantageArcadeRuntime gameId="rune-match" category="vocabulary"
      articleData={articleData} autoStart={autoStart} roundClosed={closed} onRoundUnplayed={unplayed} onComplete={submit} />));
  }
  const board = () => host.querySelector<HTMLElement>('[data-testid="rune-match-v3"]')!;
  const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  function choose(right: boolean, meanings = lesson) {
    const termButton = board().querySelector<HTMLButtonElement>('button[data-face="term"]:not(:disabled)')!;
    const term = termButton.textContent!.trim();
    const meaning = meanings.get(term);
    expect(meaning).toBeDefined();
    act(() => termButton.click());
    const choices = [...board().querySelectorAll<HTMLButtonElement>('button[data-face="meaning"]:not(:disabled)')];
    const answer = choices.find(button => (button.textContent!.trim() === meaning) === right);
    expect(answer).toBeDefined();
    act(() => answer!.click());
    return { term, meaning };
  }

  it("hands in both accepted casts exactly once when the teacher closes during a shield rebound", () => {
    render();
    choose(true);
    wait(900);
    expect(board().dataset.guard).toBe("true");
    render(); // Rejoin with a fresh copy of the Lesson payload during the same game.
    choose(true);
    expect(board().querySelector('[data-kind="guard"]')).not.toBeNull();
    wait(420);
    render(true);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 2, correct: 2, total: 10, durationMs: 1320,
      recap: expect.arrayContaining([
        { label: "ผลการต่อสู้", value: "ครูจบรอบ" }, { label: "ผลึกที่ทำลาย", value: "2 / 10" },
        { label: "สะท้อนเวท", value: "1 ครั้ง" }, { label: "หัวใจที่เหลือ", value: "3/3" },
      ]),
    }));
    act(() => { window.dispatchEvent(new Event("pagehide")); vi.advanceTimersByTime(60_000); });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(unplayed).not.toHaveBeenCalled();
  });

  it("starts Solo with a fresh ten-crystal boss and timer after a practice miss and a practice cast", () => {
    render(false, false);
    expect(board().hasAttribute("data-practice")).toBe(true);
    wait(8_000);
    choose(false, sample);
    wait(1_100);
    choose(true, sample);
    wait(900);
    expect(board().hasAttribute("data-practice")).toBe(false);
    expect(board().dataset).toMatchObject({ wave: "1", hearts: "3", matched: "0" });
    expect(lesson.has(board().querySelector('button[data-face="term"]')!.textContent!.trim())).toBe(true);
    wait(130);
    render(true, false);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ correct: 0, score: 0, total: 10, durationMs: 130 }));
    expect(submit.mock.calls[0][0].review).toBeUndefined();
  });

  it("keeps all tiles locked through the third correction, ends in defeat and submits the actual missed pairs once", () => {
    render();
    const missed = [];
    for (let turn = 0; turn < 3; turn++) {
      missed.push(choose(false));
      expect(board().querySelector("[data-reveal]")?.textContent?.trim()).toBe(missed[turn].meaning);
      const locked = [...board().querySelectorAll<HTMLButtonElement>("button[data-face]")];
      expect(locked.every(button => button.disabled)).toBe(true);
      act(() => { for (const button of locked) button.click(); });
      wait(1_099);
      expect(board().dataset).toMatchObject({ hearts: String(2 - turn), wave: String(turn + 1), matched: "0" });
      expect(host.querySelector('[data-testid="arcade-round-end"]')).toBeNull();
      wait(1);
    }
    expect(host.querySelector('[data-testid="arcade-round-end"]')?.textContent).toContain("พลังหัวใจหมดแล้ว");
    expect(submit).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new Event("pagehide")));
    wait(3_000);
    expect(submit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      score: 0, correct: 0, total: 10, durationMs: 3_300, review: { heading: "คำศัพท์ที่ควรทบทวน", missed },
      recap: expect.arrayContaining([{ label: "ผลึกที่ทำลาย", value: "0 / 10" }, { label: "หัวใจที่เหลือ", value: "0/3" }]),
    }));
  });
});
