import { describe, expect, it } from "vitest";
import { DRAGON_OUTRO_MS, GATE_FLIGHT_MS } from "./model";
import { flightBeats, sampleDragonMotion, type DragonPresentation } from "./motion";

const flight: DragonPresentation = {
  phase: "flight", chosenSide: 1, outcome: "correct", flightProgress: 0, segment: 0,
  flock: 2, joined: true, tutorialGate: -1, bossOpened: false, outroElapsedMs: 0,
  previewSide: null, previewStrength: 0,
};

function at(age: number, changes: Partial<DragonPresentation> = {}, motion = true) {
  return sampleDragonMotion({ ...flight, flightProgress: age / GATE_FLIGHT_MS, ...changes }, motion);
}

describe("Dragon Flight animation beats", () => {
  it("lights the ring on contact and finishes joining before the next gate", () => {
    expect(at(429)).toMatchObject({ crossing: false, pulse: 0, join: 0 });
    expect(at(430)).toMatchObject({ crossing: true, approach: 1, join: 0 });
    expect(at(510).pulse).toBeCloseTo(1);
    expect(at(620)).toMatchObject({ join: 1, pulse: 0 });
    expect(at(735).cover).toBeCloseTo(1);
    expect(at(850)).toMatchObject({ returning: 1, cover: 0 });
    expect(at(620, { joined: false }).join).toBe(0);
  });

  it("distinguishes a missed answer from a timeout and carries only the accepted swipe", () => {
    expect(at(472, { chosenSide: 0, outcome: "incorrect", launchStrength: 0.7 }))
      .toMatchObject({ side: -1, launch: -0.7, crossing: false, gust: 1, gatesClosed: false, join: 0 });
    expect(at(472, { chosenSide: null, outcome: "late", launchStrength: 0.7 }))
      .toMatchObject({ side: 0, launch: 0, crossing: false, gust: 0, gatesClosed: true, join: 0 });
  });

  it("selects the show flight or detour only after the barrier resolves", () => {
    const boss = { ...flight, phase: "boss" as const, bossOpened: true };
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: 1_299 })).toMatchObject({ show: 0, salute: 0, resolved: false });
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: flightBeats.passage })).toMatchObject({ aperture: 1, wake: 1, resolved: true });
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: flightBeats.show })).toMatchObject({ show: 1, salute: 0, wake: 0, dawn: 1 });
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: DRAGON_OUTRO_MS })).toMatchObject({ show: 1, salute: 1, detour: 0 });
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: DRAGON_OUTRO_MS, bossOpened: false })).toMatchObject({ show: 0, salute: 0, detour: 1, aperture: 0, dawn: 0.55 });
  });

  it("keeps still poses and the same outcome beats when motion is reduced", () => {
    expect(at(510, {}, false)).toMatchObject({ approach: 1, crossing: true, pulse: 0, gust: 0, cover: 0, join: 0 });
    expect(at(620, {}, false)).toMatchObject({ approach: 1, join: 1, returning: 0 });
    const boss = { ...flight, phase: "boss" as const, bossOpened: true };
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: 1_299 }, false)).toMatchObject({ gather: 0, push: 0, show: 0, resolved: false });
    expect(sampleDragonMotion({ ...boss, outroElapsedMs: 1_300 }, false)).toMatchObject({ gather: 0, push: 0, show: 1, aperture: 1, dawn: 1, wake: 0, resolved: true });
  });
});
