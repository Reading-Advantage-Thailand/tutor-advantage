import { describe, expect, it } from "vitest";
import { dragonSwipeSide } from "./swipe";

describe("Dragon Flight swipe selection", () => {
  it("chooses the correct side at both horizontal boundaries", () => {
    expect(dragonSwipeSide(-44, 4)).toBe(0);
    expect(dragonSwipeSide(44, -4)).toBe(1);
  });

  it("rejects drags under 44 px and rejects mostly vertical or diagonal drags", () => {
    expect(dragonSwipeSide(43.99, 0)).toBeNull();
    expect(dragonSwipeSide(-65, 90)).toBeNull();
    expect(dragonSwipeSide(50, 40)).toBeNull();
    expect(dragonSwipeSide(50.1, 40)).toBe(1);
  });

  it("can preview a bank without qualifying it as an answer", () => {
    expect(dragonSwipeSide(-17, 4, 12)).toBe(0);
    expect(dragonSwipeSide(-17, 4)).toBeNull();
  });
});
