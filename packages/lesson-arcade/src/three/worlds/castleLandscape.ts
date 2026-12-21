import * as THREE from "three";
import type { Lane } from "../../castle-defense/model";
import { paintedGeometry } from "../paintedGeometry";
import { CASTLE_DEPOT, CASTLE_GATE, castleRoadPoint } from "./castleRoute";

export const sideOf = (lane: Lane) => (lane === "west" ? -1 : 1);
const road = (lane: Lane) => ({
  getPointAt(t: number) {
    const { x, z } = castleRoadPoint(lane, t);
    return new THREE.Vector3(x, 0.045, z);
  },
  getTangentAt(t: number) {
    const a = castleRoadPoint(lane, t - 0.002),
      b = castleRoadPoint(lane, t + 0.002);
    return new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
  },
});
export const roads = { west: road("west"), east: road("east") };

export type Paint = ReturnType<typeof paintedGeometry>;
export function drum(
  art: Paint,
  x: number,
  y: number,
  z: number,
  top: number,
  bottom: number,
  height: number,
  pigment: number,
  sides = 8,
  turn = Math.PI / 8,
) {
  art.piece(new THREE.CylinderGeometry(top, bottom, height, sides).rotateY(turn), pigment, x, y, z);
}
export function ellipse(art: Paint, x: number, y: number, z: number, w: number, d: number, pigment: number) {
  art.piece(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2).scale(w, 1, d), pigment, x, y, z);
}
export function facet(art: Paint, x: number, y: number, z: number, w: number, h: number, d: number, pigment: number) {
  art.piece(new THREE.IcosahedronGeometry(1, 0).scale(w, h, d), pigment, x, y, z);
}
export function pennant(art: Paint, x: number, y: number, z: number, length: number, height: number, pigment: number) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(length * 0.85, -0.045);
  shape.lineTo(length, -height * 0.32);
  shape.lineTo(length * 0.65, -height * 0.6);
  shape.lineTo(length * 0.88, -height * 0.97);
  shape.lineTo(0, -height);
  shape.closePath();
  art.piece(new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false }), pigment, x, y, z);
}

const GRASS = 0x98b982,
  BANK = 0x588a79,
  STONE = 0xf1c48c,
  LIGHT = 0xffdda4;
const SLATE = 0x394d71,
  BLUE = 0x4e79a4,
  BRASS = 0xffb944,
  CHERRY = 0xd54e53;
// Chamfered shoreline with two little piers where each troop enters.
const outline = [
  [-2.85, 0.62],
  [-2.74, -2.3],
  [-2.62, -3.45],
  [-2.27, -4.08],
  [-1.67, -4.15],
  [-0.71, -3.92],
  [0.53, -4.09],
  [1.42, -4.17],
  [2.47, -3.92],
  [2.88, -3.22],
  [2.76, -2.53],
  [2.63, -1.18],
  [2.84, 0.3],
  [2.72, 2.13],
  [2.95, 3.61],
  [2.82, 4.64],
  [2.3, 5.13],
  [1.54, 5.26],
  [0.61, 5.12],
  [-0.48, 4.98],
  [-1.56, 4.52],
  [-2.47, 3.43],
  [-2.68, 2.17],
];

function shelf(
  art: Paint,
  top: number,
  bottom: number,
  widthTop: number,
  widthBottom: number,
  lid: number,
  wall: number,
) {
  for (let i = 0; i < outline.length; i++) {
    const [x, z] = outline[i],
      [nx, nz] = outline[(i + 1) % outline.length];
    const a = [x * widthTop, top, z * widthTop],
      b = [nx * widthTop, top, nz * widthTop];
    const c = [nx * widthBottom, bottom, nz * widthBottom],
      d = [x * widthBottom, bottom, z * widthBottom];
    function face(vertices: number[][], pigment: number) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(vertices.flat(), 3));
      g.computeVertexNormals();
      art.piece(g, pigment, 0, 0, 0);
    }
    face([[0, top, 0], b, a], lid);
    face([a, b, c, a, c, d], i % 4 === 0 ? new THREE.Color(wall).multiplyScalar(0.88).getHex() : wall);
  }
}
function strip(curve: ReturnType<typeof road>, halfWidth: number, count: number) {
  const points: number[] = [];
  const sections = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count,
      dir = curve.getTangentAt(t);
    return { p: curve.getPointAt(t), side: new THREE.Vector3(-dir.z, 0, dir.x), left: halfWidth, right: halfWidth };
  });
  // Normal lines at adjacent sections meet on the inside of a bend. Stay inside that
  // intersection at *both* endpoints so even the coarser mobile strip cannot fold.
  function clearInside(section: (typeof sections)[number], reach: number) {
    const width = halfWidth / Math.hypot(1, halfWidth / reach);
    if (reach > 0) section.left = Math.min(section.left, width);
    else section.right = Math.min(section.right, width);
  }
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i],
      dx = b.p.x - a.p.x,
      dz = b.p.z - a.p.z;
    const cross = a.side.x * b.side.z - a.side.z * b.side.x;
    if (Math.abs(cross) < 0.00001) continue;
    clearInside(a, (dx * b.side.z - dz * b.side.x) / cross);
    clearInside(b, (dx * a.side.z - dz * a.side.x) / cross);
  }
  let previous: THREE.Vector3[] | undefined;
  for (const { p, side, left, right } of sections) {
    const section = [p.clone().addScaledVector(side, -right), p.clone().addScaledVector(side, left)];
    if (previous)
      for (const v of [previous[0], previous[1], section[1], previous[0], section[1], section[0]])
        points.push(v.x, 0, v.z);
    previous = section;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

function pine(art: Paint, x: number, z: number, size: number, variant: number) {
  ellipse(art, x + 0.08, 0.018, z + 0.06, size * 0.4, size * 0.32, 0x739778);
  drum(art, x, size * 0.2, z, 0.07 * size, 0.095 * size, 0.4 * size, 0x826f57, 6);
  for (let k = 0; k < 2; k++)
    drum(
      art,
      x + k * 0.035 * size,
      size * (0.49 + k * 0.27),
      z,
      0.025 * size,
      size * (0.41 - k * 0.1),
      size * (0.65 - k * 0.08),
      k ? 0x4c8b79 : variant ? 0x417567 : 0x34736f,
      6,
      0.32 + variant * 0.3 + k * 0.48,
    );
}

function battlement(art: Paint, x: number, z: number, size: number, height: number) {
  drum(art, x, height * 0.5, z, size * 0.96, size * 1.12, height, STONE);
  drum(art, x, 0.13, z, size * 1.13, size * 1.2, 0.22, 0xb38a6a);
  drum(art, x, height - 0.05, z, size * 1.22, size, 0.21, LIGHT);
  drum(art, x, height + 0.12, z, size * 1.29, size * 1.3, 0.15, SLATE);
  drum(art, x, height + 0.53, z, 0.04, size * 1.45, 0.82, BLUE);
  drum(art, x, height + 0.4, z, size * 0.67, size * 0.75, 0.075, 0x7199b0);
  drum(art, x, height + 1.01, z, 0.03, 0.08, 0.19, BRASS);
  art.box(x, height * 0.62, z + size * 0.91, 0.085, 0.25, 0.05, SLATE);
}

function gatehouse(art: Paint) {
  const z = -0.35;
  // A taller, offset inner keep stands behind the gatehouse and its curtain wall.
  art.box(-0.18, 0.55, z - 0.62, 1.27, 1.05, 1.0, 0xc99876);
  art.box(-0.18, 1.08, z - 0.62, 1.36, 0.14, 1.08, LIGHT);
  battlement(art, -0.69, z - 0.88, 0.27, 1.37);
  for (const back of [-0.75, -0.37]) art.box(-0.836, 0.71, z + back, 0.028, 0.23, 0.087, SLATE);
  // The arch is open all the way to the dark interior, with a ring of individual voussoirs.
  const shape = new THREE.Shape();
  shape.moveTo(-0.87, 0);
  shape.lineTo(-0.87, 1.07);
  shape.lineTo(0.87, 1.07);
  shape.lineTo(0.87, 0);
  shape.lineTo(0.33, 0);
  shape.lineTo(0.33, 0.34);
  shape.absarc(0, 0.34, 0.33, 0, Math.PI, false);
  shape.lineTo(-0.33, 0);
  shape.closePath();
  art.piece(
    new THREE.ExtrudeGeometry(shape, { depth: 0.47, bevelEnabled: false, curveSegments: 10 }),
    STONE,
    0,
    0.025,
    z - 0.13,
  );
  art.box(0, 0.37, z + 0.23, 0.72, 0.74, 0.075, 0x483d48);
  art.box(0, 0.056, z + 0.32, 0.64, 0.055, 0.22, 0xaf885f);
  for (const x of [-0.23, -0.075, 0.075, 0.23])
    art.box(x, 0.34, z + 0.285, 0.08, 0.64 - Math.abs(x) * 0.4, 0.05, 0x8a4c43);
  for (const y of [0.19, 0.41]) art.box(0, y, z + 0.302, 0.57, 0.046, 0.044, 0xc47d4f);
  for (let i = 0; i < 7; i++) {
    const angle = ((i + 0.5) * Math.PI) / 7;
    art.box(
      0.38 * Math.cos(angle),
      0.37 + 0.38 * Math.sin(angle),
      z + 0.378,
      0.166,
      0.143,
      0.13,
      i % 2 ? 0xffdea6 : 0xf2c38a,
      angle - Math.PI * 0.5,
    );
  }
  for (const x of [-0.38, 0.38]) art.box(x, 0.2, z + 0.37, 0.145, 0.38, 0.13, LIGHT);
  art.box(0, 1.07, z + 0.02, 1.91, 0.14, 0.72, LIGHT);
  for (const x of [-0.71, -0.35, 0, 0.35, 0.71]) art.box(x, 1.23, z + 0.27, 0.2, 0.25, 0.19, STONE);
  battlement(art, -0.84, z, 0.3, 1.02);
  battlement(art, 0.84, z, 0.3, 1.02);
  // A banded slate roof overhangs the deeper, visibly three-dimensional keep.
  art.box(-0.12, 1.11, z - 0.39, 0.94, 1.4, 0.9, 0xe3ac76);
  art.box(-0.12, 1.75, z - 0.39, 1.03, 0.12, 0.99, LIGHT);
  const roof = new THREE.ConeGeometry(0.77, 0.78, 4).rotateY(Math.PI / 4).scale(1, 1, 0.82);
  roof.scale(1.12, 1, 1.32);
  art.piece(roof, 0x46648d, -0.12, 2.13, z - 0.39);
  art.box(-0.12, 1.79, z - 0.39, 1.24, 0.08, 1.17, SLATE);
  art.box(-0.12, 1.52, z + 0.067, 0.14, 0.27, 0.05, SLATE);
  art.box(-0.6, 1.49, z - 0.48, 0.033, 0.24, 0.13, SLATE);
  art.box(-0.602, 1.26, z - 0.25, 0.039, 0.28, 0.21, CHERRY);
  art.box(-0.624, 1.26, z - 0.25, 0.014, 0.078, 0.11, BRASS);
  for (const x of [-0.53, 0.54]) {
    art.box(x, 0.79, z + 0.362, 0.176, 0.052, 0.045, 0xd4a477);
    art.box(x * 0.92, 0.59, z + 0.362, 0.13, 0.054, 0.046, 0xd4a477);
  }
  drum(art, -0.12, 2.63, z - 0.39, 0.025, 0.032, 0.32, BRASS);
  pennant(art, -0.107, 2.79, z - 0.39, 0.48, 0.22, CHERRY);
}

function shore(art: Paint, x: number, z: number, width: number, depth: number, height: number, color: number) {
  const stone = new THREE.CylinderGeometry(0.94, 1, 0.29, 8).rotateY(0.18).scale(width, 1, depth);
  art.piece(stone, 0x96afa0, x, height - 0.19, z);
  const coast = new THREE.CylinderGeometry(0.99, 0.935, 0.105, 8).rotateY(0.18).scale(width, 1, depth);
  art.piece(coast, color, x, height - 0.012, z);
}

function coast(art: Paint, low: boolean) {
  // The far banks frame the castle in portrait. Cooler, flatter colours keep its routes foremost.
  for (const [x, z, w, d, h] of [
    [-4.15, -5.8, 2.0, 0.94, 0.68],
    [3.55, -6.3, 1.72, 0.83, 0.57],
    [-0.44, -8.52, 2.67, 1.22, 0.76],
    [4.93, -8.82, 2.44, 0.95, 0.86],
    [-5.84, -9.15, 1.87, 1.05, 0.75],
  ]) {
    shore(art, x, z, w, d, -0.25, 0x84ae98);
    facet(art, x - w * 0.1, -0.23, z - d * 0.16, w * 0.77, h * 0.8, d * 0.81, 0x85ac93);
    facet(art, x + w * 0.35, -0.22, z + 0.08, w * 0.41, h * 0.47, d * 0.68, 0x96b49b);
    for (const side of [-1, 0, 1]) {
      const size = h * (side ? 0.71 : 0.95),
        tx = x + side * w * 0.49 + w * 0.08,
        tz = z + side * 0.13 - d * 0.23;
      drum(art, tx, -0.09 + size * 0.39, tz, 0.02, size * 0.41, size, 0x72a293, 6, side * 0.24);
      if (!low) drum(art, tx - 0.13, -0.15 + size * 0.22, tz + 0.14, 0.02, size * 0.32, size * 0.59, 0x91b49c, 5);
    }
  }
  // The two upper staging islands sit across a real channel; the only crossings are the wooden bridges.
  for (const lane of ["west", "east"] as const) {
    const { x, z } = castleRoadPoint(lane, 0);
    shore(art, x, z - 0.36, 0.66, 0.57, -0.105, 0xb4b68b);
    if (lane === "west") {
      const tent = new THREE.ConeGeometry(0.33, 0.46, 4).rotateY(Math.PI / 4).scale(1, 1, 1.09);
      art.piece(tent, 0xbb6257, x - 0.15, 0.16, z - 0.46);
    } else {
      for (const offset of [-0.13, 0.1]) {
        drum(art, x + offset, 0.025, z - 0.47, 0.093, 0.105, 0.18, 0xb28255);
        drum(art, x + offset, 0.045, z - 0.47, 0.106, 0.107, 0.037, 0x807362);
      }
    }
    art.beam([x + 0.32, -0.07, z - 0.3], [x + 0.32, 0.46, z - 0.3], 0.024, 0x9d805c);
    pennant(art, x + 0.33, 0.46, z - 0.3, 0.2, 0.12, 0xcc735c);
  }
  // A ferry under sail in the bay frames the taller portrait viewport.
  const hull = new THREE.SphereGeometry(1, 8, 5).scale(0.54, 0.13, 0.22);
  art.piece(hull, 0x91694e, -1.65, -0.43, 5.17);
  art.beam([-1.72, -0.39, 5.17], [-1.72, 0.36, 5.17], 0.021, 0x886348);
  const sail = new THREE.Shape();
  sail.moveTo(0, 0);
  sail.lineTo(-0.39, -0.48);
  sail.lineTo(0, -0.43);
  sail.closePath();
  art.piece(new THREE.ExtrudeGeometry(sail, { depth: 0.014, bevelEnabled: false }), 0xf8d6a0, -1.74, 0.28, 5.17);
  pennant(art, -1.7, 0.34, 5.17, 0.18, 0.079, CHERRY);
  for (const [x, z] of [
    [-1.77, -4.69],
    [2.61, -4.31],
    [-0.65, 3.58],
    [0.91, 4.66],
    [-1.33, 5.56],
    [3.97, 3.41],
    [-3.22, 6.86],
  ]) {
    ellipse(art, x, -0.484, z, 0.32, 0.029, 0x9ec6ba);
    if (!low) ellipse(art, x + 0.24, -0.484, z + 0.144, 0.16, 0.024, 0x8bb9ae);
  }
}

export function makeLandscape(low: boolean) {
  const art = paintedGeometry();
  coast(art, low);
  // The slim light waterline separates the playable grass from the ocean at phone scale.
  shelf(art, -0.47, -0.52, 1.027, 1.01, 0x9dcbb5, 0x699e9b);
  shelf(art, -0.16, -0.48, 0.993, 1.005, 0xafaa81, 0xab967a);
  shelf(art, 0.009, -0.175, 1, 0.993, GRASS, BANK);
  if (!low) {
    for (const [x, z] of [
      [-2.35, 1.67],
      [2.16, 2.08],
      [0.12, -0.02],
      [-0.68, -1.24],
      [2.52, 0.94],
    ]) {
      for (let i = 0; i < 3; i++) {
        const dx = x + 0.086 * (i - 1),
          dz = z + Math.sin(i * 4) * 0.09;
        art.beam([dx, 0.02, dz], [dx + 0.035, 0.084 + i * 0.015, dz], 0.013, 0x749879, 0.004, 4);
        if (i === 1) facet(art, dx + 0.036, 0.1, dz, 0.034, 0.023, 0.033, 0xffe29b);
      }
    }
  }
  for (const lane of ["west", "east"] as const) {
    const road = roads[lane];
    art.piece(strip(road, 0.345, low ? 70 : 110), 0xb49b72, 0, 0.022, 0);
    art.piece(strip(road, 0.308, low ? 70 : 110), 0xf0cc92, 0, 0.027, 0);
    for (let i = 0; i < (low ? 8 : 17); i++) {
      const t = 0.08 + i * (low ? 0.104 : 0.051),
        p = road.getPointAt(t),
        dir = road.getTangentAt(t);
      const edge = i % 2 ? 0.28 : -0.25;
      ellipse(art, p.x - dir.z * edge, 0.032, p.z + dir.x * edge, 0.043 + (i % 3) * 0.014, 0.025, 0xd0ad7c);
    }
    const side = sideOf(lane);
    for (let i = 0; i < 10; i++) {
      const p = road.getPointAt(i * 0.0082),
        tangent = road.getTangentAt(i * 0.0082);
      const g = new THREE.BoxGeometry(0.66, 0.078, 0.119).rotateY(Math.atan2(tangent.x, tangent.z));
      art.piece(g, i % 2 ? 0xb97d52 : 0xca9161, p.x, 0.062, p.z);
      if (i === 0 || i === 9 || i === 4)
        for (const sign of [-1, 1])
          drum(art, p.x + sign * tangent.z * 0.35, 0.063, p.z - sign * tangent.x * 0.35, 0.044, 0.054, 0.36, 0x9b6846);
    }
    // Painted chevrons follow the local tangent and remain readable while the road is empty.
    for (const t of [0.22, 0.47, 0.76]) {
      const p = road.getPointAt(t),
        dir = road.getTangentAt(t);
      const angle = Math.atan2(dir.x, dir.z),
        y = 0.035;
      for (const wing of [-1, 1]) {
        const g = new THREE.BoxGeometry(0.058, 0.009, 0.185).rotateY(angle + wing * 0.67);
        art.piece(g, 0xe0ad70, p.x - dir.z * wing * 0.052, y, p.z + dir.x * wing * 0.052);
      }
    }
    // A couple of wide surface ripples give the island scale without motion noise.
    for (let i = 0; i < (low ? 3 : 8); i++) {
      const x = side * (3.25 + (i % 3) * 0.69),
        z = (((i * 7) % 9) - 3) * 0.7;
      ellipse(art, x, -0.489, z, 0.16 + (i % 2) * 0.13, 0.025, 0x8ab9b3);
    }
  }
  // Trees and a small millpond mark the grassy median between the switchbacks.
  ellipse(art, -0.54, 0.016, -2.53, 0.38, 0.35, 0x82a585);
  ellipse(art, -0.54, 0.02, -2.54, 0.32, 0.28, 0x76aeab);
  ellipse(art, -0.57, 0.024, -2.53, 0.13, 0.018, 0xb1cbb3);
  for (const [x, z, size] of [
    [-0.63, -3.95, 0.75],
    [-0.11, -4.01, 0.82],
    [0.29, -3.73, 0.55],
    [-2.44, -3.22, 0.62],
    [-0.77, -0.39, 0.57],
    [-2.42, 2.69, 0.46],
    [-0.85, 3.31, 0.43],
  ]) {
    pine(art, x, z, size, x);
  }
  if (!low) pine(art, -0.3, -0.52, 0.46, 1);
  for (const [x, z, r] of [
    [-0.96, -2.52, 0.14],
    [-0.12, -2.58, 0.13],
    [-2.56, -0.86, 0.17],
    [-2.45, -0.72, 0.11],
    [0.04, 0.16, 0.12],
    [2.55, 1.7, 0.2],
    [-1.94, 3.62, 0.14],
    [-0.68, 3.19, 0.105],
  ]) {
    facet(art, x, r * 0.36, z, r, r * 0.76, r * 0.86, 0x8a9e8b);
  }
  ellipse(art, CASTLE_GATE.x + 0.34, 0.016, CASTLE_GATE.z - 0.4, 1.07, 0.77, 0x789273);
  // The shared approach is paved all the way to the turned portcullis.
  for (let i = 0; i < 3; i++) {
    const dist = 0.36 - i * 0.14;
    const pavement = new THREE.BoxGeometry(0.77 - i * 0.045, 0.047, 0.16).rotateY(CASTLE_GATE.yaw);
    art.piece(
      pavement,
      i % 2 ? 0xceb18d : 0xdac19b,
      CASTLE_GATE.x + Math.sin(CASTLE_GATE.yaw) * dist,
      0.038,
      CASTLE_GATE.z + Math.cos(CASTLE_GATE.yaw) * dist,
    );
  }
  const hoistX = CASTLE_DEPOT.x - 0.58,
    hoistZ = CASTLE_DEPOT.z;
  for (const z of [hoistZ - 0.12, hoistZ + 0.15]) {
    art.beam([hoistX - 0.054, 0.035, z], [hoistX, 0.56, hoistZ], 0.042, 0xa37653);
    art.beam([hoistX + 0.14, 0.03, z], [hoistX, 0.55, hoistZ], 0.036, 0xbe9060);
  }
  art.beam([hoistX - 0.11, 0.46, hoistZ], [hoistX + 0.39, 0.64, hoistZ], 0.045, 0xa87b53);
  art.beam([hoistX, 0.56, hoistZ], [hoistX + 0.36, 0.64, hoistZ], 0.018, 0xf3d394);
  art.beam([hoistX + 0.35, 0.64, hoistZ], [hoistX + 0.35, 0.38, hoistZ], 0.013, 0x74594e);
  art.box(hoistX + 0.35, 0.35, hoistZ, 0.156, 0.094, 0.094, 0xd8af74);
  const gateArt = paintedGeometry();
  gatehouse(gateArt);
  const group = new THREE.Group();
  group.add(art.finish());
  group.name = "castle-island";
  const gate = new THREE.Group();
  gate.name = "castle-gatehouse";
  gate.position.set(CASTLE_GATE.x, 0, CASTLE_GATE.z);
  gate.rotation.y = CASTLE_GATE.yaw;
  gate.scale.setScalar(0.85);
  gate.add(gateArt.finish());
  group.add(gate);
  const cracks = { west: new THREE.Group(), east: new THREE.Group() };
  for (const lane of ["west", "east"] as const) {
    const x = sideOf(lane) * 0.64,
      mark = paintedGeometry(),
      z = 0.035;
    cracks[lane].name = "castle-crack-" + lane;
    mark.beam([x, 0.93, z], [x - 0.083, 0.78, z], 0.024, 0x7b5451);
    mark.beam([x - 0.083, 0.78, z], [x + 0.011, 0.69, z], 0.022, 0x7b5451);
    mark.beam([x + 0.011, 0.69, z], [x - 0.028, 0.53, z], 0.021, 0x7b5451);
    facet(mark, x * 0.95, 0.065, 0.14, 0.14, 0.083, 0.092, 0xbb916d);
    cracks[lane].add(mark.finish());
    gate.add(cracks[lane]);
  }
  return { group, cracks };
}
