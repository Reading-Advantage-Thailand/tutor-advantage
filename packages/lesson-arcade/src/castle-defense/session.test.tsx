// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ArcadeGameProps } from "../contracts";
import CastleDefense from "./index";

vi.mock("../three/ThreeStage", () => ({ ThreeStage: () => null }));

const items = [{ term: "I read", thaiTranslation: "ฉันอ่าน" }];
let root: Root;
let host: HTMLDivElement;
let elapsed: number;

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

function render(overrides: Partial<ArcadeGameProps>) {
  const props: ArcadeGameProps = {
    items, seed: 32, durationMs: 60_000, elapsedMs: elapsed, ended: false, mode: "play",
    getElapsedMs: () => elapsed, onComplete: vi.fn(), audioEnabled: false, ...overrides,
  };
  act(() => root.render(<CastleDefense {...props} />));
}

function click(selector: string) {
  const button = host.querySelector<HTMLButtonElement>(selector);
  expect(button?.disabled).toBe(false);
  act(() => button!.click());
}

it("starts the scored round once after the practice upgrade and excludes practice points", () => {
  const start = vi.fn();
  const finish = vi.fn();
  render({ onPracticeComplete: start, onComplete: finish });
  click("button[lang=en][data-cue]");
  const lanes = [...host.querySelectorAll("button[data-scene-target]")];
  expect(lanes.map((button) => [button.getAttribute("data-scene-target"), button.firstElementChild?.textContent]))
    .toEqual([["gate-west", "ป้อมซ้าย"], ["gate-east", "ป้อมขวา"]]);
  click("button[data-scene-target][data-cue]");
  expect(lanes.every(button => button.isConnected && button.matches(":disabled"))).toBe(true);
  expect(host.querySelector("[data-upgraded] small")?.textContent).toBe("ระดับ 2");
  expect(start).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1_401));
  expect(start).toHaveBeenCalledTimes(1);
  expect(host.querySelector("[data-practice]")).toBeNull();
  expect(host.querySelector("[data-position]")?.getAttribute("data-position")).toBe("0");

  elapsed = 250;
  render({ ended: true, onPracticeComplete: start, onComplete: finish });
  render({ ended: true, onPracticeComplete: start, onComplete: finish });
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith(expect.objectContaining({ correctAnswers: 0, totalAttempts: 10, durationMs: 250 }));
});

it("lets the teacher see the automatic shot land before marking a demonstration complete", () => {
  const done = vi.fn();
  const teacher = { mode: "teacher", onDemoComplete: done } as const;
  render(teacher);
  for (const word of ["I", "read"]) {
    const button = [...host.querySelectorAll<HTMLButtonElement>("button[lang=en]")].find(b => b.textContent === word);
    expect(button).toBeDefined();
    act(() => button!.click());
  }
  click("button[data-scene-target]");
  expect(done).not.toHaveBeenCalled();
  elapsed = 4_500;
  render(teacher);
  expect(done).not.toHaveBeenCalled();
  elapsed = 5_100;
  render(teacher);
  elapsed = 5_200;
  render(teacher);
  expect(done).toHaveBeenCalledTimes(1);
});
