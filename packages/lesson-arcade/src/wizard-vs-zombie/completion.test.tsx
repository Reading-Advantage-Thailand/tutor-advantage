// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArcadeGameProps } from "../contracts";
import WizardVsZombie, { WizardPractice } from "./index";
import type { WizardRunnerView } from "./WizardRunnerView";

let view: ComponentProps<typeof WizardRunnerView>;
vi.mock("./WizardRunnerView", () => ({
  WizardRunnerView: (props: ComponentProps<typeof WizardRunnerView>) => { view = props; return null; },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const items = [{ term: "cat", translation: "แมว" }, { term: "dog", translation: "สุนัข" }];

describe("Wizard runner in a Lesson", () => {
  let root: ReturnType<typeof createRoot>;
  let hostTime: number;
  const onComplete = vi.fn(), onDemoComplete = vi.fn();
  const clock = () => hostTime;
  function render(ended = false, elapsedMs = hostTime, mode: ArcadeGameProps["mode"] = "play") {
    act(() => root.render(<WizardVsZombie items={items} seed={17} elapsedMs={elapsedMs} durationMs={60_000} ended={ended}
      mode={mode} audioEnabled={false} onComplete={onComplete} onDemoComplete={onDemoComplete} getElapsedMs={clock} />));
  }
  function frames(ms: number, clockRunning = true) {
    act(() => {
      for (let t = 0; t < ms; t += 10) {
        if (clockRunning) hostTime += 10;
        vi.advanceTimersByTime(10);
      }
    });
  }
  function choose(correct: boolean) {
    const { question, encounterId } = view.state;
    expect(view.state.phase).toBe("choice");
    const side = question!.choices[0].correct === correct ? 0 : 1;
    act(() => {
      view.onChoose(side, encounterId);
      view.onChoose(side, encounterId);
    });
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16));
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    hostTime = 0;
    vi.clearAllMocks();
    root = createRoot(document.createElement("div"));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("saves the last answer once and plays the spell to the end on a stopped host clock", () => {
    render(); frames(950);
    choose(true); frames(1650); choose(true);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      correctAnswers: 2, totalAttempts: 2, durationMs: hostTime, outroMs: 3100,
    }));
    expect(view.state.phase).toBe("feedback");
    frames(800, false);
    expect(view.state.phase).toBe("finale");
    frames(2400, false);
    expect(view.state.phase).toBe("finished");
    render(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
  it("returns only the accepted answer when the teacher closes during its effect", () => {
    render(); frames(1050); choose(true);
    const closedAt = hostTime + 20;
    hostTime = 60_000;
    frames(150, false);
    expect(onComplete).not.toHaveBeenCalled();
    render(true, closedAt);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      correctAnswers: 1, durationMs: closedAt, recap: expect.arrayContaining([{ label: "ผลการหนี", value: "ครูจบรอบ" }]),
    }));
    expect(onComplete.mock.calls[0][0].outroMs).toBeUndefined();
    render(true, closedAt);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
  it("closes a choice before accepting a tap at the exact choice deadline", () => {
    render(); frames(1100);
    hostTime = view.state.transitionAtMs;
    choose(true);
    expect(view.state).toMatchObject({ phase: "feedback", outcome: "missed", runes: 0, gap: 2 });
  });
  it("retries the practice bridge and completes the example only after crossing it", () => {
    act(() => root.render(<WizardPractice onComplete={onDemoComplete} />));
    frames(1050); choose(false); frames(1700);
    expect(view.state).toMatchObject({ obstacle: "bridge", phase: "choice", points: 0 });
    expect(onDemoComplete).not.toHaveBeenCalled();
    choose(true);
    expect(onDemoComplete).not.toHaveBeenCalled();
    frames(800);
    expect(view.state).toMatchObject({ phase: "finished", runes: 1, points: 0 });
    expect(onDemoComplete).toHaveBeenCalledTimes(1);
  });
  it("runs straight from the untimed Solo bridge into the first scored word", () => {
    const startLessonClock = vi.fn();
    act(() => root.render(<WizardVsZombie items={items} seed={17} elapsedMs={0} durationMs={60_000} ended={false}
      mode="play" audioEnabled={false} onComplete={onComplete} onPracticeComplete={startLessonClock} getElapsedMs={clock} />));
    frames(65_000, false);
    expect(view.state).toMatchObject({ phase: "choice", practice: true, points: 0 });
    const latePracticeTap = view.onChoose;
    choose(true);
    const crossingDistance = view.state.worldDistance;
    frames(725, false);
    expect(startLessonClock).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(view.state).toMatchObject({ phase: "approach", practice: false, obstacle: "cart", elapsedMs: 0, points: 0, runes: 0, missed: [] });
    expect(view.state.worldDistance).toBeGreaterThan(crossingDistance);
    frames(980);
    expect(view.state.transitionAtMs - view.state.startedAtMs).toBe(5000);
    act(() => latePracticeTap(0, 1));
    expect(view.state.phase).toBe("choice");
    choose(true); frames(1650); choose(true);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ correctAnswers: 2, totalAttempts: 2 }));
  });
  it("autoplays the countdown sample through the same choice and bridge", () => {
    act(() => root.render(<WizardPractice autoDemo onComplete={onDemoComplete} />));
    frames(2600);
    expect(view.state).toMatchObject({ phase: "finished", obstacle: "bridge", runes: 1, points: 0 });
    expect(onDemoComplete).toHaveBeenCalledTimes(1);
  });
  it("lets a teacher tap and shows the full finale before signalling demo completion", () => {
    render(false, 0, "teacher"); frames(1100); choose(true); frames(1650); choose(true);
    expect(onDemoComplete).not.toHaveBeenCalled();
    frames(3200);
    expect(onDemoComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });
  it("demonstrates all choices without submitting Lesson points", () => {
    render(false, 0, "tutorial"); frames(8200);
    expect(view.state).toMatchObject({ phase: "finished", runes: 2, endReason: "complete" });
    expect(onComplete).not.toHaveBeenCalled();
    expect(onDemoComplete).not.toHaveBeenCalled();
  });
});
