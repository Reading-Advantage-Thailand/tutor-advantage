import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { libraryBookPoint } from "./libraryLayout";

export type LibraryPaint = ReturnType<typeof paintedGeometry>;
export const INK = 0x2d2b44,
  WALNUT = 0x70403d,
  HONEY = 0xd39653,
  GOLD = 0xf1bd68,
  CREAM = 0xffe3a0;
export function oval(
  art: LibraryPaint,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: number,
  tilt = 0,
  segments = 16,
) {
  art.piece(
    new T.SphereGeometry(1, segments, Math.max(6, Math.floor(segments * 0.6))).scale(w, h, d).rotateZ(tilt),
    c,
    x,
    y,
    z,
  );
}
export function drum(
  art: LibraryPaint,
  x: number,
  y: number,
  z: number,
  r1: number,
  r2: number,
  h: number,
  c: number,
  n = 12,
) {
  art.piece(new T.CylinderGeometry(r1, r2, h, n), c, x, y, z);
}
export function ring(
  art: LibraryPaint,
  x: number,
  y: number,
  z: number,
  r: number,
  tube: number,
  c: number,
  sx = 1,
  sy = 1,
) {
  art.piece(new T.TorusGeometry(r, tube, 5, 36).scale(sx, sy, 1), c, x, y, z);
}
export function silhouette(
  art: LibraryPaint,
  shape: T.Shape,
  x: number,
  y: number,
  z: number,
  color: number,
  depth = 0.027,
) {
  art.piece(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 }), color, x, y, z);
}
export function star(art: LibraryPaint, x: number, y: number, z: number, r: number, colour: number, count = 4) {
  const shape = new T.Shape();
  for (let i = 0; i < count * 2; i++) {
    const angle = (i * Math.PI) / count + Math.PI / 2,
      len = i % 2 ? r * 0.31 : r;
    if (!i) shape.moveTo(Math.cos(angle) * len, Math.sin(angle) * len);
    else shape.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
  }
  shape.closePath();
  silhouette(art, shape, x, y, z, colour, 0.015);
}
function archShape(w: number, h: number) {
  const s = new T.Shape(),
    r = w / 2,
    shoulder = h - r;
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, shoulder);
  s.absarc(0, shoulder, r, 0, Math.PI, false);
  s.closePath();
  return s;
}
function crescent(art: LibraryPaint, x: number, y: number, z: number) {
  const s = new T.Shape();
  s.moveTo(0.23, 0.47);
  s.bezierCurveTo(-0.31, 0.58, -0.66, 0.14, -0.49, -0.28);
  s.bezierCurveTo(-0.33, -0.69, 0.2, -0.71, 0.49, -0.36);
  s.bezierCurveTo(0.06, -0.47, -0.23, -0.14, -0.16, 0.15);
  s.bezierCurveTo(-0.12, 0.32, 0.02, 0.43, 0.23, 0.47);
  s.closePath();
  silhouette(art, s, x, y, z, 0xffde80, 0.025);
}
function lantern(wood: LibraryPaint, light: LibraryPaint, x: number, y: number, z: number, size: number) {
  wood.beam([x, y + size * 0.45, z], [x, y + size * 0.78, z], 0.023 * size, HONEY);
  drum(wood, x, y + size * 0.31, z, 0.075 * size, 0.26 * size, 0.21 * size, GOLD, 6);
  drum(light, x, y, z, 0.18 * size, 0.145 * size, 0.41 * size, 0xffd282, 6);
  drum(wood, x, y - size * 0.257, z, 0.22 * size, 0.096 * size, 0.12 * size, HONEY, 6);
  oval(wood, x, y - size * 0.37, z, 0.047 * size, 0.084 * size, 0.047 * size, GOLD);
  for (const side of [-1, 1])
    wood.beam(
      [x + side * 0.159 * size, y - 0.2 * size, z + 0.068 * size],
      [x + side * 0.185 * size, y + 0.21 * size, z + 0.068 * size],
      0.015 * size,
      WALNUT,
    );
}
function caseBooks(art: LibraryPaint, x: number, y: number, z: number, count: number, scale: number, seed: number) {
  const inks = [0x487172, 0x827447, 0x95534c, 0x536683, 0x69547b, 0x507267];
  for (let i = 0; i < count; i++) {
    const height = (0.52 + ((i * 3 + seed) % 7) * 0.052) * scale,
      w = (0.119 + (i % 4) * 0.012) * scale;
    const bx = x + i * 0.186 * scale,
      lean = i % 7 === 3 ? 0.11 : i % 8 === 2 ? -0.08 : 0;
    art.box(bx, y + height / 2, z, w, height, 0.29 * scale, inks[(i * 5 + seed) % inks.length], lean);
    art.box(bx, y + height * 0.79, z + 0.153 * scale, w * 0.71, 0.026 * scale, 0.017, HONEY, lean);
    if (i % 3 === 0) art.box(bx, y + height * 0.25, z + 0.153 * scale, w * 0.81, 0.033 * scale, 0.017, 0xbf9b76, lean);
  }
}
function window(art: LibraryPaint, light: LibraryPaint) {
  const x = -1.63,
    z = -1.42;
  silhouette(art, archShape(2.44, 3.57), x, 1.69, z, 0x302e42, 0.095);
  silhouette(art, archShape(2.31, 3.43), x, 1.76, z + 0.11, HONEY, 0.052);
  silhouette(art, archShape(2.17, 3.27), x, 1.85, z + 0.18, 0x627d8b, 0.036);
  silhouette(light, archShape(2.02, 3.1), x, 1.92, z + 0.22, 0x496783, 0.026);
  const panes = [
    [-0.95, 2.01, -0.96, 3.61],
    [-0.96, 3.61, -0.71, 4.31],
    [-0.71, 4.31, 0, 4.93],
    [0.95, 2.01, 0.96, 3.61],
    [0.96, 3.61, 0.71, 4.31],
    [0.71, 4.31, 0, 4.93],
  ];
  for (const [ax, ay, bx, by] of panes) art.beam([x + ax, ay, z + 0.3], [x + bx, by, z + 0.3], 0.018, 0x78929b);
  const mountain = new T.Shape();
  mountain.moveTo(-0.98, 0);
  mountain.lineTo(-0.98, 0.58);
  mountain.lineTo(-0.63, 0.97);
  mountain.lineTo(-0.4, 0.69);
  mountain.lineTo(-0.02, 1.1);
  mountain.lineTo(0.32, 0.72);
  mountain.lineTo(0.69, 0.91);
  mountain.lineTo(0.98, 0.66);
  mountain.lineTo(0.98, 0);
  mountain.closePath();
  silhouette(light, mountain, x, 1.96, z + 0.265, 0x567d8d);
  const hills = new T.Shape();
  hills.moveTo(-0.98, 0);
  hills.lineTo(-0.98, 0.48);
  hills.quadraticCurveTo(-0.52, 0.82, -0.13, 0.56);
  hills.quadraticCurveTo(0.36, 0.27, 0.98, 0.56);
  hills.lineTo(0.98, 0);
  hills.closePath();
  silhouette(light, hills, x, 1.96, z + 0.32, 0x3f6275);
  crescent(light, x - 0.15, 4.12, z + 0.33);
  for (const [ax, ay, bx, by] of [
    [-0.64, 3.46, -0.73, 3.86],
    [-0.73, 3.86, -0.62, 4.11],
    [0.38, 3.78, 0.53, 4.14],
  ]) {
    art.beam([x + ax, ay, z + 0.3], [x + bx, by, z + 0.3], 0.008, 0x76979e);
    star(light, x + ax, ay, z + 0.32, 0.023, 0xcfdbc3);
  }
  for (const [sx, sy, r] of [
    [0.54, 4.3, 0.082],
    [0.44, 3.77, 0.061],
    [-0.68, 3.51, 0.045],
    [0.07, 4.65, 0.035],
    [-0.49, 4.58, 0.038],
  ])
    star(light, x + sx, sy, z + 0.32, r, CREAM);
  art.box(x, 1.88, z + 0.3, 2.61, 0.13, 0.4, WALNUT);
  art.box(x, 1.96, z + 0.36, 2.66, 0.065, 0.42, HONEY);
}

function halo(x: number, y: number, z: number, r: number, tint: number) {
  const positions: number[] = [],
    colours: number[] = [];
  const c = new T.Color(tint);
  for (let i = 0; i < 30; i++) {
    const a = (i * 2 * Math.PI) / 30,
      b = ((i + 1) * 2 * Math.PI) / 30;
    positions.push(0, 0, 0, Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(b) * r, Math.sin(b) * r, 0);
    colours.push(c.r, c.g, c.b, 0.47, c.r, c.g, c.b, 0, c.r, c.g, c.b, 0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colours, 4));
  const mesh = new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  );
  mesh.position.set(x, y, z);
  return mesh;
}
function desk(art: LibraryPaint, glow: LibraryPaint) {
  const x = -1.72,
    z = 0.93;
  for (const dx of [-1.06, 0.98]) {
    art.box(x + dx, 0.37, z, 0.21, 0.72, 0.46, 0x634044);
    art.box(x + dx, 0.094, z, 0.28, 0.12, 0.53, HONEY);
  }
  art.box(x, 0.52, z, 2.26, 0.65, 0.73, WALNUT);
  art.box(x, 0.52, 1.318, 2.01, 0.42, 0.045, HONEY);
  art.box(x, 0.55, 1.347, 1.9, 0.37, 0.035, 0x3c3441);
  art.box(x, 0.344, 1.39, 2.04, 0.064, 0.09, 0xbe8456);
  art.box(x, 0.886, z, 2.55, 0.16, 1.02, 0x935643);
  art.box(x, 0.971, z, 2.6, 0.064, 1.04, 0xc88857);
  art.box(x, 0.799, 1.439, 2.45, 0.048, 0.036, GOLD);
  art.box(-0.99, 1.013, 1.15, 0.75, 0.024, 0.44, 0x4a7072);
  const lx = -2.66;
  drum(art, lx, 1.048, 1.19, 0.124, 0.17, 0.077, HONEY);
  drum(art, lx, 1.29, 1.19, 0.034, 0.055, 0.43, GOLD);
  drum(glow, lx, 1.535, 1.19, 0.115, 0.235, 0.14, 0xffd998, 8);
  drum(art, lx, 1.62, 1.19, 0.076, 0.239, 0.12, 0x41878a, 8);
  oval(art, lx, 1.72, 1.19, 0.04, 0.055, 0.04, GOLD);
  // Reading ribbon and a tiny open folio at the counter's corner.
  art.box(-2.19, 1.026, 1.27, 0.42, 0.034, 0.25, 0xd4ab75, 0.03);
  art.box(-2.09, 1.047, 1.3, 0.028, 0.026, 0.25, 0xba6662);
}

export function makeLibraryRoom(low: boolean) {
  const art = paintedGeometry(),
    glow = paintedGeometry();
  art.box(0, 4.24, -1.75, 38, 10.3, 0.26, 0x344255);
  art.box(0, 0.7, -1.54, 38, 1.46, 0.21, 0x504249);
  art.box(0, 1.46, -1.38, 38, 0.13, 0.29, WALNUT);
  art.box(0, 1.55, -1.31, 38, 0.042, 0.27, HONEY);
  art.box(0, -0.125, 9, 38, 0.23, 50, 0x665156);
  for (let i = -7; i < 8; i++) {
    art.box(i * 1.2, 0.001, 8, 0.018, 0.01, 30, 0x594951);
    art.box(i * 1.37 + 0.66, 0.78, -1.38, 0.051, 1.28, 0.08, 0x6d4b4a);
  }
  for (let i = 0; i < 13; i++) art.box(0, 0.001, i * 1.31 - 1.25, 30, 0.012, 0.021, 0x584852);
  // A woven runner extends into the foreground on tall phones.
  art.box(-0.79, 0.01, 15.0, 3.34, 0.016, 30.3, 0x3e6366);
  for (const dx of [-1.6, -1.51, 1.51, 1.6]) art.box(-0.79 + dx, 0.023, 15, 0.036, 0.012, 30.3, 0xb89567);
  for (const z of [3.4, 8.5, 13.6, 18.7, 23.8, 28.9]) {
    const tile = new T.CylinderGeometry(0.49, 0.49, 0.013, 4).scale(1, 1, 4.6);
    art.piece(tile, 0x947e62, -0.79, 0.025, z);
    art.piece(new T.CylinderGeometry(0.4, 0.4, 0.016, 4).scale(1, 1, 4.55), 0x527473, -0.79, 0.035, z);
    art.piece(new T.CylinderGeometry(0.13, 0.13, 0.019, 4).scale(1, 1, 4.2), 0xb09a70, -0.79, 0.046, z);
  }
  // Alternate recessed bays and vault ribs beyond the central stage for classroom displays.
  for (const bx of [-10.6, -7.64, -4.68, 4.68, 7.64, 10.6]) {
    silhouette(art, archShape(2.65, 4.55), bx, 0.15, -1.49, 0x745045, 0.075);
    silhouette(art, archShape(2.46, 4.36), bx, 0.23, -1.37, 0x3e414f, 0.056);
    for (const y of [0.78, 1.79, 2.82]) {
      art.box(bx, y, -1.1, 2.47, 0.1, 0.34, 0x77534a);
      if (!low || Math.abs(bx) < 5) caseBooks(art, bx - 1.03, y + 0.07, -1.05, 11, 0.97, Math.round(Math.abs(bx * 10)));
    }
    lantern(art, glow, bx + 1.24, 3.64, -0.82, 0.75);
  }
  window(art, glow);
  // The selectable books live on three ledges of one tall walnut cabinet.
  const cx = 1.51;
  silhouette(art, archShape(3.4, 4.81), cx, 0.31, -0.71, 0x533744, 0.18);
  silhouette(art, archShape(3.26, 4.66), cx, 0.39, -0.5, HONEY, 0.075);
  silhouette(art, archShape(3.1, 4.51), cx, 0.46, -0.405, 0x3a3549, 0.065);
  for (const x of [-0.13, 3.14]) {
    art.box(x, 2.39, 0.18, 0.12, 4.13, 0.69, 0x875548);
    art.box(x, 2.37, 0.54, 0.046, 3.98, 0.055, 0xce9964);
    drum(art, x, 0.4, 0.2, 0.13, 0.18, 0.13, HONEY);
  }
  for (let shelf = 0; shelf < 3; shelf++) {
    const y = libraryBookPoint(shelf).y - 0.405;
    art.box(cx, y - 0.086, 0.13, 3.47, 0.153, 0.97, WALNUT);
    art.box(cx, y, 0.16, 3.51, 0.07, 1.0, 0xad7855);
    art.box(cx, y - 0.032, 0.674, 3.46, 0.038, 0.034, GOLD);
    caseBooks(art, 0.25, y + 0.042, -0.075, 15, 0.98, 1 + shelf * 3);
    art.box(0.31, y + 0.056, 0.52, 0.64, 0.076, 0.36, [0xb88858, 0x557e77, 0x986159][shelf]);
    for (const end of [-0.045, 3.065]) {
      art.beam([end, y - 0.12, 0.595], [end, y - 0.31, 0.27], 0.062, HONEY, 0.055, 6);
      oval(art, end, y - 0.085, 0.629, 0.047, 0.047, 0.032, GOLD);
    }
  }
  star(glow, cx, 4.72, -0.305, 0.13, GOLD, 8);
  for (const side of [-1, 1]) {
    art.beam([side * 3.22, 4.2, -1.17], [side * 3.18, 5.27, -1.17], 0.12, WALNUT);
    art.beam([side * 3.18, 5.27, -1.17], [side * 2.31, 6.39, -1.17], 0.115, 0x835d4e);
    art.beam([side * 2.31, 6.39, -1.17], [side * 0.02, 7.15, -1.17], 0.12, 0x835d4e);
    art.beam([side * 3.08, 5.27, -1.12], [side * 2.22, 6.31, -1.12], 0.027, HONEY);
    art.beam([side * 2.98, 5.28, -1.35], [side * 1.82, 5.65, -1.38], 0.039, 0x65534f);
    art.beam([side * 1.82, 5.65, -1.38], [side * 0.18, 6.83, -1.38], 0.04, 0x65534f);
    for (const [x, y, r] of [
      [1.21, 5.34, 0.044],
      [1.58, 5.57, 0.028],
      [0.73, 5.72, 0.036],
    ])
      star(glow, side * x, y, -1.45, r, 0xaa9d79);
  }
  lantern(art, glow, -0.11, 5.27, -0.93, 0.68);
  for (const x of [-0.12, 0.12]) art.beam([x, 5.72, -0.96], [0, 6.92, -0.96], 0.013, HONEY);
  desk(art, glow);
  const group = new T.Group();
  group.name = "library-room";
  group.add(
    art.finish(),
    glow.finish(true),
    halo(-1.76, 4.09, -1.12, 0.8, 0xffd88c),
    halo(-2.66, 1.53, 1.22, 0.35, 0xffbc62),
    halo(-0.11, 5.27, -0.89, 0.46, 0xf5c878),
  );
  return group;
}
