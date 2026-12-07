import { Box3, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { bindZombieFigure, createWizardFigure, createZombieFigure, WIZARD_STRIDE_HZ } from "./wizardCharacters";

const position = (joint: Object3D) => joint.getWorldPosition(new Vector3());

describe.each([true, false])("Wizard runner figures, low detail %s", (low) => {
  it("plants each sole on the road through contact, then lifts and folds the returning knee", () => {
    const hero = createWizardFigure(low);
    const sample = (phase: number) => {
      hero.pose({ action: "run", time: phase / WIZARD_STRIDE_HZ, progress: 0, motion: true });
      return hero.soles.map(position);
    };
    const contact = sample(0.06),
      toeOff = sample(0.39),
      swing = sample(0.7);
    expect(contact[0].y).toBeCloseTo(0, 4);
    expect(toeOff[0].y).toBeCloseTo(0, 4);
    expect(contact[0].z - toeOff[0].z).toBeGreaterThan(0.29);
    expect(swing[0].y).toBeGreaterThan(0.095);
    expect(swing[1].y).toBeCloseTo(0, 4);
  });

  it("keeps the raised crystal above the hat, with a held smile and a balanced planted stance", () => {
    const hero = createWizardFigure(low);
    for (const motion of [true, false]) {
      hero.pose({ action: "celebrate", progress: 1, time: 2, motion });
      const hat = hero.group.getObjectByName("wizard-felt-hat")!;
      const hatTop = new Box3().setFromObject(hat, true).max.y;
      const crystal = position(hero.wandTip);
      expect(crystal.y).toBeGreaterThan(hatTop + 0.02);
      expect(crystal.x).toBeLessThan(-0.24);
      expect(hero.group.getObjectByName("wizard-joyful-expression")!.visible).toBe(true);
      expect(hero.soles.every((foot) => Math.abs(position(foot).y) < 0.001)).toBe(true);
    }
    hero.pose({ action: "caught", progress: 1, time: 2, motion: true });
    expect(hero.group.getObjectByName("wizard-joyful-expression")!.visible).toBe(false);
  });

  it("carries the staff clear of the near eye throughout the sidelong run cycle", () => {
    const hero = createWizardFigure(low);
    hero.group.rotation.y = 1.17;
    const head = hero.group.getObjectByName("wizard-face")!;
    for (let frame = 0; frame < 16; frame++) {
      hero.pose({ action: "run", time: frame / (16 * WIZARD_STRIDE_HZ), progress: 0, motion: true });
      const eye = head.localToWorld(new Vector3(-0.08, 0.02, 0.18));
      expect(position(hero.wandTip).x - eye.x).toBeGreaterThan(0.15);
    }
  });

  it("animates cloned pursuers independently, with one dragging boot and one lifted boot", () => {
    const gardener = createZombieFigure(low, 0);
    const clone = bindZombieFigure(gardener.group.clone(), 0);
    const feet = (g: Object3D) => g.getObjectsByProperty("name", "zombie-boot").map(position);
    const prepared = feet(gardener.group);
    clone.pose({ action: "advance", progress: 0.25, time: 1, motion: true });
    const [a, b] = feet(clone.group);
    expect(b.y - a.y).toBeGreaterThan(0.065);
    expect(feet(gardener.group)).toEqual(prepared);
  });
});
