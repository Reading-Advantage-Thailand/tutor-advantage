import { LIBRARY_PICKUP_MS, LIBRARY_TRIP_MS } from "../../enchanted-library/model";
import { libraryBookPoint, libraryFlamePoint, type LibraryPoint, type LibraryVisualTrip } from "./libraryLayout";
import { LIBRARY_PAPER_HINGES, type PaperFacet, type PaperKind, type PaperVertex } from "./libraryPaperArt";

const KINDS: readonly PaperKind[] = ["bird", "rabbit", "whale"];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => n * n * (3 - 2 * n);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type LibraryPaperPose = {
  kind: PaperKind;
  point: LibraryPoint;
  scale: number;
  tilt: number;
  yaw: number;
  fold: number;
  flap: number;
  visible: boolean;
  page: number;
};

function flightPoint(trip: LibraryVisualTrip, age: number, motion: boolean): LibraryPoint {
  const book = libraryBookPoint(trip.shelf);
  const t = clamp((age - LIBRARY_PICKUP_MS) / 663),
    f = ease(t);
  if (!motion) return { x: -0.68, y: book.y + 0.34, z: 1.63 };
  const arc = Math.sin(t * Math.PI);
  const hop = trip.shelf === 1 ? 0.21 * Math.abs(Math.sin(t * Math.PI * 2)) : 0;
  return {
    x: mix(book.x - 0.08, -2.02 + trip.shelf * 0.28, f),
    y: mix(book.y + 0.13, 3.82 + (0.5 - trip.shelf) * 0.17, f) + (0.58 + trip.shelf * 0.11) * arc + hop,
    z: mix(1.12, 0.63, f) + arc * 0.93,
  };
}

/** Each accepted shelf has a repeatable silhouette, independent of the score or rendering mode. */
export function libraryPaperPose(trip: LibraryVisualTrip, motion = true): LibraryPaperPose {
  const age = trip.elapsedMs,
    t = clamp((age - LIBRARY_PICKUP_MS) / 663);
  const emerge = ease(clamp(t / 0.22)),
    land = ease(clamp((t - 0.73) / 0.27));
  const kind = KINDS[trip.shelf];
  const wave = Math.sin(t * Math.PI * (kind === "bird" ? 4.5 : kind === "rabbit" ? 2 : 2.7));
  const page =
    age >= 0 && age < 365
      ? motion
        ? (0.22 + 0.78 * ease(clamp(age / 140))) * (1 - ease(clamp((age - 265) / 100)))
        : 0.76
      : 0;
  return {
    kind,
    point: flightPoint(trip, age, motion),
    visible: age >= LIBRARY_PICKUP_MS && age < 963,
    page,
    scale: motion ? (0.4 + 0.77 * emerge) * (1 - 0.94 * land) : 0.94,
    fold: motion ? 0.31 + 0.69 * emerge * (1 - 0.86 * land) : 1,
    flap: motion ? wave : 0.3,
    tilt: motion ? (kind === "whale" ? -0.39 : kind === "rabbit" ? -0.18 : -0.13) * Math.sin(t * 2 * Math.PI) : -0.04,
    yaw: motion ? 0.29 * Math.sin(t * Math.PI * 2 + 0.36) : 0.09,
  };
}

export function libraryPaperJoint(part: PaperFacet["part"], pose: LibraryPaperPose) {
  if (part === "body") return { pitch: 0, tilt: 0 };
  const front = part === "front",
    phase = front ? pose.flap : -pose.flap;
  if (pose.kind === "bird") return { pitch: (front ? -0.35 : 0.3) + phase * 0.73, tilt: phase * (front ? 0.16 : 0.1) };
  if (pose.kind === "rabbit") return { pitch: phase * 0.13, tilt: (front ? -0.08 : 0.08) + phase * 0.19 };
  return { pitch: phase * 0.28, tilt: (front ? 0.05 : -0.045) + phase * (front ? 0.3 : 0.16) };
}

/** Same joint about its crease and same projection-space orientation in both renderers. */
export function libraryPaperVertex(v: PaperVertex, part: PaperFacet["part"], pose: LibraryPaperPose): LibraryPoint {
  let [x, y, z] = v;
  if (part !== "body") {
    const [hx, hy, hz] = LIBRARY_PAPER_HINGES[pose.kind][part];
    const joint = libraryPaperJoint(part, pose),
      dx = x - hx,
      dy = y - hy,
      dz = z - hz;
    const ry = dy * Math.cos(joint.pitch) - dz * Math.sin(joint.pitch);
    z = hz + dy * Math.sin(joint.pitch) + dz * Math.cos(joint.pitch);
    y = hy + dx * Math.sin(joint.tilt) + ry * Math.cos(joint.tilt);
    x = hx + dx * Math.cos(joint.tilt) - ry * Math.sin(joint.tilt);
  }
  const sx = x * pose.scale,
    sy = y * pose.scale * pose.fold,
    sz = z * pose.scale;
  const rx = sx * Math.cos(pose.yaw) + sz * Math.sin(pose.yaw);
  return {
    x: pose.point.x + rx * Math.cos(pose.tilt) - sy * Math.sin(pose.tilt),
    y: pose.point.y + rx * Math.sin(pose.tilt) + sy * Math.cos(pose.tilt),
    z: pose.point.z - sx * Math.sin(pose.yaw) + sz * Math.cos(pose.yaw),
  };
}

export type LibraryMagicSpeck = { point: LibraryPoint; scale: number; tilt: number };
export function libraryWindowGlimmers(timeSeconds: number, motion = true): LibraryMagicSpeck[] {
  return [
    [-2.44, 3.75],
    [-1.56, 4.47],
    [-0.91, 3.37],
  ].map(([x, y], i) => {
    const phase = motion ? timeSeconds * 0.78 + i * 2 : i * 2;
    return {
      point: { x: x + 0.035 * Math.sin(phase), y: y + 0.074 * Math.cos(phase), z: -0.67 },
      scale: 0.47 + 0.25 * Math.sin(phase),
      tilt: 0.2 * Math.sin(phase),
    };
  });
}
export function libraryPaperMotes(trip: LibraryVisualTrip, motion = true): LibraryMagicSpeck[] {
  const motes: LibraryMagicSpeck[] = [];
  if (!motion || trip.elapsedMs <= LIBRARY_PICKUP_MS || trip.elapsedMs >= 970) return motes;
  for (let i = 0; i < 5; i++) {
    const delay = 63 + i * 39,
      age = trip.elapsedMs - delay;
    if (age < LIBRARY_PICKUP_MS) continue;
    const p = flightPoint(trip, age, true),
      s = i % 2 === 0 ? 1 : -1;
    const scale = (1.16 - i * 0.14) * clamp((age - LIBRARY_PICKUP_MS) / 80) * clamp((970 - trip.elapsedMs) / 185);
    if (scale > 0.02)
      motes.push({
        point: { x: p.x + 0.11 + i * 0.025, y: p.y + s * (0.09 + i * 0.018), z: p.z - 0.055 },
        scale,
        tilt: s * 0.32 + age * 0.004,
      });
  }
  return motes;
}

/** Droplets lift off the extinguished wick, after the thief has grabbed it. */
export function libraryInkPuffs(mistakeAge: number, remainingFlames: number, motion = true): LibraryMagicSpeck[] {
  if (mistakeAge < 130 || mistakeAge >= 900) return [];
  const p = libraryFlamePoint(Math.min(2, Math.max(0, remainingFlames))),
    out: LibraryMagicSpeck[] = [];
  for (let i = 0; i < (motion ? 5 : 2); i++) {
    const t = motion ? (mistakeAge - 130 - i * 54) / 520 : 0.48 + i * 0.14;
    if (t < 0 || t >= 1) continue;
    const side = i % 2 === 0 ? -1 : 1;
    out.push({
      point: {
        x: p.x + side * (0.035 + 0.22 * t) * (1 - i * 0.07),
        y: p.y + 0.11 + (i % 3 === 1 ? 0.73 : 0.5) * t,
        z: 1.25,
      },
      scale: (0.68 + 0.18 * (i % 3)) * Math.sin(Math.PI * t),
      tilt: side * (0.21 + t * 0.51),
    });
  }
  return out;
}

type Constellation = {
  kind: PaperKind;
  color: number;
  points: readonly LibraryPoint[];
  edges: readonly (readonly [number, number])[];
};
function constellation(
  kind: PaperKind,
  color: number,
  x: number,
  y: number,
  scale: number,
  points: readonly (readonly [number, number])[],
  edges: Constellation["edges"],
): Constellation {
  return { kind, color, points: points.map(([dx, dy]) => ({ x: x + dx * scale, y: y + dy * scale, z: -0.7 })), edges };
}
export const LIBRARY_CONSTELLATIONS: readonly Constellation[] = [
  constellation(
    "bird",
    0xffdd7f,
    -2.05,
    4.04,
    0.83,
    [
      [-0.44, 0.04],
      [-0.21, 0.14],
      [-0.08, 0.08],
      [0.17, 0.41],
      [0.2, 0.1],
      [0.42, 0.16],
      [0.24, -0.03],
      [0.01, -0.14],
      [-0.23, -0.05],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 0],
      [2, 7],
    ],
  ),
  constellation(
    "rabbit",
    0x99f5cb,
    -1.18,
    3.98,
    0.69,
    [
      [-0.45, -0.02],
      [-0.27, 0.15],
      [-0.26, 0.53],
      [-0.08, 0.25],
      [0.06, 0.54],
      [0.02, 0.09],
      [0.3, 0.04],
      [0.42, -0.14],
      [0.24, -0.23],
      [-0.16, -0.19],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 0],
    ],
  ),
  constellation(
    "whale",
    0xb6eaff,
    -1.86,
    3.36,
    1.02,
    [
      [-0.44, 0.06],
      [-0.23, 0.21],
      [0.07, 0.15],
      [0.24, 0.04],
      [0.35, 0.23],
      [0.49, 0.24],
      [0.42, 0.03],
      [0.25, -0.05],
      [0.01, -0.18],
      [-0.27, -0.16],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 0],
      [2, 8],
    ],
  ),
];

/** Small dotted joins make earned figures read as one map through the moonlit window. */
export const LIBRARY_SKY_LINKS = [
  null,
  [LIBRARY_CONSTELLATIONS[0].points[5], LIBRARY_CONSTELLATIONS[1].points[0]],
  [LIBRARY_CONSTELLATIONS[1].points[9], LIBRARY_CONSTELLATIONS[2].points[5]],
] as const;

export function librarySkyTrace(index: number, stars: number, trips: readonly LibraryVisualTrip[], motion = true) {
  if (index >= stars) return { progress: 0, bloom: 0 };
  const earning = index === stars - 1 ? trips.find((t) => t.star) : undefined;
  if (!earning || !motion) return { progress: 1, bloom: 0 };
  const age = earning.elapsedMs;
  return { progress: ease(clamp((age - 490) / 360)), bloom: clamp(1 - Math.abs(age - 845) / (LIBRARY_TRIP_MS - 845)) };
}
