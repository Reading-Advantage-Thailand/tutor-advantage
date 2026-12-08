import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createWizardRound, stepWizard, type WizardSide, type WizardState } from "../../wizard-vs-zombie/model";
import build from "./wizard";

const words = [
  { term: "moon", translation: "ดวงจันทร์" },
  { term: "tower", translation: "หอคอย" },
  { term: "star", translation: "ดาว" },
];
const frame = { time: 0, delta: 0 };
const tick = (state: WizardState, at: number) => stepWizard(state, { type: "tick" }, at);
function choose(state: WizardState, correct: boolean) {
  const open = tick(state, state.transitionAtMs);
  const side = open.question!.choices.findIndex((choice) => choice.correct === correct) as WizardSide;
  return stepWizard(open, { type: "answer", side, encounterId: open.encounterId }, open.elapsedMs + 170);
}
function show(low = false, motion = true) {
  const world = build({ low, motion });
  const find = (id: string) => world.scene.getObjectByName(id)!;
  return { world, find, draw: (s: WizardState) => world.update(s, frame) };
}

describe("side-scrolling Wizard world", () => {
  it.each([
    [320, 225],
    [390, 554],
    [1200, 380],
  ])("frames the pursuer, wizard and bridge from the side at %ix%i", (w, h) => {
    const { world, find, draw } = show(true);
    const state = tick(createWizardRound(words, 71), 900);
    world.resize!(w, h);
    draw(state);
    for (const name of ["wizard-zombie-0", "wizard-hero", "wizard-bridge-stone-1"]) {
      const p = find(name).getWorldPosition(new Vector3()).project(world.camera);
      expect(Math.abs(p.x)).toBeLessThan(0.99);
      expect(Math.abs(p.y)).toBeLessThan(0.99);
    }
    expect(find("wizard-zombie-0").position.x).toBeLessThan(find("wizard-hero").position.x);
    expect(find("wizard-obstacle").position.x).toBeGreaterThan(find("wizard-hero").position.x);
  });
  it("raises the three real bridge stones in footfall order, only on a correct answer", () => {
    const { world, find, draw } = show();
    world.resize!(320, 300);
    const initial = createWizardRound(words, 8);
    const right = choose(initial, true),
      wrong = choose(initial, false);
    draw(tick(right, right.elapsedMs + 170));
    expect(find("wizard-bridge-stone-0").position.y).toBeGreaterThan(find("wizard-bridge-stone-2").position.y);
    draw(tick(right, right.elapsedMs + 540));
    expect(find("wizard-bridge-stone-2").position.y).toBeCloseTo(0, 3);
    expect(find("wizard-earned-rune").visible).toBe(true);
    draw(tick(wrong, wrong.elapsedMs + 540));
    expect(find("wizard-bridge-stone-2").position.y).toBeLessThan(-0.6);
    expect(find("wizard-earned-rune").visible).toBe(false);
  });
  it("matches approach, reading and reaction to model time, including reloading the scene mid-answer", () => {
    const state = tick(createWizardRound(words, 2), 1250);
    const { world, find, draw } = show(true);
    world.resize!(320, 300);
    draw(state);
    const x = find("wizard-obstacle").position.x;
    const side = state.question!.choices.findIndex((o) => o.correct) as WizardSide;
    const answered = stepWizard(state, { type: "answer", side, encounterId: state.encounterId }, state.elapsedMs);
    draw(answered);
    expect(find("wizard-obstacle").position.x).toBeCloseTo(x, 6);
    const later = tick(answered, answered.elapsedMs + 300);
    draw(later);
    const reload = show(true);
    reload.world.resize!(320, 300);
    reload.draw(later);
    expect(reload.find("wizard-obstacle").position.x).toBe(find("wizard-obstacle").position.x);
  });
  it.each([true, false])(
    "closes the visual gap and levitates the cart using the same model, motion %s",
    (motion) => {
      const { world, find, draw } = show(true, motion);
      world.resize!(320, 300);
      let state = createWizardRound(words, 8);
      draw(tick(state, 900));
      const before = find("wizard-zombie-0").position.x;
      state = choose(state, false);
      draw(tick(state, state.elapsedMs + 695));
      expect(find("wizard-zombie-0").position.x).toBeGreaterThan(before);
      state = tick(state, state.transitionAtMs);
      const cart = choose(state, true);
      draw(tick(cart, cart.elapsedMs + 350));
      expect(find("wizard-cart").visible).toBe(true);
      expect(find("wizard-cart").position.y).toBeGreaterThan(1);
    },
  );
  it("finishes with a turn, a full spell, a travelling impact and the cap on the road", () => {
    const { world, find, draw } = show();
    world.resize!(390, 420);
    let state = createWizardRound(words, 17);
    for (let i = 0; i < 3; i++) {
      state = choose(state, true);
      state = tick(state, state.transitionAtMs);
    }
    expect(state.phase).toBe("finale");
    const began = state.startedAtMs;
    draw(tick(state, began + 1100));
    expect(find("wizard-hero").rotation.y).toBeLessThan(0);
    expect(find("wizard-spell-book").visible).toBe(true);
    draw(tick(state, began + 1460));
    expect(find("wizard-final-wave").visible).toBe(true);
    const x = find("wizard-final-wave").position.x;
    draw(tick(state, began + 1700));
    expect(find("wizard-final-wave").position.x).toBeLessThan(x);
    draw(tick(state, began + 2350));
    expect(find("wizard-zombie-0").visible).toBe(false);
    expect(find("wizard-last-hat").visible).toBe(true);
    expect(find("wizard-last-hat").position.y).toBeLessThan(0.05);
  });

  it.each([true, false])("casts from the animated crystal into the selected hazard (motion %s)", (motion) => {
    const { world, find, draw } = show(true, motion);
    world.resize!(320, 300);
    const initial = createWizardRound(words, 42);
    const right = choose(initial, true);
    draw(tick(right, right.elapsedMs + 126));
    expect(find("wizard-cast-trail").visible).toBe(true);
    expect(find("wizard-spell-impact").visible).toBe(true);
    const tip = find("wizard-wand-tip").getWorldPosition(new Vector3());
    const trail = find("wizard-cast-trail") as import("three").Mesh;
    const vertices = trail.geometry.getAttribute("position");
    const source = new Vector3().fromBufferAttribute(vertices, 0).lerp(new Vector3().fromBufferAttribute(vertices, 1), .5);
    expect(tip.distanceTo(source)).toBeLessThan(.02);
    draw(tick(right, right.elapsedMs + 680));
    expect(trail.visible).toBe(false);
    const wrong = choose(initial, false);
    draw(tick(wrong, wrong.elapsedMs + 126));
    expect(trail.visible).toBe(false);
    expect(find("wizard-spell-impact").visible).toBe(false);
  });

  it.each([[320, 236, true], [390, 592, false], [1280, 360, false]] as const)(
    "holds a front-facing winner with the glowing staff and boots in the result stage %ix%i",
    (width, height, low) => {
      const { world, find, draw } = show(low, false);
      world.resize!(width, height);
      let state = createWizardRound(words, 71);
      while (state.phase !== "finale") {
        state = choose(state, true);
        state = tick(state, state.transitionAtMs);
      }
      draw(tick(state, state.transitionAtMs));
      const hero = find("wizard-hero");
      const head = find("wizard-face").getWorldPosition(new Vector3());
      const tip = find("wizard-wand-tip").getWorldPosition(new Vector3());
      expect(tip.y).toBeGreaterThan(head.y + .2);
      expect(Math.abs(hero.rotation.y)).toBeLessThan(.35);
      const foot = hero.getWorldPosition(new Vector3()).project(world.camera);
      tip.project(world.camera);
      expect(tip.y - foot.y).toBeGreaterThan(.92);
      expect(Math.abs(tip.y)).toBeLessThan(.96);
      expect(Math.abs(tip.x)).toBeLessThan(.96);
      expect(find("wizard-staff-glint").visible).toBe(true);
      expect(find("wizard-spell-book").visible).toBe(false);
    },
  );

  it("keeps a finished loss in the stage with the staff down and the pursuer beside the wizard", () => {
    const { world, find, draw } = show(true);
    world.resize!(320, 255);
    let state = createWizardRound(words, 71);
    while (state.phase !== "finished") {
      state = choose(state, false);
      state = tick(state, state.transitionAtMs);
    }
    draw(tick(state, state.outroEndsAtMs!));
    const hero = find("wizard-hero").getWorldPosition(new Vector3()).project(world.camera);
    const zombie = find("wizard-zombie-0").getWorldPosition(new Vector3()).project(world.camera);
    expect(zombie.x).toBeGreaterThan(-1);
    expect(zombie.x).toBeLessThan(hero.x);
    expect(find("wizard-victory-stars").visible).toBe(false);
  });
});
