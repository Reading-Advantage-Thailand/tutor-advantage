import { CubicBezierCurve3, MathUtils, Vector3 } from "three";
import { flightBeats, sampleDragonMotion, type DragonPresentation } from "../../dragon-flight/motion";
import { GATE_FLIGHT_MS, type GateSide } from "../../dragon-flight/model";
import type { HeroPose } from "./dragonHero";

type Motion = ReturnType<typeof sampleDragonMotion>;
type Project = (target: Vector3, x: number, y: number, z: number) => Vector3;
type PoseBlend = { primary: HeroPose; secondary?: HeroPose; weight?: number };

export const flightRatio = (age: number, start: number, end: number) => MathUtils.clamp((age - start) / (end - start), 0, 1);
const ease = (age: number, start: number, end: number) => MathUtils.smoothstep(age, start, end);

export function answerBank({ flightMs, side, approach, launch, gust }: Motion) {
  const turn = Math.sin(Math.PI * flightRatio(flightMs, 30, 535));
  return -side * turn * 0.32 - launch * (1 - approach) * 0.30 + side * gust * 0.46;
}

// The latter section of the portal route stays forward-facing through the
// transition. The hero changes shot only when the foreground cloud covers it.
export function dragonFlightPaths(
  project: Project,
  home: Vector3,
  gates: readonly [Vector3, Vector3],
  bypass: Vector3,
  storm: Vector3,
  viewWidth: number,
  portrait: boolean,
) {
  const point = (x: number, y: number, z: number) => project(new Vector3(), x, y, z);
  const offset = (base: Vector3, x: number, y: number, z: number) => base.clone().add(new Vector3(x, y, z));
  const forward = new Vector3(0, 0, -1);
  const path = (start: Vector3, first: Vector3, last: Vector3, end: Vector3) => new CubicBezierCurve3(start, first, last, end);
  const departure = offset(home, 0, 0.36, -2.4);
  const lanes = gates.map((gate, index) => {
    const direction = index * 2 - 1;
    const arrival = offset(gate, 0, 0, 2.4);
    const beyond = point(0.5 + direction * 0.24, portrait ? 0.48 : 0.43, gate.z - 1.7);
    const door = path(home, departure, arrival, gate);
    const emerge = path(gate, offset(gate, 0, 0, -0.64), offset(beyond, 0, -0.1, 0.36), beyond);

    const edge = point(0.5 + direction * 0.18, portrait ? 0.58 : 0.55, gate.z + 2.6);
    const escape = point(0.5 + direction * 0.04, portrait ? 0.54 : 0.50, gate.z + 0.75);
    const approachMiss = path(home, departure, offset(edge, direction * viewWidth * 0.07, -0.19, 1.05), edge);
    const escapeMiss = path(edge, offset(edge, -direction * viewWidth * 0.06, 0.15, -0.82), offset(escape, direction * viewWidth * 0.06, 0, 0.34), escape);
    return { door, emerge, approachMiss, escapeMiss };
  });
  const center = path(home, departure, offset(bypass, 0, -0.40, 1.8), bypass);
  const centerExit = offset(bypass, 0, 0.28, -1.28);
  const lateExit = path(bypass, offset(bypass, 0, 0.12, -0.42), offset(centerExit, 0, -0.04, 0.4), centerExit);

  const gather = point(0.5, portrait ? 0.64 : 0.60, home.z - 1.8);
  const push = point(0.5, portrait ? 0.60 : 0.56, storm.z + 4.7);
  const cloudGap = point(0.52, portrait ? 0.46 : 0.44, storm.z);
  const turn = point(0.71, portrait ? 0.37 : 0.39, storm.z - 1.1);
  const finaleEnd = point(0.49, portrait ? 0.65 : 0.63, home.z + 2.15);
  const detourCrest = point(0.22, portrait ? 0.46 : 0.44, storm.z + 1.8);
  const detourEnd = point(0.39, portrait ? 0.64 : 0.63, home.z + 0.45);
  const form = path(home, offset(home, 0, 0.11, -0.55), offset(gather, 0, -0.04, 0.54), gather);
  const force = path(gather, offset(gather, 0, 0.04, -1.13), offset(push, 0, -0.04, 1.36), push);
  // The first curve visibly crosses the plane of the curtain before the
  // second turns back toward the camera with positive forward travel.
  const slip = path(push, offset(push, 0, 0.13, -1.6), offset(cloudGap, 0, -0.01, 1.18), cloudGap);
  const wheel = path(cloudGap, offset(cloudGap, 0, 0.01, -1.43), offset(turn, -viewWidth * 0.01, 0.001, -1.1), turn);
  // Arc down across the viewer, leaving both the near membrane and the
  // body-to-tail silhouette visible for the held portrait.
  const show = path(turn, offset(turn, viewWidth * 0.11, 0.2, 2.1), offset(finaleEnd, 1.40, 0.98, -1.35), finaleEnd);
  const detour = path(push, offset(push, -viewWidth * 0.13, 0.1, -1.2), offset(detourCrest, viewWidth * 0.07, -0.2, -1.3), detourCrest);
  const homeward = path(detourCrest, offset(detourCrest, -viewWidth * 0.09, 0.28, 1.6), offset(detourEnd, -viewWidth * 0.08, 0.2, -1.8), detourEnd);

  function evaluate(curve: CubicBezierCurve3, progress: number, position: Vector3, tangent: Vector3) {
    curve.getPoint(progress, position);
    curve.getTangent(progress, tangent);
  }

  return {
    answer(side: GateSide | null, outcome: DragonPresentation["outcome"], frame: Motion, motion: boolean, position: Vector3, tangent: Vector3) {
      const lane = side === null ? undefined : lanes[side];
      const approaching = lane ? outcome === "correct" ? lane.door : lane.approachMiss : center;
      const departing = lane ? outcome === "correct" ? lane.emerge : lane.escapeMiss : lateExit;
      const { flightMs, approach, aftermath, launch, returning } = frame;
      if (!motion) {
        evaluate(approaching, outcome === "incorrect" ? 0.92 : 1, position, tangent);
      } else if (flightMs <= flightBeats.contact) {
        const travel = flightRatio(flightMs, flightBeats.windUp, flightBeats.contact);
        evaluate(approaching, MathUtils.lerp(travel, approach, 0.42), position, tangent);
        position.x += launch * viewWidth * 0.11 * (1 - approach);
        position.y += 0.065 * Math.sin(ease(flightMs, 0, flightBeats.windUp) * Math.PI * 0.5) * (1 - approach);
      } else if (flightMs < flightBeats.settle) {
        const travel = flightRatio(flightMs, flightBeats.contact, flightBeats.settle);
        evaluate(departing, MathUtils.lerp(travel, aftermath, 0.34), position, tangent);
      } else if (flightMs < flightBeats.cover) {
        evaluate(departing, 1, position, tangent);
        position.addScaledVector(tangent, returning * 1.21);
      } else {
        position.copy(home);
        position.z += (1 - returning) * 0.53;
        tangent.copy(forward);
      }
    },
    finale(outroMs: number, opened: boolean, frame: Motion, position: Vector3, tangent: Vector3) {
      if (!frame.resolved) {
        evaluate(outroMs < flightBeats.gather ? form : force, outroMs < flightBeats.gather ? frame.gather : frame.push, position, tangent);
      } else if (!opened) {
        if (outroMs < flightBeats.wheel) {
          evaluate(detour, flightRatio(outroMs, flightBeats.resolve, flightBeats.wheel), position, tangent);
        } else {
          evaluate(homeward, ease(outroMs, flightBeats.wheel, flightBeats.hold), position, tangent);
        }
      } else if (outroMs < flightBeats.passage) {
        evaluate(slip, flightRatio(outroMs, flightBeats.resolve, flightBeats.passage), position, tangent);
      } else if (outroMs < flightBeats.wheel) {
        evaluate(wheel, flightRatio(outroMs, flightBeats.passage, flightBeats.wheel), position, tangent);
      } else {
        const travel = flightRatio(outroMs, flightBeats.wheel, flightBeats.hold);
        // Coast into the final portrait, allowing a moment to see the raised wing.
        evaluate(show, 1 - (1 - travel) ** 1.55, position, tangent);
      }
    },
  };
}

export function dragonWingPose(state: DragonPresentation, frame: Motion, time: number, motion: boolean): PoseBlend {
  const cruise: HeroPose = { clip: "Cruise", progress: (time % 1.2) / 1.2 };
  const glide: HeroPose = { clip: "Glide", progress: 0.48 };
  if (!motion) {
    if (frame.resolved && state.bossOpened) return { primary: { clip: "WingShow", progress: 0.90 } };
    if (state.phase === "flight" && state.outcome === "incorrect") return { primary: { clip: "GustRecover", progress: 0.40 } };
    return { primary: { clip: "Glide", progress: 0 } };
  }
  if (state.phase === "gate") return { primary: cruise, secondary: glide, weight: Math.abs(frame.aim) * 0.36 };
  if (state.phase === "boss") {
    if (frame.resolved && state.bossOpened) {
      const through = flightRatio(frame.outroMs, flightBeats.resolve, flightBeats.passage);
      const open = flightRatio(frame.outroMs, flightBeats.passage, flightBeats.show);
      const salute = ease(frame.outroMs, flightBeats.show, flightBeats.hold);
      return { primary: { clip: "WingShow", progress: 0.48 * through + 0.3 * open + 0.13 * salute } };
    }
    if (frame.outroMs >= flightBeats.gather && frame.outroMs < 1_115) {
      const launch = { clip: "Launch", progress: flightRatio(frame.outroMs, flightBeats.gather, 1_030) } as const;
      return { primary: launch, secondary: glide, weight: 1 - ease(frame.outroMs, 600, 672) + ease(frame.outroMs, 1_010, 1_115) };
    }
    const signal = ease(frame.outroMs, 65, 236) * (1 - ease(frame.outroMs, 340, 560));
    return { primary: glide, secondary: { clip: "WingShow", progress: 0.90 }, weight: signal * 0.7 };
  }

  const { flightMs } = frame;
  const launch = { clip: "Launch", progress: flightRatio(flightMs, 0, flightBeats.contact) } as const;
  if (flightMs >= flightBeats.settle) {
    return { primary: glide, secondary: cruise, weight: ease(flightMs, flightBeats.cover, GATE_FLIGHT_MS) };
  }
  if (state.outcome === "late") return { primary: glide };
  if (state.outcome === "incorrect" && flightMs >= 380) {
    const recover = { clip: "GustRecover", progress: flightRatio(flightMs, 380, 620) } as const;
    return { primary: launch, secondary: recover, weight: ease(flightMs, 380, 430) };
  }
  if (flightMs >= flightBeats.contact) {
    return { primary: launch, secondary: glide, weight: ease(flightMs, flightBeats.contact, 515) };
  }
  return { primary: cruise, secondary: launch, weight: ease(flightMs, 0, 102) };
}

// The original procedural model stays useful when the asset is slow or
// unavailable. Match the clip silhouettes with its two rigid wing pivots.
export function fallbackDeflection(pose: HeroPose, right: boolean) {
  const { clip, progress: p } = pose;
  if (clip === "Cruise") return Math.sin(p * Math.PI * 2) * 0.30;
  if (clip === "Launch") return 0.44 * Math.sin(ease(p, 0, 0.3) * Math.PI / 2) * (1 - ease(p, 0.24, 0.44)) - 0.49 * (ease(p, 0.26, 0.58) - ease(p, 0.63, 1));
  if (clip === "GustRecover") {
    return (right ? -0.43 : 0.20) * (1 - ease(p, 0.18, 0.48)) - 0.38 * (ease(p, 0.38, 0.66) - ease(p, 0.67, 1));
  }
  if (clip === "WingShow") {
    return right ? -0.8 * (ease(p, 0.06, 0.23) - ease(p, 0.48, 0.72)) : 0.65 * (ease(p, 0.80, 0.89) - ease(p, 0.94, 1));
  }
  return 0;
}

export function blendedDeflection(pose: PoseBlend, right: boolean) {
  const primary = fallbackDeflection(pose.primary, right);
  const alternate = pose.secondary ? fallbackDeflection(pose.secondary, right) : primary;
  return MathUtils.lerp(primary, alternate, pose.weight ?? 0);
}
