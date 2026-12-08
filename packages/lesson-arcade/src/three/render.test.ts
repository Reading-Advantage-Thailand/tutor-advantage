// @vitest-environment jsdom
import { PerspectiveCamera, Scene } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { mountWorld } from "./render";

const events: string[] = [];
vi.mock("three", async () => ({
  ...await vi.importActual<typeof import("three")>("three"),
  WebGLRenderer: class {
    info = { render: { calls: 1, triangles: 1 } };
    constructor(private options: { canvas: HTMLCanvasElement }) {}
    setSize(w: number, h: number) {
      this.options.canvas.width = w;
      this.options.canvas.height = h;
      events.push("clear");
    }
    render() { events.push("paint"); }
    dispose() {}
    forceContextLoss() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

it("repaints a resized drawing buffer before compositing and keeps exactly one frame loop", () => {
  let width = 320;
  let hidden = false;
  let observeResize: () => void = () => {};
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { observeResize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as WebGL2RenderingContext);
  const surface = document.createElement("div");
  Object.defineProperties(surface, { clientWidth: { get: () => width }, clientHeight: { value: 196 } });
  const ready = vi.fn();
  const dispose = mountWorld({
    surface, quality: "low", motion: true, state: () => 0, ready, failed: vi.fn(), project: vi.fn(),
    factory: () => ({ scene: new Scene(), camera: new PerspectiveCamera(), update: vi.fn(), resize: () => events.push("camera") }),
  });
  try {
    expect(events.splice(0)).toEqual(["clear", "camera", "paint"]);
    window.dispatchEvent(new Event("resize"));
    observeResize();
    expect(events.splice(0)).toEqual([]);
    width = 321; // At 0.7× density, both CSS widths round to the same buffer width.
    observeResize();
    expect(events.splice(0)).toEqual(["camera", "paint"]);
    width = 323;
    observeResize();
    expect(events.splice(0)).toEqual(["clear", "camera", "paint"]);
    expect(frames.size).toBe(1);
    expect(ready).toHaveBeenCalledTimes(1);

    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    width = 325;
    observeResize();
    expect(events.splice(0)).toEqual(["clear", "camera"]);
    expect(frames.size).toBe(0);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(1);
    width = 0;
    observeResize();
    expect(frames.size).toBe(0);
    width = 325;
    observeResize();
    expect(events.splice(0)).toEqual(["paint"]);
    expect(frames.size).toBe(1);
  } finally {
    dispose();
  }
  expect(frames.size).toBe(0);
});
