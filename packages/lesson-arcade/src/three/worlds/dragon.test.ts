import { AnimationClip, BoxGeometry, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Vector3, type InstancedMesh, type MeshStandardMaterial, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { DRAGON_OUTRO_MS, GATE_FLIGHT_MS, type FlightOutcome, type GateSide } from "../../dragon-flight/model";
import { flightBeats } from "../../dragon-flight/motion";
import build, { type DragonPresentation } from "./dragon";

const ready: DragonPresentation = {
  phase: "gate",
  chosenSide: null,
  outcome: null,
  flightProgress: 0,
  segment: 0,
  flock: 1,
  joined: false,
  tutorialGate: -1,
  bossOpened: false,
  outroElapsedMs: 0,
  previewSide: null,
  previewStrength: 0,
};

function emissive(portal: Object3D) {
  return (portal.getObjectByName("portal-ring") as Mesh<never, MeshStandardMaterial>).material.emissiveIntensity;
}

const frame = { time: 0, delta: 0 };
const answer = (outcome: FlightOutcome, chosenSide: GateSide | null, age: number): DragonPresentation => ({
  ...ready, phase: "flight", chosenSide, outcome, flightProgress: age / GATE_FLIGHT_MS,
});
const forward = (object: Object3D) => new Vector3(0, 0, -1).applyQuaternion(object.quaternion);

describe("dragon scene framing", () => {
  it.each([[320, 568], [390, 844], [320, 512], [1280, 720]])("frames both lanes and the flock at %d×%d", (width, height) => {
    const world = build({ low: true, motion: true });
    world.resize!(width, height);
    world.update(ready, { time: 0, delta: 0 });

    const left = world.scene.getObjectByName("dragon-portal-left")!.position.clone().project(world.camera);
    const right = world.scene.getObjectByName("dragon-portal-right")!.position.clone().project(world.camera);
    const hero = world.scene.getObjectByName("dragon-flock")!.position.clone().project(world.camera);

    expect(left.x).toBeCloseTo(-0.5);
    expect(right.x).toBeCloseTo(0.5);
    expect(left.y).toBeCloseTo(right.y);
    expect(left.y).toBeGreaterThan(hero.y);
    expect(hero.x).toBeCloseTo(0);
    expect(hero.y).toBeGreaterThan(-0.52);
  });

  it("lights the previewed portal, banks the flock, and flies through the confirmed lane", () => {
    const world = build({ low: true, motion: true });
    world.resize!(390, 844);
    const left = world.scene.getObjectByName("dragon-portal-left")!;
    const right = world.scene.getObjectByName("dragon-portal-right")!;
    const flock = world.scene.getObjectByName("dragon-flock")!;
    world.update({ ...ready, previewSide: 1, previewStrength: 0.85 }, { time: 0, delta: 0.04 });

    expect(emissive(right)).toBeGreaterThan(emissive(left));
    expect(flock.rotation.z).toBeLessThan(0);
    expect(flock.position.x).toBeGreaterThan(0);

    const previewX = flock.position.x;
    world.update({ ...answer("correct", 1, 0), launchStrength: 0.85 }, frame);
    expect(flock.position.x).toBeCloseTo(previewX);
    world.update(answer("correct", 1, 430), frame);
    expect(flock.position.x).toBeCloseTo(right.position.x);
    expect(flock.position.y).toBeCloseTo(right.position.y);
    expect(flock.position.z).toBeCloseTo(right.position.z);
    world.update(answer("correct", 1, 540), frame);
    expect(flock.position.z).toBeLessThan(right.position.z);
    expect(forward(flock).z).toBeLessThan(-0.8);
  });

  it("preserves the directional cue without banking in reduced motion", () => {
    const world = build({ low: true, motion: false });
    world.resize!(320, 568);
    world.update({ ...ready, previewSide: 0, previewStrength: 1 }, { time: 0, delta: 0 });

    expect(emissive(world.scene.getObjectByName("dragon-portal-left")!)).toBeGreaterThan(emissive(world.scene.getObjectByName("dragon-portal-right")!));
    expect(world.scene.getObjectByName("dragon-flock")!.rotation.z).toBeCloseTo(0);
  });
});

describe("Dragon Flight expressive outcomes", () => {
  it("lights the gate on crossing and recruits once", () => {
    const world = build({ low: true, motion: true });
    world.resize!(320, 512);
    const result = answer("correct", 1, 510);
    const pulse = world.scene.getObjectByName("dragon-gate-pulse")!;
    const recruit = world.scene.getObjectByName("dragon-recruit")!;
    const sparks = world.scene.getObjectByName("dragon-outcome-sparks") as InstancedMesh;
    world.update({ ...result, joined: true, flock: 2 }, { time: 0.6, delta: 0.04 });

    expect(forward(world.scene.getObjectByName("dragon-flock")!).z).toBeLessThan(0);
    expect(pulse.position.x).toBeCloseTo(world.scene.getObjectByName("dragon-portal-right")!.position.x);
    expect(pulse.visible).toBe(true);
    expect(sparks.visible).toBe(false);
    expect(sparks.count).toBe(6);
    expect(recruit.visible).toBe(true);

    world.update({ ...result, joined: false, flock: 2, segment: 1 }, { time: 1.6, delta: 0.04 });
    expect(recruit.visible).toBe(false);
    expect(pulse.visible).toBe(true);
  });

  it.each([0, 1] as const)("deflects before the wrong portal %d without playing the rescue pulse", (side) => {
    const world = build({ low: false, motion: true });
    world.resize!(390, 844);
    const flock = world.scene.getObjectByName("dragon-flock")!;
    const portal = world.scene.getObjectByName(side === 0 ? "dragon-portal-left" : "dragon-portal-right")!;
    world.update(answer("incorrect", side, 472), frame);
    expect(world.scene.getObjectByName("dragon-jaw")!.rotation.x).toBeLessThan(-0.4);
    expect(world.scene.getObjectByName("dragon-eye-left")!.scale.y).toBeGreaterThan(1);
    expect(world.scene.getObjectByName("dragon-gate-pulse")!.visible).toBe(false);
    expect(world.scene.getObjectByName("dragon-recruit")!.visible).toBe(false);
    expect(flock.position.z).toBeGreaterThan(portal.position.z);
    expect(forward(flock).x * (side * 2 - 1)).toBeLessThan(0);
  });

  it("shows both closed gates and glides through the middle on a timeout", () => {
    const world = build({ low: true, motion: true });
    world.resize!(320, 568);
    world.update(answer("late", null, 510), frame);
    const flock = world.scene.getObjectByName("dragon-flock")!;
    expect(flock.position.x).toBeCloseTo(0);
    expect(forward(flock).x).toBeCloseTo(0);
    expect(emissive(world.scene.getObjectByName("dragon-portal-left")!)).toBe(0.05);
    expect(emissive(world.scene.getObjectByName("dragon-portal-right")!)).toBe(0.05);
    expect(world.scene.getObjectByName("dragon-jaw")!.rotation.x).toBeCloseTo(-0.045);
  });

  it.each([[320, 568], [1280, 720]])("returns to the same waiting pose at %d×%d", (width, height) => {
    const world = build({ low: true, motion: true });
    world.resize!(width, height);
    const lead = world.scene.getObjectByName("dragon-lead")!;
    const flock = world.scene.getObjectByName("dragon-flock")!;
    world.update(ready, frame);
    const waiting = flock.position.clone();
    const scale = lead.scale.clone();
    world.update(answer("correct", 0, 735), frame);
    expect(flock.visible).toBe(false);
    expect(world.scene.getObjectByName("dragon-storm-clouds")!.visible).toBe(true);
    world.update(answer("correct", 0, GATE_FLIGHT_MS), frame);
    expect(flock.visible).toBe(true);
    expect(flock.position).toEqual(waiting);
    expect(lead.scale).toEqual(scale);
  });

  it("continues the finale from the shared timestamp on a freshly mounted renderer", () => {
    const done: DragonPresentation = { ...ready, phase: "boss", bossOpened: true, flock: 3, outroElapsedMs: flightBeats.hold };
    for (const low of [false, true]) {
      const world = build({ low, motion: true });
      world.resize!(320, 568);
      world.update(done, { time: 0, delta: 0 });
      expect(world.scene.getObjectByName("dragon-storm-clouds")!.visible).toBe(false);
      const flock = world.scene.getObjectByName("dragon-flock")!;
      const portrait = forward(flock);
      expect(portrait.z).toBeGreaterThan(0.54);
      expect(Math.abs(portrait.x)).toBeGreaterThan(0.50);
      expect(world.scene.getObjectByName("dragon-wing-right")!.rotation.z).toBeGreaterThan(0.5);
      expect(world.scene.getObjectByName("dragon-outcome-sparks")!.visible).toBe(true);

      world.update({ ...done, bossOpened: false }, { time: 0, delta: 0 });
      expect(world.scene.getObjectByName("dragon-storm-clouds")!.visible).toBe(true);
      expect(flock.position.x).toBeLessThan(0);
      expect(world.scene.getObjectByName("dragon-outcome-sparks")!.visible).toBe(false);
    }
  });

  it("starts a mid-flight finale at its entry pose and sends the companions through the cloud gap later", () => {
    const world = build({ low: true, motion: true });
    world.resize!(320, 568);
    const flock = world.scene.getObjectByName("dragon-flock")!;
    const entryFlight = answer("correct", 1, 342);
    world.update(entryFlight, frame);
    const entry = flock.position.clone();
    const heading = flock.quaternion.clone();
    world.update({ ...ready, phase: "boss", flock: 4, bossOpened: true, entryFlight }, frame);
    expect(flock.position.distanceTo(entry)).toBeCloseTo(0);
    expect(flock.quaternion.angleTo(heading)).toBeCloseTo(0);

    world.update({ ...ready, phase: "boss", flock: 4, bossOpened: true, outroElapsedMs: flightBeats.passage }, frame);
    const firstCompanion = flock.children[1].getWorldPosition(new Vector3());
    expect(firstCompanion.z).toBeGreaterThan(flock.position.z + 0.2);
    expect(flock.position.z).toBeCloseTo(-6.6);
  });

  it.each([true, false])("shows all ten rescues in the curtain call in six batched meshes (low=%s)", (low) => {
    const world = build({ low, motion: true });
    world.resize!(320, 512);
    const boss = { ...ready, phase: "boss" as const, bossOpened: true, flock: 11 };
    world.update({ ...boss, outroElapsedMs: flightBeats.passage }, frame);
    const wake = world.scene.getObjectByName("dragon-wingtip-wake") as Mesh;
    expect(wake.visible).toBe(true);
    expect(Array.from(wake.geometry.getAttribute("position").array).every(Number.isFinite)).toBe(true);

    world.update({ ...boss, outroElapsedMs: flightBeats.hold }, frame);
    expect(wake.visible).toBe(false);
    const flock = world.scene.getObjectByName("dragon-flock")!;
    const batches = world.scene.getObjectByName("dragon-hatchlings")!.children as InstancedMesh[];
    expect(batches).toHaveLength(6);
    expect(batches.every((mesh) => mesh.count === 10)).toBe(true);
    const slots = flock.children.slice(1, 11).map((bird) => bird.getWorldPosition(new Vector3()).project(world.camera));
    expect(slots.every(({ x, y }) => Math.abs(x) < 0.8 && Math.abs(y) < 0.6)).toBe(true);
    for (const [i, bird] of slots.entries()) {
      expect(slots.slice(i + 1).every((other) => Math.hypot(bird.x - other.x, bird.y - other.y) > 0.12)).toBe(true);
    }
  });

  it("uses a static finale expression and skips moving particles in reduced motion", () => {
    const world = build({ low: true, motion: false });
    world.resize!(320, 568);
    const flock = world.scene.getObjectByName("dragon-flock")!;
    const boss = { ...ready, phase: "boss" as const, bossOpened: true };
    world.update({ ...boss, outroElapsedMs: 0 }, frame);
    const held = flock.position.clone();
    world.update({ ...boss, outroElapsedMs: flightBeats.resolve - 1 }, frame);
    expect(flock.position).toEqual(held);
    world.update({ ...ready, phase: "boss", bossOpened: true, outroElapsedMs: DRAGON_OUTRO_MS }, { time: 12, delta: 0.04 });
    expect(world.scene.getObjectByName("dragon-storm-clouds")!.visible).toBe(false);
    expect(world.scene.getObjectByName("dragon-outcome-sparks")!.visible).toBe(false);
    expect(world.scene.getObjectByName("dragon-wingtip-wake")!.visible).toBe(false);
    expect(forward(flock).z).toBeGreaterThan(0.54);
  });
});

function heroAsset() {
  const model = new Group();
  const body = new Mesh(new BoxGeometry(4, 1, 3));
  const head = new Group();
  head.name = "Head";
  const left = new Group();
  left.name = "Wing_L";
  const right = new Group();
  right.name = "Wing_R";
  body.morphTargetDictionary = { Smile: 0, Surprise: 1, Blink: 2 };
  body.morphTargetInfluences = [0, 0, 0];
  // A non-zero authored wing pose must still be the neutral pose when the
  // screen is in reduced motion and the game animation supplies zero flap.
  left.rotation.z = 0.12;
  model.add(body, head, left, right);
  return { model, body, head, left, right };
}

describe("Dragon Flight lead asset", () => {
  it.each([false, true])("uses the procedural avatar until the authored model is ready (low=%s)", async (low) => {
    const asset = heroAsset();
    const loaded = Promise.resolve(asset.model);
    const world = build({ low, motion: true }, () => loaded);
    const lead = world.scene.getObjectByName("dragon-lead")!;
    const fallback = lead.getObjectByName("dragon-hero-procedural")!;
    expect(fallback.visible).toBe(true);
    expect(lead.getObjectByName("dragon-hero-gltf")).toBeUndefined();
    world.resize!(320, 568);
    const frame = { time: 0.6, delta: 0 };
    const inFlight = { ...ready, phase: "flight", chosenSide: 1, flightProgress: 0.67, outcome: "correct" } as const;
    world.update(inFlight, frame);
    const flightBank = lead.rotation.y;

    await loaded;
    expect(lead.getObjectByName("dragon-hero-gltf")).toBe(asset.model);
    expect(fallback.visible).toBe(false);
    expect(asset.model.scale.x).toBeCloseTo(3.68 / 4);

    world.update(inFlight, frame);
    expect(lead.rotation.y).toBeCloseTo(flightBank);
    expect(asset.body.morphTargetInfluences).toEqual([1, 0, 0]);
    expect(asset.head.quaternion).not.toEqual(new Quaternion());

    world.update({ ...answer("incorrect", 0, 472), segment: 1 }, frame);
    expect(asset.body.morphTargetInfluences).toEqual([0, 1, 0]);
    world.update(ready, { time: 3.11, delta: 0.04 });
    expect(asset.body.morphTargetInfluences?.[2]).toBeCloseTo(1);

    const dispose = vi.fn();
    asset.body.geometry.addEventListener("dispose", dispose);
    world.dispose!();
    world.dispose!();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(lead.getObjectByName("dragon-hero-gltf")).toBeUndefined();
  });

  it("adds a static salute without losing the authored rest pose", async () => {
    const asset = heroAsset();
    const loaded = Promise.resolve(asset.model);
    const world = build({ low: true, motion: false }, () => loaded);
    const authoredPose = asset.left.quaternion.clone();
    await loaded;

    world.update(ready, { time: 3.11, delta: 0 });
    expect(asset.left.quaternion.angleTo(authoredPose)).toBeCloseTo(0);
    expect(asset.body.morphTargetInfluences).toEqual([0, 0, 0]);
    world.update({ ...ready, phase: "boss", bossOpened: true, outroElapsedMs: 2_200 }, { time: 3.15, delta: 0 });
    expect(asset.left.quaternion.angleTo(authoredPose)).toBeGreaterThan(0.5);
    expect(asset.body.morphTargetInfluences?.[0]).toBe(1);
    const wingNormal = new Vector3(1, 0, 0).applyQuaternion(asset.left.quaternion);
    expect(wingNormal.y).toBeGreaterThan(0.5);
    world.dispose!();
  });

  it("samples authored clips on the game timeline instead of from the render loop", async () => {
    const asset = heroAsset();
    const press = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.8);
    const rest = new Quaternion();
    const track = () => new QuaternionKeyframeTrack("Wing_L.quaternion", [0, 1], [...rest.toArray(), ...press.toArray()]);
    asset.model.animations = ["Cruise", "Launch", "Glide", "GustRecover", "WingShow"].map((name) => new AnimationClip(name, 1, [track()]));
    const loaded = Promise.resolve(asset.model);
    const world = build({ low: true, motion: true }, () => loaded);
    await loaded;

    world.update(answer("correct", 0, 215), { time: 0.12, delta: 0.01 });
    const sampled = asset.left.quaternion.clone();
    expect(sampled.angleTo(rest)).toBeCloseTo(0.4);
    world.update(answer("correct", 0, 215), { time: 9.4, delta: 0.07 });
    expect(asset.left.quaternion.angleTo(sampled)).toBeCloseTo(0);
    world.update(answer("correct", 0, 390), { time: 9.4, delta: 0 });
    expect(asset.left.quaternion.angleTo(rest)).toBeGreaterThan(0.7);
    world.dispose!();
  });

  it("retains the fallback if loading fails or the asset cannot express the game poses", async () => {
    const incomplete = heroAsset();
    incomplete.body.morphTargetDictionary = { Smile: 0 };
    const dispose = vi.fn();
    incomplete.body.geometry.addEventListener("dispose", dispose);
    const requests = [Promise.reject(new Error("offline")), Promise.resolve(incomplete.model)];
    for (const result of requests) {
      const world = build({ low: true, motion: true }, () => result);
      await result.catch(() => null);
      expect(world.scene.getObjectByName("dragon-hero-procedural")?.visible).toBe(true);
      expect(world.scene.getObjectByName("dragon-hero-gltf")).toBeUndefined();
      world.dispose!();
    }
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("aborts on a graphics change and releases any model decoded after the world was disposed", async () => {
    const asset = heroAsset();
    let deliver!: (model: Group) => void;
    const loaded = new Promise<Group>((resolve) => { deliver = resolve; });
    const load = vi.fn<(signal: AbortSignal) => Promise<Group>>(() => loaded);
    const dispose = vi.fn();
    asset.body.geometry.addEventListener("dispose", dispose);
    const world = build({ low: true, motion: true }, load);
    expect(load.mock.calls[0][0].aborted).toBe(false);
    world.dispose!();
    expect(load.mock.calls[0][0].aborted).toBe(true);

    deliver(asset.model);
    await loaded;
    expect(world.scene.getObjectByName("dragon-hero-gltf")).toBeUndefined();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
