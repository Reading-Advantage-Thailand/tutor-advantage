import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  createLibrary,
  libraryCollected,
  libraryGhost,
  libraryVisualTrips,
  reduceLibrary,
  type LibraryState,
} from "../../enchanted-library/model";
import build from "./library";
import {
  libraryFrameTrips,
  libraryBookPoint,
  libraryFlamePoint,
  libraryLightEffect,
  libraryOwlPose,
  libraryScreenPoint,
  libraryShelfAnchor,
  libraryStarPoint,
  type LibraryVisualState,
} from "./libraryLayout";

const items = [
  { term: "moon", translation: "ดวงจันทร์" },
  { term: "cat", translation: "แมว" },
  { term: "sun", translation: "ดวงอาทิตย์" },
];
function currentShelf(s: LibraryState) {
  return s.shelves.findIndex((book) => book?.key === s.prompts[s.promptIndex]?.key);
}
const tick = (state: LibraryState, atMs: number) => reduceLibrary(state, { type: "tick", atMs });
function take(s: LibraryState, atMs: number, shelf = currentShelf(s)) {
  return reduceLibrary(s, { type: "take", shelf, bookKey: s.shelves[shelf]!.key, promptIndex: s.promptIndex, atMs });
}
function visible(s: LibraryState): LibraryVisualState {
  const ghost = libraryGhost(s.seed, s.elapsedMs),
    trips = libraryVisualTrips(s),
    trip = trips.at(-1);
  return {
    ghostShelf: ghost.shelf,
    ghostPhase: ghost.phase,
    trips,
    books: s.shelves.map(Boolean),
    collected: libraryCollected(s),
    pickedShelf: trip?.id === s.promptIndex ? trip.shelf : null,
    wrongShelf: s.feedback?.kind === "wrong" ? s.feedback.shelf : null,
    flames: s.flames,
    stars: s.stars,
    mistake:
      s.feedback?.kind === "wrong"
        ? {
            shelf: s.feedback.shelf,
            correctShelf: s.feedback.correctShelf,
            elapsedMs: s.elapsedMs - s.feedback.startedAtMs,
          }
        : null,
  };
}
function show(low = true, motion = true) {
  const world = build({ low, motion });
  return {
    world,
    obj: (name: string) => world.scene.getObjectByName(name)!,
    draw: (s: LibraryState, time = 0) => world.update(visible(s), { time, delta: 0 }),
  };
}

describe("moonlit library", () => {
  it.each([
    [320, 350],
    [390, 600],
    [960, 388],
  ])("places the actual book labels on their three shelves at %i×%i", (w, h) => {
    const { world } = show();
    world.resize!(w, h);
    let lastY = 0;
    for (let i = 0; i < 3; i++) {
      const p = world.anchors!["book-" + i].getWorldPosition(new Vector3()).project(world.camera);
      const expected = libraryScreenPoint(libraryShelfAnchor(i), w, h);
      expect((1 + p.x) / 2).toBeCloseTo(expected.x, 6);
      expect((1 - p.y) / 2).toBeCloseTo(expected.y, 6);
      expect(expected.x).toBeGreaterThan(0.5);
      expect(expected.y * h - lastY).toBeGreaterThan(56);
      lastY = expected.y * h;
    }
  });

  it.each([true, false])(
    "hands off the raised shelf book once on pickup, then stamps a persistent volume (motion %s)",
    (motion) => {
      const { draw, obj } = show(true, motion);
      const start = createLibrary(items, 7),
        shelf = currentShelf(start);
      const accepted = take(start, 1000);
      draw(accepted);
      expect(obj("library-feature-" + shelf).visible).toBe(true);
      expect(obj("library-trip-0").visible).toBe(false);
      draw(tick(accepted, 1299));
      const before = obj("library-feature-" + shelf).position.clone();
      draw(tick(accepted, 1300));
      expect(obj("library-feature-" + shelf).visible).toBe(false);
      expect(obj("library-trip-0").visible).toBe(true);
      expect(obj("library-trip-0").position.distanceTo(before)).toBeLessThan(0.001);
      const approaching = tick(accepted, 1699);
      draw(approaching);
      draw(approaching, 0.08); // Another renderer frame, but the model still hasn't published the stamp.
      expect(obj("library-imprint").visible).toBe(false);
      expect(obj("library-collected-0").visible).toBe(false);
      draw(tick(accepted, 1700));
      expect(obj("library-imprint").visible).toBe(true);
      expect(obj("library-collected-0").visible).toBe(true);
      draw(tick(accepted, 1991));
      expect(obj("library-imprint").visible).toBe(false);
      expect(obj("library-trip-0").visible).toBe(false);
      expect(obj("library-collected-0").visible).toBe(true);
    },
  );

  it("keeps the first return in view when a second confirmed pickup overlaps it", () => {
    const { draw, obj } = show(false);
    const first = take(createLibrary(items, 10), 2000),
      next = tick(first, 2390),
      second = take(next, 2390);
    expect(libraryOwlPose(libraryVisualTrips(second))).toEqual(libraryOwlPose(libraryVisualTrips(next)));
    const overlap = tick(second, 2695);
    draw(overlap);
    expect(obj("library-trip-0").visible).toBe(true);
    expect(obj("library-trip-1").visible).toBe(true);
    expect(obj("library-trip-0").position.distanceTo(obj("library-trip-1").position)).toBeGreaterThan(1);
    const other = show(true);
    other.draw(overlap);
    expect(other.obj("library-owl").position.toArray()).toEqual(obj("library-owl").position.toArray());
    draw(tick(second, 2990));
    expect(obj("library-trip-0").visible).toBe(false);
    expect(obj("library-trip-1").visible).toBe(true);
    expect(obj("library-collected-0").visible).toBe(true);
  });

  it("shows the automatic ward only for a confirmed trip across the ghost and hints on a wrong shelf", () => {
    const { draw, obj } = show();
    const sample = Array.from({ length: 20 }, (_, seed) => tick(createLibrary(items, seed), 4100)).find(
      (s) => libraryGhost(s.seed, s.elapsedMs).shelf === currentShelf(s),
    )!;
    const wrong = take(sample, 4100, (currentShelf(sample) + 1) % 3);
    draw(wrong);
    expect(obj("library-ward-0").visible).toBe(false);
    expect(obj("library-ghost").visible).toBe(true);
    expect(obj("library-trip-0").visible).toBe(false);
    const correct = take(sample, 4120);
    draw(correct);
    expect(obj("library-ward-0").visible).toBe(true);
    draw(tick(correct, 4600));
    expect(obj("library-ward-0").visible).toBe(false);
    const almostPickup = [{ id: 0, shelf: 1, warded: true, elapsedMs: 299 }];
    expect(libraryFrameTrips(almostPickup, 200)[0].elapsedMs).toBeLessThan(300);
    expect(almostPickup[0].elapsedMs).toBe(299);
  });

  it.each([true, false])("shows which wick was taken, the missed book and permanent loss (motion %s)", (motion) => {
    const { draw, obj } = show(true, motion);
    const start = createLibrary(items, 9);
    draw(start);
    expect([0, 1, 2].map((i) => obj("library-flame-" + i).visible)).toEqual([true, true, true]);
    const correct = currentShelf(start);
    const wrong = take(start, 100, (correct + 1) % 3);
    draw(tick(wrong, 450));
    expect([0, 1, 2].map((i) => obj("library-flame-" + i).visible)).toEqual([true, true, false]);
    expect(obj("library-ghost").visible).toBe(true);
    expect(obj("library-stolen-flame").visible).toBe(true);
    expect(obj("library-correct-book").visible).toBe(true);
    expect(obj("library-correct-book").position.y).toBeCloseTo(libraryBookPoint(correct).y);
    expect(obj("library-ghost").position.distanceTo(obj("library-stolen-flame").position)).toBeLessThan(0.6);
    draw(tick(wrong, 1150));
    expect(obj("library-correct-book").visible).toBe(true);
    expect(obj("library-stolen-flame").visible).toBe(false);
    const next = tick(wrong, 1300);
    draw(next);
    expect(obj("library-correct-book").visible).toBe(false);
    expect(obj("library-flame-2").visible).toBe(false);
    draw(reduceLibrary(next, { type: "pass", promptIndex: next.promptIndex, atMs: 1320 }));
    expect(obj("library-stolen-flame").visible).toBe(false);
    expect(obj("library-ghost").visible).toBe(false);
    expect(obj("library-star-0").visible).toBe(false);
  });

  it.each([true, false])(
    "sends the third book's star through the restored lamp into a permanent trophy (motion %s)",
    (motion) => {
      const { draw, obj } = show(false, motion);
      const start = createLibrary(
        [...items, { term: "leaf", translation: "ใบไม้" }, { term: "lake", translation: "ทะเลสาบ" }],
        8,
      );
      let state = take(start, 100, (currentShelf(start) + 1) % 3);
      for (const atMs of [1300, 1700, 2100]) state = take(tick(state, atMs), atMs);
      expect(state.flames).toBe(3);
      expect(state.stars).toBe(1);
      const charging = tick(state, 2535);
      draw(charging);
      expect(obj("library-flame-2").scale.x).toBeGreaterThan(1);
      expect(obj("library-flying-star").visible).toBe(true);
      expect(obj("library-flying-star").position.x).toBeCloseTo(libraryFlamePoint(2).x);
      expect(obj("library-flying-star").position.y).toBeCloseTo(libraryFlamePoint(2).y + 0.41);
      const overlap = take(charging, 2540, (currentShelf(charging) + 1) % 3);
      const effect = libraryLightEffect(visible(overlap), motion);
      expect(effect.stolen).not.toBeNull();
      expect(effect.star?.targetFlame).toBe(2);
      draw(tick(state, 2945));
      expect(obj("library-flying-star").position.x).toBeCloseTo(libraryStarPoint(0).x);
      expect(obj("library-star-0").scale.x).toBeGreaterThan(1);
      draw(tick(state, 3100));
      expect(obj("library-flying-star").visible).toBe(false);
      expect([0, 1, 2].map((i) => obj("library-star-" + i).visible)).toEqual([true, false, false]);
      expect(obj("library-flame-2").visible).toBe(true);
    },
  );
});
