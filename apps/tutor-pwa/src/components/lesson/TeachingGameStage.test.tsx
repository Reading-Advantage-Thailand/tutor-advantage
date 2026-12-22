// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import CastleDefense from "@tutor-advantage/lesson-arcade/castle-defense";
import EnchantedLibrary from "@tutor-advantage/lesson-arcade/enchanted-library";
import RuneForgeChamber from "@tutor-advantage/lesson-arcade/rune-forge-chamber";
import { createTeachingArcadeGame } from "./TeachingArcadeGame";

// Every game stands in for a stub that records what it was handed and how often it mounted.
const seen = vi.hoisted(() => ({ lists: [] as unknown[], mounts: 0 }));
vi.mock("next/dynamic", async () => {
  const { useEffect } = await import("react");
  return {
    default: () =>
      function GameStub(props: { vocabulary: unknown }) {
        useEffect(() => {
          seen.mounts += 1;
        }, []);
        seen.lists.push(props.vocabulary);
        return null;
      },
  };
});

import { TeachingGameStage } from "./teachingGameRegistry";

const lessonWords = () => [
  { term: "idiom", translation: "สำนวน" },
  { term: "expression", translation: "สำนวน" },
  { term: "slang", translation: "คำแสลง" },
  { term: "context", translation: "บริบท" },
];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render(vocabulary: { term: string; translation: string }[]) {
  if (!container) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(<TeachingGameStage gameId="wizard-vs-zombie" mode="teacher" vocabulary={vocabulary} sentences={[]} />);
  });
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  seen.lists = [];
  seen.mounts = 0;
});

it("keeps the Castle teacher demo active through the tower's first impact", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.setItem("lesson-arcade.graphics", "2d");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  try {
    const TeachingCastle = createTeachingArcadeGame("castle-defense", CastleDefense);
    const complete = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<TeachingCastle vocabulary={[{ term: "We build" }]} mode="teacher" onTeacherDemoComplete={complete} />));
    for (const word of ["We", "build"]) {
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>("button[data-castle-action]"))
        .find((option) => option.textContent === word);
      expect(button).toBeDefined();
      act(() => button!.click());
    }
    const tower = container.querySelector<HTMLButtonElement>("button[data-scene-target]");
    expect(tower).toBeTruthy();
    act(() => tower!.click());
    act(() => { vi.advanceTimersByTime(4_400); });
    expect(complete).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(400); });
    expect(complete).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(400); });
    expect(complete).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(55_000); });
    expect(complete).toHaveBeenCalledTimes(1);
  } finally {
    localStorage.removeItem("lesson-arcade.graphics");
    vi.useRealTimers();
  }
});

it("finishes the Library teacher demonstration on its first stamp while the next prompt is ready", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.setItem("lesson-arcade.graphics", "2d");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  try {
    const TeachingLibrary = createTeachingArcadeGame("enchanted-library", EnchantedLibrary);
    const complete = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const vocabulary = lessonWords();
    act(() => root!.render(<TeachingLibrary vocabulary={vocabulary} mode="teacher" onTeacherDemoComplete={complete} />));
    const prompt = () => container!.querySelector('[data-testid="library-prompt"]')?.textContent;
    function pick(correct: boolean) {
      const word = vocabulary.find((item) => item.term === prompt())!;
      const book = [...container!.querySelectorAll<HTMLButtonElement>("button[data-scene-target]:not(:disabled)")]
        .find((b) => b.textContent!.includes(word.translation) === correct);
      expect(book).toBeDefined();
      act(() => book!.click());
    }
    const missed = prompt();
    pick(false);
    act(() => { vi.advanceTimersByTime(1_200); });
    expect(prompt()).not.toBe(missed);
    expect(complete).not.toHaveBeenCalled();
    const first = prompt();
    pick(true);
    act(() => { vi.advanceTimersByTime(390); });
    expect(prompt()).not.toBe(first);
    expect(complete).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(310); });
    expect(complete).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(complete).toHaveBeenCalledTimes(1);
  } finally {
    localStorage.removeItem("lesson-arcade.graphics");
    vi.useRealTimers();
  }
});

it("completes the Rune Forge Chamber teacher demo once after the first relic finishes quenching", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.setItem("lesson-arcade.graphics", "2d");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  try {
    const TeachingForge = createTeachingArcadeGame("rune-forge-chamber", RuneForgeChamber);
    const complete = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<TeachingForge vocabulary={[{ term: "We forge" }]} mode="teacher" onTeacherDemoComplete={complete} />));
    expect(container.querySelector('[data-testid="rune-forge-chamber-teacher"]')).not.toBeNull();
    for (const word of ["We", "forge"]) {
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>("button[data-forge-rune]"))
        .find((option) => option.querySelector("span:last-child")?.textContent === word);
      expect(button).toBeDefined();
      act(() => button!.click());
    }
    expect(container.querySelector("[data-phase='quench']")).not.toBeNull();
    expect(complete).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(900); });
    expect(complete).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(55_000); });
    expect(complete).toHaveBeenCalledTimes(1);
  } finally {
    localStorage.removeItem("lesson-arcade.graphics");
    vi.useRealTimers();
  }
});

describe("TeachingGameStage", () => {
  // A student joining or a tutor reconnecting hands over the same article in a new object.
  it("keeps handing the game the same list when equal words arrive again", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    render(lessonWords());
    render(lessonWords());
    render(lessonWords());
    expect(seen.lists.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen.lists).size).toBe(1);
    expect(seen.mounts).toBe(1);
  });

  it("hands over a new list when the lesson's words really change", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    render(lessonWords());
    const changed = [...lessonWords(), { term: "predictable", translation: "ทำนายได้" }];
    render(changed);
    expect(seen.lists.at(-1)).not.toBe(seen.lists[0]);
    expect(seen.lists.at(-1)).toEqual(changed);
  });

  it("hands sentences (not vocabulary) to rune-forge-chamber", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const sentences = [{ term: "We forge the crystal sword", translation: "พวกเราตีดาบคริสตัล" }];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(
        <TeachingGameStage
          gameId="rune-forge-chamber"
          mode="teacher"
          vocabulary={lessonWords()}
          sentences={sentences}
        />,
      );
    });
    expect(seen.lists.at(-1)).toEqual(sentences);
  });
});
