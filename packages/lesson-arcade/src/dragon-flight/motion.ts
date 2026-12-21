import { DRAGON_OUTRO_MS, GATE_FLIGHT_MS, type FlightOutcome, type GateSide } from "./model";

type FlightEntry = {
  flightProgress: number;
  chosenSide: GateSide | null;
  outcome: FlightOutcome | null;
  launchStrength?: number;
};

export type DragonPresentation = FlightEntry & {
  phase: "gate" | "flight" | "boss";
  segment: number;
  flock: number;
  joined: boolean;
  tutorialGate: number;
  bossOpened: boolean;
  outroElapsedMs: number;
  previewSide: GateSide | null;
  previewStrength: number;
  entryFlight?: FlightEntry;
};

export const flightBeats = {
  windUp: 100,
  contact: 430,
  settle: 620,
  cover: 735,
  gather: 600,
  resolve: 1_300,
  passage: 1_850,
  wheel: 2_180,
  show: 2_730,
  hold: 3_025,
} as const;

function unit(value: number) {
  return Math.max(0, Math.min(1, value));
}

function ease(age: number, start: number, end: number) {
  const progress = unit((age - start) / (end - start));
  return progress * progress * (3 - 2 * progress);
}

function bell(age: number, start: number, peak: number, end: number) {
  return ease(age, start, peak) * (1 - ease(age, peak, end));
}

/** Samples the presentation at the round's current time. Rendering cannot advance game state. */
export function sampleDragonMotion(state: DragonPresentation, motion = true) {
  const flying = state.phase === "flight";
  const correct = flying && state.outcome === "correct";
  const finale = state.phase === "boss";
  const side = flying && state.chosenSide !== null ? state.chosenSide === 0 ? -1 : 1 : 0;
  const flightMs = flying ? unit(state.flightProgress) * GATE_FLIGHT_MS : 0;
  const outroMs = finale ? unit(state.outroElapsedMs / DRAGON_OUTRO_MS) * DRAGON_OUTRO_MS : 0;
  const resolved = outroMs >= flightBeats.resolve;
  const crossing = correct && flightMs >= flightBeats.contact;
  const joined = correct && state.joined && flightMs >= flightBeats.settle;
  const finaleExit = motion ? ease(outroMs, flightBeats.resolve, DRAGON_OUTRO_MS) : Number(resolved);
  return {
    side,
    aim: motion && state.phase === "gate" && state.previewSide !== null
      ? (state.previewSide * 2 - 1) * unit(state.previewStrength) : 0,
    launch: motion ? side * unit(state.launchStrength ?? 0) : 0,
    flightMs,
    outroMs,
    approach: motion ? ease(flightMs, flightBeats.windUp, flightBeats.contact) : Number(flying),
    aftermath: motion ? ease(flightMs, flightBeats.contact, flightBeats.settle) : 0,
    returning: motion ? ease(flightMs, flightBeats.settle, GATE_FLIGHT_MS) : 0,
    cover: motion ? bell(flightMs, flightBeats.settle, flightBeats.cover, GATE_FLIGHT_MS) : 0,
    crossing,
    pulse: motion && correct ? bell(flightMs, flightBeats.contact, 510, flightBeats.settle) : 0,
    gust: motion && flying && state.outcome === "incorrect" ? bell(flightMs, 380, 472, flightBeats.settle) : 0,
    gatesClosed: flying && state.outcome === "late",
    join: correct && state.joined ? motion ? ease(flightMs, flightBeats.contact, flightBeats.settle) : Number(joined) : 0,
    gather: motion ? ease(outroMs, 0, flightBeats.gather) : 0,
    push: motion ? ease(outroMs, flightBeats.gather, flightBeats.resolve) : 0,
    aperture: state.bossOpened ? motion ? ease(outroMs, flightBeats.resolve, flightBeats.passage) : Number(resolved) : 0,
    dawn: (state.bossOpened ? 1 : 0.55) * (motion ? ease(outroMs, flightBeats.resolve, flightBeats.show) : Number(resolved)),
    wake: motion ? finale ? bell(outroMs, flightBeats.resolve, flightBeats.passage, flightBeats.show)
      : correct ? bell(flightMs, 190, flightBeats.contact, flightBeats.settle) : 0 : 0,
    clear: state.bossOpened ? finaleExit : 0,
    show: state.bossOpened ? motion ? ease(outroMs, flightBeats.resolve, flightBeats.show) : Number(resolved) : 0,
    salute: state.bossOpened ? motion ? ease(outroMs, flightBeats.show, DRAGON_OUTRO_MS) : Number(resolved) : 0,
    detour: state.bossOpened ? 0 : finaleExit,
    resolved,
  };
}
