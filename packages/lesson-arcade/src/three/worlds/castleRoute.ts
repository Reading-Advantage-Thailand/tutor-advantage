import type { Lane } from "../../castle-defense/model";

// Board +X is right and +Z is downhill, towards the near edge and the castle.
export const CASTLE_VIEW = {
  minWidth: 6.2,
  minHeight: 7.9,
  targetY: 0.19,
  targetZ: -0.14,
  pitch: (42 * Math.PI) / 180,
};
export const CASTLE_GATE = { x: 1.22, z: 4.5, yaw: -1.12 };
export const CASTLE_DEPOT = { x: -0.84, z: 2.09 };
const towers = { west: { x: -0.83, z: 0.63 }, east: { x: 0.94, z: 0.69 } };
export const castleTowerPoint = (lane: Lane) => towers[lane];

// Separate roads across the upper bridges skirt the towers on opposite sides.
// The eastern road cuts across the front of the keep before both enter its side door.
const leftRoad = [
  [-1.84, -4.98],
  [-1.83, -4.53],
  [-1.59, -4.03],
  [-0.74, -3.66],
  [-0.44, -3.32],
  [-0.68, -2.97],
  [-1.63, -2.59],
  [-2.16, -2.2],
  [-2.06, -1.83],
  [-1.48, -1.49],
  [-1.13, -1.18],
  [-1.31, -0.73],
  [-2.06, -0.26],
  [-2.16, 0.28],
  [-1.88, 1.19],
  [-1.9, 2.02],
  [-1.76, 2.83],
  [-1.34, 3.48],
  [-0.72, 4.03],
  [-0.15, 4.38],
  [0.48, 4.57],
  [CASTLE_GATE.x, CASTLE_GATE.z],
];
const rightRoad = [
  [0.96, -4.98],
  [0.97, -4.53],
  [1.19, -4.03],
  [1.9, -3.66],
  [2.26, -3.32],
  [2.06, -2.97],
  [1.13, -2.59],
  [0.32, -2.2],
  [0.37, -1.83],
  [1.15, -1.49],
  [1.99, -1.18],
  [2.3, -0.8],
  [2.21, -0.23],
  [2.06, 0.31],
  [1.72, 0.93],
  [0.89, 1.41],
  [0.21, 1.85],
  [-0.09, 2.4],
  [0.02, 2.92],
  [0.22, 3.48],
  [0.51, 4.05],
  [0.72, 4.35],
  [CASTLE_GATE.x, CASTLE_GATE.z],
];

// Both the sprite renderer and 3D march use the same arc-length table, so turns do not change speed.
function sampleRoad(bends: number[][]) {
  function coordinate(t: number, axis: number) {
    const i = Math.min(Math.floor(t), bends.length - 2),
      f = t - i;
    const a = bends[Math.max(0, i - 1)][axis],
      b = bends[i][axis];
    const c = bends[i + 1][axis],
      d = bends[Math.min(bends.length - 1, i + 2)][axis];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * b - a - 3 * c + d)));
  }
  const points: { x: number; z: number; distance: number }[] = [];
  for (let i = 0; i <= (bends.length - 1) * 12; i++) {
    const x = coordinate(i / 12, 0),
      z = coordinate(i / 12, 1),
      previous = points[i - 1];
    points.push({ x, z, distance: previous ? previous.distance + Math.hypot(x - previous.x, z - previous.z) : 0 });
  }
  return points;
}

const roads = { west: sampleRoad(leftRoad), east: sampleRoad(rightRoad) };
export function castleRoadPoint(lane: Lane, progress: number) {
  const samples = roads[lane];
  const end = samples.length - 1,
    distance = Math.max(0, Math.min(progress, 1)) * samples[end].distance;
  let low = 0,
    high = end;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (samples[mid].distance < distance) low = mid;
    else high = mid;
  }
  const a = samples[low],
    b = samples[high],
    f = (distance - a.distance) / (b.distance - a.distance);
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
}
