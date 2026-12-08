// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ArcadeGameProps } from "../contracts";
import PotionRush from "./index";

vi.mock("../three/ThreeStage", () => ({ ThreeStage: ({ children }: { children: ReactNode }) => <div data-bench>{children}</div> }));
vi.mock("../ui", () => ({
  Scene: ({ children }: { children: ReactNode }) => children, GraphicsMenu: () => null,
  Prompt: ({ item }: { item: { term: string } }) => <span>{item.term}</span>, asset: () => "/games/v3/potion-rush/workshop.webp",
}));

let host: HTMLDivElement;
let root: Root;
let now = 0;
const handIn = vi.fn(), startClock = vi.fn();
const items = [{ term: "We read", translation: "เราอ่าน" }];

function render(extra: Partial<ArcadeGameProps> = {}) {
  act(() => root.render(<PotionRush items={items} mode="play" seed={3} durationMs={60_000}
    elapsedMs={now} getElapsedMs={() => now} ended={false} audioEnabled={false} onComplete={handIn} {...extra} />));
}
function click(selector: string) {
  const button = host.querySelector<HTMLButtonElement>(selector);
  expect(button).not.toBeNull();
  act(() => button!.click());
}
const phase = () => host.querySelector("[data-phase]")?.getAttribute("data-phase");

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.clearAllMocks();
  now = 0;
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });

it("lets Solo recover a spoiled practice pot and go straight to a fresh timed order in the same scene", () => {
  render({ onPracticeComplete: startClock });
  const scene = host.querySelector("[data-bench]");
  click("[data-potion-word]:not([data-cue])");
  expect(phase()).toBe("spoiled");
  click("[data-potion-dump]");
  click("[data-potion-word][data-cue]");
  click("[data-potion-word][data-cue]");
  expect(phase()).toBe("ready");
  click("[data-potion-serve]");
  expect(startClock).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(800));
  expect(startClock).toHaveBeenCalledTimes(1);
  expect(host.querySelector("[data-bench]")).toBe(scene);
  expect(host.querySelector("[data-practice]")).toBeNull();
  expect(host.querySelector("[data-position]")?.getAttribute("data-position")).toBe("0");
  expect(host.textContent).toContain("We read");
  expect(handIn).not.toHaveBeenCalled();
});

it("awards words in a ready pot but counts a customer only after the serve action", () => {
  render();
  for (const word of ["We", "read"]) {
    now += 200;
    const option = [...host.querySelectorAll<HTMLButtonElement>("[data-potion-word]")].find((el) => el.textContent === word);
    act(() => option!.click());
  }
  expect(phase()).toBe("ready");
  now = 60000;
  click("[data-potion-serve]");
  render({ ended: true });
  expect(handIn).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ correctAnswers: 2, potionRush: { served: 0, serviceMs: null } }));
  render({ ended: true });
  expect(handIn).toHaveBeenCalledTimes(1);
});
