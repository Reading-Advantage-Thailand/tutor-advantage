// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { WizardClassStage } from "./WizardClassStage";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
function render(round: number, hasResult: boolean) {
  act(() => root.render(
    <WizardClassStage key={round} savedResult={hasResult ? <p>ผลคะแนนที่บันทึกไว้</p> : null}
      leaderboard={<section aria-label="คะแนนรวม" />}>
      <canvas />
    </WizardClassStage>,
  ));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

it("keeps the played scene while the class waits and lets the student read the ranks", () => {
  render(1, false);
  const original = host.querySelector("canvas");
  expect(original).not.toBeNull();
  expect(host.querySelector("details")).toBeNull();
  render(1, true);
  expect(host.querySelector("canvas")).toBe(original);
  const ranks = host.querySelector("details")!;
  expect(ranks.querySelector("summary")?.textContent).toContain("รอคุณครู");
  expect(ranks.querySelector("section")?.getAttribute("aria-label")).toBe("คะแนนรวม");
  expect(ranks.open).toBe(false);
  act(() => ranks.querySelector("summary")!.click());
  expect(ranks.open).toBe(true);
  expect(host.querySelector("canvas")).toBe(original);
});

it("reopens a saved round without mounting a game and plays a subsequent fresh round", () => {
  render(1, true);
  expect(host.textContent).toBe("ผลคะแนนที่บันทึกไว้");
  expect(host.querySelector("canvas")).toBeNull();
  render(2, false);
  expect(host.querySelector("canvas")).not.toBeNull();
});
