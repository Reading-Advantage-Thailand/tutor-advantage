// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PotionRushLabState, PotionRushReagent } from "@/lib/games/potionRushLab";
import { wordKey } from "@/lib/games/potionRushOrders";
import { PotionRushTeachingGame } from "./PotionRushTeachingGame";

vi.mock("@/components/games/sentence/potion-rush/PotionLabBoard", () => ({
  PotionLabBoard: ({ round, seconds, highlightedId, interactive, onSelectWord, onSelectReagent }: {
    round: PotionRushLabState;
    seconds: number;
    highlightedId?: string;
    interactive: boolean;
    onSelectWord: (id: string) => void;
    onSelectReagent: (id: PotionRushReagent) => void;
  }) => {
    const nextWord = round.recipe?.words[round.selectedTokenIds.length];
    const token = nextWord && round.recipe?.tokens.find((candidate) =>
      !round.selectedTokenIds.includes(candidate.id) && wordKey(candidate.label) === wordKey(nextWord),
    );
    const reagent = round.recipe?.reagents[round.reagentIndex];

    return <div id="lab" data-phase={round.phase} data-served={round.served} data-score={round.score}
      data-seconds={seconds} data-highlighted={highlightedId} data-interactive={interactive}
      data-recipe={round.recipe?.id} data-feedback={round.feedback?.kind}
      data-customer={round.recipe?.customer}
      data-order-ms={Math.max(0, round.orderDeadlineMs - round.elapsedMs)}>
      {interactive && round.phase === "words" && token && (
        <button onClick={() => onSelectWord(token.id)}>Word</button>
      )}
      {interactive && round.phase === "reagents" && reagent && (
        <button onClick={() => onSelectReagent(reagent)}>Reagent</button>
      )}
    </div>;
  },
}));

vi.mock("@/components/games/game/GameStartScreen", () => ({
  GameStartScreen: ({ onStart }: { onStart: () => void }) => <button onClick={onStart}>เริ่มสาธิต</button>,
}));

const vocabulary = [{ term: "The fox saw the fox", translation: "สุนัขจิ้งจอกเห็นสุนัขจิ้งจอก" }];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const lab = () => container.querySelector("#lab") as HTMLDivElement | null;
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const selectNext = () => act(() => lab()?.querySelector("button")?.click());

async function finishTutorialOrder() {
  await tick(2400);
  for (let step = 0; step < 4; step++) await tick(1000);
  expect(lab()?.dataset).toMatchObject({ phase: "reagents", seconds: "60", interactive: "false" });
  expect(lab()?.dataset.highlighted).toMatch(/herb|mineral|mushroom/);
  for (let step = 0; step < 3 && lab()?.dataset.phase === "reagents"; step++) await tick(1000);
  expect(lab()?.dataset.phase).toBe("served");
}

describe("Potion Rush presenter", () => {
  it("reports the manual demo's deadline once and keeps the final state when the latch changes", async () => {
    const onComplete = vi.fn();
    act(() => root.render(
      <PotionRushTeachingGame vocabulary={vocabulary} mode="teacher" onTeacherDemoComplete={onComplete} />,
    ));
    expect(lab()?.dataset).toMatchObject({ phase: "words", seconds: "60", interactive: "true" });

    await tick(60_000);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("จบรอบสาธิต");
    act(() => root.render(
      <PotionRushTeachingGame vocabulary={vocabulary} mode="teacher" teacherDemoCompleted onTeacherDemoComplete={onComplete} />,
    ));
    await tick(1000);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(lab()).toBeNull();
    expect(container.textContent).toContain("จบรอบสาธิต");
  });

  it("does not auto-start a new teacher round after revisiting a completed demo", async () => {
    const onComplete = vi.fn();
    act(() => root.render(
      <PotionRushTeachingGame vocabulary={vocabulary} mode="teacher" teacherDemoCompleted onTeacherDemoComplete={onComplete} />,
    ));
    await tick(60_000);
    expect(lab()).toBeNull();
    expect(container.querySelector("button")?.textContent).toBe("เริ่มสาธิต");
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("expires an unfinished order and begins another customer without resetting the round clock", async () => {
    act(() => root.render(<PotionRushTeachingGame vocabulary={vocabulary} mode="teacher" />));
    const firstDuration = Number(lab()?.dataset.orderMs);
    expect(lab()?.dataset).toMatchObject({ phase: "words", recipe: "recipe-1", customer: "0" });

    await tick(firstDuration);
    expect(lab()?.dataset).toMatchObject({
      phase: "words", recipe: "recipe-2", feedback: "order-timeout", score: "0", served: "0",
    });
    expect(lab()?.dataset.customer).not.toBe("0");
    expect(Number(lab()?.dataset.seconds)).toBeLessThan(60);
    expect(Number(lab()?.dataset.orderMs)).toBe(firstDuration);
  });

  it("automatically begins the next order after a completed teacher recipe", async () => {
    act(() => root.render(<PotionRushTeachingGame vocabulary={vocabulary} mode="teacher" />));
    for (let step = 0; step < 5; step++) selectNext();
    for (let step = 0; step < 3 && lab()?.dataset.phase === "reagents"; step++) selectNext();
    expect(lab()?.dataset).toMatchObject({ phase: "served", recipe: "recipe-1", served: "1" });
    await tick(600);
    expect(lab()?.dataset).toMatchObject({ phase: "words", recipe: "recipe-2", served: "1" });
  });

  it("scripts both phases, shows the customer clock, and replays after two orders", async () => {
    const onComplete = vi.fn();
    act(() => root.render(
      <PotionRushTeachingGame vocabulary={vocabulary} mode="tutorial" onTeacherDemoComplete={onComplete} />,
    ));
    expect(lab()?.dataset).toMatchObject({
      phase: "words",
      seconds: "60",
      interactive: "false",
      highlighted: "recipe-1-word-1",
    });
    const firstOrderMs = Number(lab()?.dataset.orderMs);
    await tick(1000);
    expect(lab()?.dataset.seconds).toBe("60");
    expect(Number(lab()?.dataset.orderMs)).toBe(firstOrderMs - 1000);

    await tick(1400);
    for (let step = 0; step < 4; step++) await tick(1000);
    expect(lab()?.dataset).toMatchObject({ phase: "reagents", seconds: "60", interactive: "false" });
    expect(lab()?.dataset.highlighted).toMatch(/herb|mineral|mushroom/);
    for (let step = 0; step < 3 && lab()?.dataset.phase === "reagents"; step++) await tick(1000);
    expect(lab()?.dataset).toMatchObject({ phase: "served", seconds: "60", served: "1" });
    await tick(1400);
    expect(lab()?.dataset).toMatchObject({ phase: "words", seconds: "60", recipe: "recipe-2", served: "1" });

    await finishTutorialOrder();
    expect(lab()?.dataset.served).toBe("2");
    await tick(1400);
    expect(lab()?.dataset).toMatchObject({ phase: "words", seconds: "60", recipe: "recipe-1", served: "0" });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
