import { Mesh, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { castleEnemyProgress, prepareCastle, reduceCastle, type CastleState } from "../../castle-defense/model";
import atlas from "../../castle-defense/flatAtlas.json";
import build, { type CastleVisualState } from "./castle";
import { MUZZLE_HEIGHT, MUZZLE_REACH } from "./castleActors";
import { CASTLE_GATE, castleRoadPoint, castleTowerPoint } from "./castleRoute";

const frame = { time: 0, delta: 0 };
const start = () => prepareCastle([{ term: "I build towers", thaiTranslation: "ฉันสร้างป้อม" }], 103, 0);
const tick = (state: CastleState, at: number) => reduceCastle(state, { type: "tick", at });
const visual = (state: CastleState): CastleVisualState => ({ ...state, bricks: state.position });

describe("isometric Castle Defense battlefield", () => {
  it.each([
    [320, 196],
    [390, 525],
    [1210, 345],
  ])("frames the long downhill march from each upper bridge to the lower gate at %i by %i", (w, h) => {
    const world = build({ low: true, motion: false });
    world.resize!(w, h);
    const board = world.scene.getObjectByName("castle-board")!;
    const left = world.anchors!["gate-west"].getWorldPosition(new Vector3()).project(world.camera);
    const right = world.anchors!["gate-east"].getWorldPosition(new Vector3()).project(world.camera);
    expect(left.x).toBeLessThan(right.x);
    for (const lane of ["west", "east"] as const) {
      const tower = world.scene.getObjectByName("tower-" + lane)!.position;
      expect(tower.x).toBe(castleTowerPoint(lane).x);
      expect(tower.z).toBe(castleTowerPoint(lane).z);
      let length = 0,
        previous: Vector3 | undefined;
      for (let i = 0; i <= 100; i++) {
        const p = castleRoadPoint(lane, i / 100);
        const projected = board.localToWorld(new Vector3(p.x, 0.045, p.z)).project(world.camera);
        expect(Math.abs(projected.x)).toBeLessThan(0.98);
        expect(Math.abs(projected.y)).toBeLessThan(0.98);
        if (i === 0) expect(projected.y).toBeGreaterThan(0.62);
        if (i === 100) {
          expect(projected.y).toBeLessThan(-0.62);
          expect(p.x).toBeCloseTo(CASTLE_GATE.x);
          expect(p.z).toBeCloseTo(CASTLE_GATE.z);
        }
        if (previous) length += Math.hypot(((projected.x - previous.x) * w) / 2, ((projected.y - previous.y) * h) / 2);
        previous = projected;
      }
      expect(length).toBeGreaterThan(h * 1.38);
    }
  });

  it.each([true, false])(
    "keeps every inside road bend facing upward and the gate approaches visible (low %s)",
    (low) => {
      const world = build({ low, motion: false });
      world.resize!(320, 196);
      const scene = world.scene;
      scene.updateMatrixWorld(true);
      const board = scene.getObjectByName("castle-board")!;
      const land = scene.getObjectByName("castle-island")!.children[0] as Mesh;
      const pos = land.geometry.getAttribute("position"),
        normals = land.geometry.getAttribute("normal");
      let faces = 0;
      for (let i = 0; i < pos.count; i += 3) {
        if (![0.022, 0.027].some((y) => [i, i + 1, i + 2].every((v) => Math.abs(pos.getY(v) - y) < 1e-6))) continue;
        expect(
          normals.getY(i),
          "triangle " + i + " @ " + pos.getX(i) + ", " + pos.getY(i) + ", " + pos.getZ(i),
        ).toBeGreaterThan(0.99);
        faces++;
      }
      expect(faces).toBeGreaterThan(480);
      const sight = new Raycaster();
      const forward = world.camera.getWorldDirection(new Vector3());
      const keep = scene.getObjectByName("castle-gatehouse")!;
      for (const lane of ["west", "east"] as const)
        for (let i = 45; i < 100; i++) {
          const p = castleRoadPoint(lane, i / 100);
          const chest = board.localToWorld(new Vector3(p.x, 0.43, p.z));
          sight.set(chest.clone().addScaledVector(forward, -20), forward);
          sight.far = 19.99;
          expect(sight.intersectObject(keep, true)).toHaveLength(0);
        }
    },
  );

  it.each([
    [320, 196],
    [390, 525],
  ])("projects the atlas and Three world onto the same stage at %i by %i", (w, h) => {
    const world = build({ low: true, motion: false });
    world.resize!(w, h);
    const board = world.scene.getObjectByName("castle-board")!;
    const fit = Math.min(w / atlas.width, h / atlas.height);
    // Interior points near both bridges and the keep, at different heights to verify pitch as well as zoom.
    for (const [x, y, z] of [
      [-1.7, 0.22, -4.7],
      [1.05, 0.64, -4.4],
      [1.21, 0.37, 4.45],
    ]) {
      const clip = board.localToWorld(new Vector3(x, y, z)).project(world.camera);
      const flatX = atlas.origin.x + x * atlas.axisX.x + y * atlas.axisY.x + z * atlas.axisZ.x;
      const flatY = atlas.origin.y + x * atlas.axisX.y + y * atlas.axisY.y + z * atlas.axisZ.y;
      expect(Math.abs((flatX - atlas.width / 2) * fit - (clip.x * w) / 2)).toBeLessThan(1);
      expect(Math.abs((flatY - atlas.height / 2) * fit + (clip.y * h) / 2)).toBeLessThan(1);
    }
  });

  it.each([false, true])(
    "walks along the shared road and shows fired bolts and impacts on model time (reduced %s)",
    (reduced) => {
      const world = build({ low: true, motion: !reduced }),
        find = (name: string) => world.scene.getObjectByName(name)!;
      const round = start(),
        state = tick(round, 4600),
        shot = state.shots[0];
      expect(shot).toBeDefined();
      world.update(visual(state), frame);
      const point = castleRoadPoint(shot.lane, castleEnemyProgress(state.enemies[0], state.elapsed));
      const actor = find("raider-0");
      expect(actor.position.x).toBeCloseTo(point.x);
      expect(actor.position.z).toBeCloseTo(point.z);
      expect(find("castle-bolt-0").visible).toBe(true);
      expect(find("castle-impact-0").visible).toBe(false);
      const launch = tick(round, shot.firedAt);
      world.update(visual(launch), frame);
      const source = find("castle-bolt-0").position.clone(),
        tower = find("tower-" + shot.lane).position;
      expect(source.y).toBeCloseTo(MUZZLE_HEIGHT + tower.y);
      expect(Math.hypot(source.x - tower.x, source.z - tower.z)).toBeCloseTo(MUZZLE_REACH);
      const landed = tick(launch, shot.impactAt);
      world.update(visual(landed), frame);
      expect(find("castle-bolt-0").visible).toBe(false);
      expect(find("castle-impact-0").visible).toBe(true);
      const target = castleRoadPoint(shot.lane, shot.targetProgress);
      expect(find("castle-impact-0").position.x).toBeCloseTo(target.x);
      expect(find("raider-0").position.z).toBeCloseTo(target.z);
      world.update(visual(tick(landed, shot.impactAt + 400)), frame);
      expect(find("castle-impact-0").visible).toBe(false);
    },
  );

  it("reveals the first upgrade on the chosen turret and removes enemies only on confirmed defeat", () => {
    const world = build({ low: false, motion: true }),
      find = (name: string) => world.scene.getObjectByName(name)!;
    let state = start();
    world.update(visual(state), frame);
    expect(find("tower-wings-west").visible).toBe(false);
    const lane = state.enemies[0].lane;
    while (state.phase === "words")
      state = reduceCastle(state, { type: "word", choice: state.correctChoice!, at: state.elapsed + 80 });
    state = reduceCastle(state, { type: "build", lane, sentence: state.sentence, at: state.elapsed + 80 });
    world.update(visual(state), frame);
    expect(find("tower-wings-" + lane).visible).toBe(true);
    expect(find("tower-crown-" + lane).visible).toBe(false);
    const before = tick(state, 4600);
    world.update(visual(before), frame);
    expect(find("raider-0").visible).toBe(true);
    const after = tick(before, before.shots[0].impactAt);
    world.update(visual(after), frame);
    expect(after.defeated).toBe(1);
    expect(find("raider-0").visible).toBe(false);
    expect(find("castle-impact-0").visible).toBe(true);
  });
});
