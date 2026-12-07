import { InstancedMesh, Line, type Material, Mesh, PerspectiveCamera, Points, type Scene, Texture, Vector3, WebGLRenderer } from "three";
import { getDrawingSize, qualityProfiles, type GraphicsQuality } from "./quality";
import type { ThreeWorld, WorldFactory } from "./types";

function disposeScene(scene: Scene) {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Line || object instanceof Points)) return;
    if (object instanceof InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
    }
  });
  const textures = new Set<Texture>();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof Texture) textures.add(value);
    }
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  scene.clear();
}

export function mountWorld<State>({ surface, factory, quality, motion, state, ready, failed, project }: {
  surface: HTMLElement;
  factory: WorldFactory<State>;
  quality: GraphicsQuality;
  motion: boolean;
  state: () => State;
  ready: () => void;
  failed: () => void;
  project: (id: string, position: { x: number; y: number } | null) => void;
}) {
  const profile = qualityProfiles[quality];
  const low = quality === "low";
  const canvas = document.createElement("canvas");
  const options = { alpha: false, antialias: profile.antialias, powerPreference: low ? "low-power" : "default" } as const;
  const context = canvas.getContext("webgl2", options) as WebGL2RenderingContext | null;
  if (!context) throw new Error("WebGL 2 is unavailable");

  const renderer = new WebGLRenderer({ canvas, context, ...options });
  function releaseRenderer() {
    renderer.dispose();
    renderer.forceContextLoss();
  }

  let world: ThreeWorld<State>;
  try {
    world = factory({ low, motion });
  } catch (error) {
    releaseRenderer();
    throw error;
  }
  const anchors = Object.entries(world.anchors ?? {});
  const point = new Vector3();
  canvas.dataset.graphicsQuality = quality;
  canvas.dataset.fpsLimit = String(motion ? profile.fps : Math.min(profile.fps, 24));
  surface.append(canvas);

  const interval = 1000 / (motion ? profile.fps : Math.min(profile.fps, 24));
  let nextFrame = 0;
  let renderAfter = 0;
  let lastFrame = 0;
  let motionTime = 0;
  let disposed = false;
  let painted = false;
  let drawable = false;
  let metricsAfter = 0;
  let viewWidth = 0;
  let viewHeight = 0;

  function paint(now: number) {
    const delta = lastFrame && motion ? Math.min((now - lastFrame) / 1000, 0.07) : 0;
    motionTime += delta;
    lastFrame = now;
    try {
      world.update(state(), { time: motionTime, delta });
      renderer.render(world.scene, world.camera);
      for (const [id, anchor] of anchors) {
        anchor.getWorldPosition(point).project(world.camera);
        project(id, Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1
          ? { x: (point.x + 1) * 50, y: (1 - point.y) * 50 }
          : null);
      }
      if (now >= metricsAfter) {
        canvas.dataset.drawCalls = String(renderer.info.render.calls);
        canvas.dataset.triangles = String(renderer.info.render.triangles);
        metricsAfter = now + 1000;
      }
      if (!painted) {
        painted = true;
        ready();
      }
    } catch {
      fail();
    }
  }

  function frame(now: number) {
    if (disposed || document.hidden || !drawable) return;
    nextFrame = requestAnimationFrame(frame);
    if (now + 0.5 < renderAfter) return;
    renderAfter = renderAfter && now - renderAfter < interval ? renderAfter + interval : now + interval;
    paint(now);
  }

  function restartLoop() {
    cancelAnimationFrame(nextFrame);
    renderAfter = 0;
    lastFrame = 0;
    if (!disposed && !document.hidden && drawable) nextFrame = requestAnimationFrame(frame);
  }

  function resize() {
    if (disposed) return;
    const { clientWidth: width, clientHeight: height } = surface;
    const wasDrawable = drawable;
    drawable = width > 0 && height > 0;
    if (!drawable) {
      cancelAnimationFrame(nextFrame);
      lastFrame = 0;
      return;
    }
    try {
      const buffer = getDrawingSize(width, height, window.devicePixelRatio || 1, quality);
      const bufferChanged = canvas.width !== buffer.width || canvas.height !== buffer.height;
      const viewChanged = width !== viewWidth || height !== viewHeight;
      if (wasDrawable && !viewChanged && !bufferChanged) return;
      if (bufferChanged) renderer.setSize(buffer.width, buffer.height, false);
      if (viewChanged) {
        viewWidth = width;
        viewHeight = height;
        if (world.resize) world.resize(width, height);
        else if (world.camera instanceof PerspectiveCamera) {
          world.camera.aspect = width / height;
          world.camera.updateProjectionMatrix();
        }
      }
      if (!document.hidden) {
        // Resizing a WebGL drawing buffer clears it. Paint before the browser composites this layout.
        const now = performance.now();
        renderAfter = now + interval;
        paint(now);
        if (!disposed && !wasDrawable) nextFrame = requestAnimationFrame(frame);
      }
    } catch {
      fail();
    }
  }

  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(nextFrame);
    observer?.disconnect();
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", restartLoop);
    canvas.removeEventListener("webglcontextlost", fail);
    world.dispose?.();
    disposeScene(world.scene);
    releaseRenderer();
    canvas.remove();
  }

  function fail() {
    dispose();
    failed();
  }

  canvas.addEventListener("webglcontextlost", fail);
  document.addEventListener("visibilitychange", restartLoop);
  window.addEventListener("resize", resize);
  observer?.observe(surface);
  resize();
  return dispose;
}
