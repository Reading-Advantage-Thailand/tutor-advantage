import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createRunes, findRunePair, reduceRunes, type RuneState } from "../../rune-match/model";
import build from "./rune";
import {
  RUNE_CORE_POINT,
  RUNE_ENEMY_CAST,
  RUNE_SHIELD_POINT,
  runeArmorLoss,
  runeBattleFrame,
  runeFrameState,
  runePadPoint,
  runeScreenPoint,
  runeViewSpan,
  type RuneVisualState,
} from "./runeLayout";

const words = [
  { term: "star", translation: "ดาว" },
  { term: "rain", translation: "ฝน" },
  { term: "forest", translation: "ป่า" },
];
function pair(state: RuneState, atMs: number, correct = true) {
  const [from, right] = findRunePair(state.cells)!;
  const to = correct
    ? right
    : state.cells.findIndex((t) => t.face === "meaning" && t.word.meaningKey !== state.cells[from].word.meaningKey);
  const selected = reduceRunes(state, { type: "pick", cell: from, tileId: state.cells[from].id, atMs });
  return reduceRunes(selected, { type: "pick", cell: to, tileId: state.cells[to].id, atMs });
}
function view(state: RuneState, age = 0): RuneVisualState {
  const { hearts, bossHp, matched, guardTurn, selected, event } = state;
  return {
    hearts,
    bossHp,
    matched,
    guardTurn,
    selection: selected,
    columns: state.cells.filter((c) => c.face === "term").length,
    event: event && { id: event.id, kind: event.kind, from: event.from, ageMs: age },
  };
}
const first = () => createRunes(words, 23);
const vector = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);

describe("the prism observatory", () => {
  it.each([
    [320, 149],
    [320, 209],
    [390, 558],
    [960, 310],
  ])("fits both sides and keeps baked projection aligned at %ix%i", (w, h) => {
    const world = build({ low: true, motion: false });
    world.resize!(w, h);
    world.update(view(first()), { time: 0, delta: 0 });
    for (const point of [runePadPoint(0, 2), runePadPoint(1, 2), RUNE_CORE_POINT]) {
      const actual = vector(point).project(world.camera),
        projected = runeScreenPoint(point, w, h);
      expect((actual.x + 1) / 2).toBeCloseTo(projected.x, 6);
      expect((1 - actual.y) / 2).toBeCloseTo(projected.y, 6);
    }
    const head = world.scene.getObjectByName("rune-golem-head")!;
    const box = new Box3().setFromObject(head),
      top = box.max.clone().project(world.camera);
    const left = world.scene.getObjectByName("rune-pad-0")!.getWorldPosition(new Vector3()).project(world.camera);
    expect(top.y).toBeLessThan(0.99);
    expect(left.x).toBeGreaterThan(-0.94);
    expect(left.x).toBeLessThan(-0.13);
    if (h > w) expect(runeViewSpan(w, h)).toBeLessThan(((6.35 * h) / w) * 0.9);
  });

  it.each([true, false])(
    "fires from the lifted selected stone and cracks the boss once at actual contact (low %s)",
    (low) => {
      const world = build({ low, motion: true }),
        get = (n: string) => world.scene.getObjectByName(n)!;
      const accepted = pair(first(), 100),
        input = { ...view(accepted), bossHp: 7 };
      const frame = (ageMs: number, time = 0) =>
        world.update({ ...input, event: { ...input.event!, ageMs } }, { time, delta: 0 });
      frame(45);
      const projectile = get("rune-projectile");
      expect(projectile.visible).toBe(true);
      expect(
        projectile.position.distanceTo(get("rune-pad-" + input.event!.from).getWorldPosition(new Vector3())),
      ).toBeLessThan(0.001);
      expect(get("rune-plate-0").visible).toBe(true);
      frame(479);
      frame(479, 0.087);
      expect(get("rune-impact").visible).toBe(false);
      expect(get("rune-crack-0").visible).toBe(false);
      frame(480);
      expect(projectile.visible).toBe(false);
      expect(get("rune-impact").visible).toBe(true);
      expect(get("rune-plate-0").visible).toBe(false);
      expect(get("rune-rubble-0").visible).toBe(true);
      frame(765);
      expect(get("rune-impact").visible).toBe(false);
      expect(get("rune-crack-0").visible).toBe(true);
    },
  );

  it("holds the raised casting arm while reading, intercepts orange at the shield and returns one shot to the core", () => {
    const strike = pair(first(), 100),
      guardSetup = reduceRunes(strike, { type: "tick", atMs: 1000 });
    const preview = runeBattleFrame(view(guardSetup));
    expect(guardSetup.guardTurn).toBe(true);
    expect(preview.charge).toBeGreaterThan(0.8);
    expect(preview.missile).toBeNull();
    const guard = pair(guardSetup, 1100);
    expect(guard.event?.kind).toBe("guard");
    const f = (age: number) => runeBattleFrame(view(guard, age));
    expect(f(45).missile?.point).toEqual(RUNE_ENEMY_CAST);
    expect(f(45).telegraph).toBe(0);
    expect(f(349).missile?.tone).toBe("ember");
    expect(runeFrameState(view(guard, 349), 85).event!.ageMs).toBeLessThan(350);
    expect(f(350)).toMatchObject({
      shield: 1,
      hp: 9,
      hearts: 3,
      impact: { kind: "catch", point: RUNE_SHIELD_POINT },
      missile: { tone: "reflect", point: RUNE_SHIELD_POINT },
    });
    expect(f(625).missile!.point.x).toBeGreaterThan(0.6);
    expect(f(650)).toMatchObject({
      hp: 8,
      hearts: 3,
      missile: null,
      impact: { kind: "strike", point: RUNE_CORE_POINT },
    });
  });

  it.each([true, false])(
    "shows the loss at the player's pedestal through the full mistake, with no successful ward (motion %s)",
    (motion) => {
      const world = build({ low: true, motion }),
        get = (n: string) => world.scene.getObjectByName(n)!;
      const miss = pair(first(), 100, false);
      for (const age of [0, 205, 499, 500, 885]) {
        const s = view(miss, age),
          frame = runeBattleFrame(s, motion);
        world.update(s, { time: 1, delta: 0 });
        expect(frame.hp).toBe(10);
        expect(frame.hearts).toBe(age < 500 ? 3 : 2);
        expect(get("rune-heart-2").visible).toBe(age < 500);
        expect(get("rune-shield").visible).toBe(false);
        expect(get("rune-cast-flash").visible).toBe(false);
        expect(frame.recoil).toBe(0);
        if (age === 500) expect(frame.impact?.kind).toBe("hit");
      }
    },
  );
  it("keeps the final pose, rubble and open core after remount with reduced motion or a new graphics tier", () => {
    const accepted = pair(first(), 100);
    const s = { ...view(accepted, 480), bossHp: 0, matched: 10 };
    expect(runeArmorLoss(0)).toBe(3);
    expect(runeBattleFrame({ ...s, event: { ...s.event!, ageMs: 479 } }).collapse).toBe(0);
    for (const low of [true, false]) {
      const world = build({ low, motion: !low });
      world.update({ ...s, event: null }, { time: 2, delta: 0 });
      expect(world.scene.getObjectByName("rune-golem-torso")!.position.y).toBeLessThan(-0.45);
      expect(world.scene.getObjectByName("rune-plate-2")!.visible).toBe(false);
      expect(world.scene.getObjectByName("rune-rubble-2")!.visible).toBe(true);
      expect(world.scene.getObjectByName("rune-core")!.scale.x).toBeLessThan(0.4);
    }
  });
});
