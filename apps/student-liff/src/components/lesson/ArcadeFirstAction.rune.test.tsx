// @vitest-environment jsdom
import { act, Suspense, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";
import { ArcadeFirstAction } from "./ArcadeFirstAction";

// Exercise the same sample mounted by the countdown, replacing only Next's chunk loader.
vi.mock("next/dynamic", async () => {
  const { lazy } = await import("react");
  return { default: (load: () => Promise<ComponentType>) => lazy(async () => ({ default: await load() })) };
});

beforeAll(async () => {
  // Load the real game before starting the simulated classroom clock.
  await import("@tutor-advantage/lesson-arcade/rune-match");
});

it("demonstrates both Rune taps and the impact while the live countdown continues", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.setItem("lesson-arcade.graphics", "2d");
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = () => act(async () => root.render(<Suspense fallback={null}>
    <ArcadeFirstAction gameId="rune-match" autoDemo />
  </Suspense>));
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  try {
    await render();
    await act(async () => { await vi.dynamicImportSettled(); });
    const board = host.querySelector('[data-testid="rune-match-v3"]');
    expect(board?.getAttribute("data-practice")).toBe("true");
    expect(board?.querySelector("button[data-selected]")).toBeNull();
    advance(460);
    expect(board?.querySelector("button[data-selected]")).not.toBeNull();
    await render();
    advance(620);
    expect(board?.querySelector("[data-kind=strike]")).not.toBeNull();
    expect(board?.querySelector("[role=meter]")?.getAttribute("aria-valuenow")).toBe("10");
    advance(500);
    expect(board?.querySelector("[role=meter]")?.getAttribute("aria-valuenow")).toBe("9");
    await render();
    advance(420);
    expect(host.querySelector('[data-testid="rune-match-v3"]')).toBe(board);
    expect(board?.getAttribute("data-matched")).toBe("1");
  } finally {
    act(() => root.unmount());
    host.remove();
    canvas.mockRestore();
    localStorage.removeItem("lesson-arcade.graphics");
    vi.useRealTimers();
  }
});
