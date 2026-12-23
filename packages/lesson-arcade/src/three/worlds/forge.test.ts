import { InstancedMesh, Light, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FORGE_HEAT_INITIAL, FORGE_HEAT_MAX, type RelicKind } from "../../rune-forge-chamber/model";
import buildForgeWorld, { type ForgeVisualState } from "./forge";

function makeVisual(overrides: Partial<ForgeVisualState> = {}): ForgeVisualState {
  return {
    elapsed: 0,
    phase: "forging",
    position: 0,
    wordCount: 4,
    heat: FORGE_HEAT_INITIAL,
    streak: 0,
    forgedCount: 0,
    currentRelicKind: "sword",
    notice: null,
    quenchProgress: 0,
    ...overrides,
  };
}

function sceneTriangles(scene: ReturnType<typeof buildForgeWorld>["scene"]): number {
  let tris = 0;
  scene.traverse((obj) => {
    if (obj instanceof Mesh) {
      const geo = obj.geometry;
      const count = geo.index ? geo.index.count / 3 : geo.getAttribute("position").count / 3;
      const multiplier = obj instanceof InstancedMesh ? obj.count : 1;
      tris += count * multiplier;
    }
  });
  return tris;
}

describe("Procedural 3D Rune Forge Chamber world", () => {
  it.each([
    [320, 196],
    [390, 464],
    [390, 525],
    [960, 360],
    [1280, 420],
    [1440, 900],
  ])("frames anvil, apprentice, ember spirit, and trophy rack cleanly inside clip bounds at %ix%i", (w, h) => {
    const world = buildForgeWorld({ low: true, motion: false });
    expect(world.camera).toBeInstanceOf(PerspectiveCamera);
    world.resize!(w, h);
    world.update(makeVisual(), { time: 0, delta: 0 });
    world.scene.updateMatrixWorld(true);

    const anchors = world.anchors!;
    for (const key of ["anvil", "apprentice", "ember", "trophyRack"] as const) {
      const projected = anchors[key].getWorldPosition(new Vector3()).project(world.camera);
      expect(Math.abs(projected.x), `${key} x out of bounds`).toBeLessThan(0.95);
      expect(Math.abs(projected.y), `${key} y out of bounds`).toBeLessThan(0.95);
    }

    const left = anchors.apprentice.getWorldPosition(new Vector3()).project(world.camera);
    const center = anchors.anvil.getWorldPosition(new Vector3()).project(world.camera);
    const right = anchors.ember.getWorldPosition(new Vector3()).project(world.camera);
    expect(left.x).toBeLessThan(center.x);
    expect(center.x).toBeLessThan(right.x);
    world.dispose!();
  });

  it("uses smooth shading on organic characters, stonework, and woodwork (reserving facets for crystals)", () => {
    const world = buildForgeWorld({ low: false, motion: false });
    const arch = world.scene.getObjectByName("forge-architecture") as Mesh;
    const wood = world.scene.getObjectByName("forge-woodwork") as Mesh;
    const apprentice = world.scene.getObjectByName("forge-apprentice")!;
    const ember = world.scene.getObjectByName("forge-ember")!;

    expect((arch.material as MeshStandardMaterial).flatShading).toBe(false);
    expect((wood.material as MeshStandardMaterial).flatShading).toBe(false);

    let smoothApprenticeMeshes = 0;
    apprentice.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && !o.material.flatShading) {
        smoothApprenticeMeshes++;
      }
    });
    expect(smoothApprenticeMeshes).toBeGreaterThanOrEqual(2);

    let smoothEmberMeshes = 0;
    ember.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && !o.material.flatShading) {
        smoothEmberMeshes++;
      }
    });
    expect(smoothEmberMeshes).toBeGreaterThanOrEqual(2);

    world.dispose!();
  });

  it("evolves weapon stages 0 -> 1 -> 2 -> 3, switches relic silhouettes, and lights up trophy rack", () => {
    const world = buildForgeWorld({ low: false, motion: true });
    const byName = (name: string) => world.scene.getObjectByName(name)!;

    world.update(makeVisual({ position: 0, wordCount: 4 }), { time: 0, delta: 0 });
    expect(byName("forge-stage-0").visible).toBe(true);
    expect(byName("forge-stage-1").visible).toBe(false);
    expect(byName("forge-stage-2").visible).toBe(false);
    expect(byName("forge-stage-3").visible).toBe(false);

    world.update(makeVisual({ position: 1, wordCount: 4, heat: 62 }), { time: 0.2, delta: 0.016 });
    expect(byName("forge-stage-0").visible).toBe(false);
    expect(byName("forge-stage-1").visible).toBe(true);

    world.update(makeVisual({ position: 2, wordCount: 4, heat: 78 }), { time: 0.4, delta: 0.016 });
    expect(byName("forge-stage-2").visible).toBe(true);

    const kinds: readonly RelicKind[] = ["sword", "staff", "shield", "spear", "axe"];
    kinds.forEach((kind, idx) => {
      world.update(
        makeVisual({
          phase: "quench",
          position: 4,
          wordCount: 4,
          heat: FORGE_HEAT_MAX,
          forgedCount: idx + 1,
          currentRelicKind: kind,
          quenchProgress: 0.5,
          notice: { seq: idx + 1, kind: "quench", at: 1000, slot: 1 },
        }),
        { time: 1 + idx, delta: 0.016 },
      );
      expect(byName("forge-stage-3").visible).toBe(true);
      expect(byName(`forge-masterwork-${kind}`).visible).toBe(true);
      expect(byName("forge-quench-ring").visible).toBe(true);
      expect(byName("forge-rune-arc").visible).toBe(false);
      expect(byName(`forge-trophy-${idx}`).visible).toBe(true);
      // Quench hero showcase invariants: relic & ember stay front-facing, hammer clears head/goggles
      expect(Math.abs(byName("forge-weapon").rotation.y)).toBeLessThan(0.35);
      expect(Math.abs(byName("forge-ember").rotation.y + 0.26)).toBeLessThan(0.3);
      expect(byName("forge-hammer-arm").rotation.z).toBeLessThan(0.25);
    });
    world.dispose!();

    // Stale strike notices (> 0.35s old on remount/tier switch) must NOT replay a phantom runeArc
    const remounted = buildForgeWorld({ low: true, motion: true });
    remounted.update(
      makeVisual({
        elapsed: 3000,
        position: 2,
        notice: { seq: 4, kind: "strike", at: 1200, slot: 1 },
      }),
      { time: 0, delta: 0 },
    );
    expect(remounted.scene.getObjectByName("forge-rune-arc")!.visible).toBe(false);
    remounted.dispose!();
  });

  it("animates strike arc/hammer, wrong cool-puff, and respects motion: false static readability", () => {
    const animated = buildForgeWorld({ low: false, motion: true });
    const getA = (name: string) => animated.scene.getObjectByName(name)!;

    animated.update(
      makeVisual({
        elapsed: 500,
        position: 1,
        notice: { seq: 1, kind: "strike", at: 500, slot: 2 },
      }),
      { time: 1.0, delta: 0.016 },
    );
    expect(getA("forge-rune-arc").visible).toBe(true);
    expect(getA("forge-ember-puff").visible).toBe(true);
    expect(getA("forge-cool-puff").visible).toBe(false);

    animated.update(
      makeVisual({
        elapsed: 900,
        position: 1,
        notice: { seq: 2, kind: "wrong", at: 900, slot: 0 },
      }),
      { time: 1.4, delta: 0.016 },
    );
    expect(getA("forge-cool-puff").visible).toBe(true);
    expect(getA("forge-rune-arc").visible).toBe(false);
    animated.dispose!();

    // Reduced motion (time: 0, delta: 0) still depicts heat scaling, stage, cool puff, and quench cleanly
    const still = buildForgeWorld({ low: true, motion: false });
    const getS = (name: string) => still.scene.getObjectByName(name)!;

    still.update(makeVisual({ heat: 20 }), { time: 0, delta: 0 });
    const coolFlameY = getS("forge-flame-outer").scale.y;
    still.update(makeVisual({ heat: 95, phase: "quench", position: 4, forgedCount: 2, quenchProgress: 0.6 }), {
      time: 0,
      delta: 0,
    });
    expect(getS("forge-flame-outer").scale.y).toBeGreaterThan(coolFlameY);
    expect(getS("forge-stage-3").visible).toBe(true);
    expect(getS("forge-quench-ring").visible).toBe(true);
    expect(getS("forge-trophy-1").visible).toBe(true);
    still.dispose!();
  });

  it("enforces a stricter Low-tier geometry, spark, and light budget and disposes cleanly", () => {
    const lowWorld = buildForgeWorld({ low: true, motion: true });
    const highWorld = buildForgeWorld({ low: false, motion: true });

    const lowSparks = lowWorld.scene.getObjectByName("forge-sparks") as InstancedMesh;
    const highSparks = highWorld.scene.getObjectByName("forge-sparks") as InstancedMesh;
    expect(lowSparks.count).toBeLessThan(highSparks.count);
    expect(sceneTriangles(lowWorld.scene)).toBeLessThan(sceneTriangles(highWorld.scene));

    let lowLights = 0;
    let highLights = 0;
    lowWorld.scene.traverse((o) => { if (o instanceof Light) lowLights++; });
    highWorld.scene.traverse((o) => { if (o instanceof Light) highLights++; });
    expect(lowLights).toBeLessThan(highLights);

    // Clean, idempotent dispose()
    lowWorld.dispose!();
    expect(lowWorld.scene.children).toHaveLength(0);
    expect(() => lowWorld.dispose!()).not.toThrow();
    expect(() => lowWorld.update(makeVisual(), { time: 1, delta: 0.016 })).not.toThrow();
    highWorld.dispose!();
  });
});
