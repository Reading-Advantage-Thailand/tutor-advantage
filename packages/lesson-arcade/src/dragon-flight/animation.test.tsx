// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DragonFlight from "./index";
import { DRAGON_OUTRO_MS } from "./model";
import type { DragonPresentation } from "./motion";

vi.mock("../three/ThreeStage", () => ({
  ThreeStage: ({ state, children }: { state: DragonPresentation; children: ReactNode }) => (
    <div data-presentation={JSON.stringify(state)}>{children}</div>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Dragon Flight animation and results", () => {
  let host: HTMLDivElement;
  let root: Root;
  const onComplete = vi.fn();
  const getElapsedMs = () => performance.now();
  const render = (ended: boolean, elapsedMs: number) => act(() => root.render(
    <DragonFlight items={[{ term: "sun", thaiTranslation: "พระอาทิตย์" }, { term: "moon", thaiTranslation: "พระจันทร์" }]}
      seed={42} mode="play" durationMs={52_000} elapsedMs={elapsedMs} audioEnabled={false}
      ended={ended} getElapsedMs={getElapsedMs} onComplete={onComplete} />,
  ));
  const current = () => JSON.parse(host.querySelector<HTMLElement>("[data-presentation]")!.dataset.presentation!) as DragonPresentation;
  const answer = (correct = true) => {
    const prompt = host.querySelector("[lang=en]")?.textContent;
    const correctLabel = prompt === "sun" ? "พระอาทิตย์" : "พระจันทร์";
    const button = [...host.querySelectorAll<HTMLButtonElement>("button[data-gate]")]
      .find((gate) => (gate.textContent === correctLabel) === correct)!;
    act(() => button.click());
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    onComplete.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it("advances poses between round ticks and hands off an interrupted flight exactly once", () => {
    render(false, 0);
    answer();
    expect(current()).toMatchObject({ phase: "flight", outcome: "correct", flightProgress: 0 });
    act(() => vi.advanceTimersByTime(180));
    expect(current().flightProgress).toBeGreaterThan(0.18);
    expect(current().flightProgress).toBeLessThan(0.23);

    render(true, 180);
    expect(current()).toMatchObject({ phase: "boss", entryFlight: { outcome: "correct", flightProgress: 180 / 850 } });
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ correctAnswers: 1, totalAttempts: 10, outroMs: DRAGON_OUTRO_MS }));
    act(() => vi.advanceTimersByTime(1_500));
    expect(current().outroElapsedMs).toBeGreaterThan(1_300);
    render(true, 180);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it.each([
    { correct: 10, ending: "ช่วยครบ 10 ตัว! ผ่านพายุแล้ว" },
    { correct: 6, ending: "ฝูงมังกรฝ่าม่านพายุสำเร็จ!" },
    { correct: 5, ending: "พาฝูงบินอ้อมพายุได้แล้ว!" },
    { correct: 0, ending: "มังกรบินอ้อมพายุได้แล้ว!" },
  ])("plays all ten numbered gates and shows the ending for $correct rescues once", ({ correct, ending }) => {
    const progress = () => host.querySelector('[data-testid="dragon-question-progress"]')?.textContent;
    render(false, 0);
    for (let gate = 1; gate <= 10; gate++) {
      expect(progress()).toBe(`ข้อ ${gate}/10`);
      expect(current().phase).toBe("gate");
      answer(gate <= correct);
      expect(current().phase).toBe("flight");
      expect(onComplete).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(850));
      render(false, gate * 850);
    }
    expect(progress()).toBeUndefined();
    expect(host.querySelector("button[data-gate]")).toBeNull();
    expect(current()).toMatchObject({ phase: "boss", bossOpened: correct >= 6, flock: correct + 1 });
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      correctAnswers: correct, totalAttempts: 10, durationMs: 8500, outroMs: DRAGON_OUTRO_MS,
    }));
    act(() => vi.advanceTimersByTime(1800));
    expect(host.textContent).toContain(ending);
    render(true, 10300);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
