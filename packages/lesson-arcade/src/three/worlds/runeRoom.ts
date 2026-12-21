import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { BRASS, INK, border, drum, facet, gem, plate, ring, spark, type Art, type XY } from "./runeArt";
import { RUNE_GOLEM } from "./runeLayout";

function rosette(stone: Art, glass: Art, x: number, y: number, z: number, scale: number) {
  const r = 1.36 * scale;
  // Each pane has its own lead line and, unlike the stone, emits its own colour.
  const hues = [0x37668b, 0x477e96, 0x5977a3, 0x696198, 0x527f9e, 0x50669b, 0x3e7892, 0x6b659b];
  const polar = (r: number, ang: number): XY => [r * Math.cos(ang), r * Math.sin(ang)];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      b = a + Math.PI / 4,
      m = (a + b) / 2;
    const panel = [polar(r * 0.16, m), polar(r * 0.63, a + 0.025), polar(r * 0.97, m), polar(r * 0.63, b - 0.025)];
    facet(glass, x, y, z, panel, polar(r * 0.59, m), 0.009, [hues[i], hues[(i + 1) % 8], hues[i], hues[(i + 7) % 8]]);
    border(stone, x, y, z + 0.014, panel, 0.018 * scale, 0x45435b);
    const rim = [polar(r * 0.66, a), polar(r * 0.988, a + 0.013), polar(r * 0.99, m - 0.02)];
    facet(glass, x, y, z, rim, polar(r * 0.83, a + 0.08), 0.01, [0x524f79, 0x536288, 0x55577e]);
    gem(
      glass,
      x + Math.cos(m) * r * 0.8,
      y + Math.sin(m) * r * 0.8,
      z + 0.03,
      0.028 * scale,
      0.042 * scale,
      0.013,
      0xabbdc3,
      m,
    );
  }
  ring(stone, x, y, z + 0.015, r + 0.032 * scale, 0.079 * scale, INK, 48);
  ring(stone, x, y, z + 0.107, r + 0.012 * scale, 0.026 * scale, BRASS, 48);
  ring(stone, x, y, z + 0.12, r * 0.42, 0.018 * scale, 0xba9465, 40);
  spark(glass, x, y, z + 0.09, r * 0.35, 0xffd389);
  ring(stone, x, y, z + 0.15, r * 0.103, 0.028 * scale, 0xcb9c60, 14);
  gem(glass, x, y, z + 0.15, 0.054 * scale, 0.082 * scale, 0.031, 0xffedbd);
}
function arch(a: Art, x: number, y: number, z: number, w: number, h: number) {
  const pts: XY[] = [
    [-w, 0],
    [-w, h * 0.62],
    [-w * 0.78, h * 0.78],
    [-w * 0.42, h * 0.91],
    [0, h],
    [w * 0.42, h * 0.91],
    [w * 0.78, h * 0.78],
    [w, h * 0.62],
    [w, 0],
  ];
  plate(a, x, y, z, pts, 0.08, 0x25283e);
  border(a, x, y, z + 0.1, pts, 0.078, 0x50506a, false);
  border(
    a,
    x,
    y - 0.035,
    z + 0.16,
    pts.map(([x, y]) => [x * 0.96, y * 0.98]),
    0.02,
    0xa08167,
    false,
  );
}
function lancets(a: Art, g: Art, x: number) {
  for (let i = -1; i <= 1; i++) {
    const cx = x + i * 0.62,
      cy = 1.64,
      h = i === 0 ? 1.56 : 1.16;
    const contour: XY[] = [
      [-0.252, -0.65],
      [-0.252, h * 0.69],
      [0, h],
      [0.252, h * 0.69],
      [0.252, -0.65],
    ];
    plate(g, cx, cy, -4.01, contour, 0.018, i === 0 ? 0x3e516e : 0x3b465f);
    border(a, cx, cy, -3.95, contour, 0.021, 0x6e6976);
    const kite: XY[] = [
      [0, h * 0.85],
      [0.15, 0.6],
      [0, 0.2],
      [-0.15, 0.6],
    ];
    facet(g, cx, cy, -3.974, kite, [0, 0.63], 0.005, [0x5e748d, 0x53627f, 0x606987, 0x526e86]);
    border(a, cx, cy, -3.95, kite, 0.012, 0x4c546a);
  }
}
function floorPane(art: Art, points: readonly XY[], height: number, color: number) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  art.piece(new T.ShapeGeometry(shape).rotateX(-Math.PI / 2), color, 0, height, 0);
}
export function makeRuneRoom(low: boolean) {
  const root = new T.Group();
  root.name = "rune-room";
  const structure = paintedGeometry(),
    glass = paintedGeometry(),
    floor = paintedGeometry();
  structure.box(0, 4, -4.61, 40, 18, 0.3, 0x24243b);
  for (let i = -3; i <= 3; i++) {
    const x = i * 3.66 - 1.27;
    arch(structure, x, 0.26, -4.35, 1.65, 4.78);
    if (i === 0 || (!low && Math.abs(i) === 2))
      rosette(structure, glass, x, i === 0 ? 2.09 : 2.38, -4.1, i === 0 ? 0.98 : 0.77);
    else lancets(structure, glass, x);
    structure.box(x, 0.59, -4.04, 3.48, 0.62, 0.21, 0x373752);
    structure.box(x, 0.92, -3.89, 3.46, 0.075, 0.16, 0x6f6265);
    const bx = x + 1.79;
    for (const [h, r1, r2, cy, col] of [
      [3.7, 0.16, 0.21, 2.12, 0x43415a],
      [0.28, 0.35, 0.36, 0.32, 0x36384b],
      [0.15, 0.29, 0.33, 0.53, 0x897468],
      [0.31, 0.38, 0.18, 4, 0x514d68],
      [0.07, 0.38, 0.38, 4.18, BRASS],
    ]) {
      drum(structure, bx, cy, -3.66, r1, r2, h, col, 8);
    }
    structure.box(bx, 2.22, -3.44, 0.027, 2.94, 0.024, 0xaa8b70);
    for (let k = 0; k < 3; k++) {
      const px = x + (k - 1) * 0.77;
      facet(
        glass,
        px,
        0.59,
        -3.89,
        [
          [0, 0.26],
          [0.12, 0],
          [0, -0.26],
          [-0.12, 0],
        ],
        [0, 0],
        0.02,
        [0x566382, 0x484e70],
      );
    }
    const top = 5.37 + Math.abs(i) * 0.1;
    structure.beam([bx, 0.61, -4.04], [bx, top, -4.04], 0.074, 0x594e62);
    structure.beam([x - 1.78, top, -4.05], [x, top + 0.99, -4.05], 0.074, 0x786358);
    structure.beam([x, top + 0.99, -4.05], [x + 1.78, top, -4.05], 0.074, 0x786358);
  }
  const left = -1.27;
  ring(structure, left, 4.18, -4.0, 0.337, 0.024, 0xb29169, 24);
  ring(structure, left, 4.18, -3.98, 0.239, 0.013, 0x807480, 20);
  gem(glass, left, 4.18, -3.94, 0.071, 0.105, 0.013, 0xe1c18a, -0.28);
  structure.beam([left - 0.46, 3.96, -4.02], [left + 0.46, 4.4, -4.02], 0.017, BRASS);
  structure.box(0, 0.07, -3.47, 28, 0.18, 0.68, 0x535066);
  structure.box(0, 0.025, -3.04, 28, 0.09, 0.4, 0x46475b);
  // Decorative astrolabes and lanterns also frame the extra field on tall phones.
  for (let i = 0; i < 31; i++) {
    const x = (((i * 47) % 89) - 44) * 0.177,
      y = 4.68 + ((i * 37) % 57) * 0.054;
    spark(glass, x, y, -4, 0.024 + (i % 5) * 0.007, i % 3 ? 0xa99bb6 : 0xdbbb87);
  }
  for (const x of [-4.5, -2.94, 0.23, 3.02, 4.6]) {
    const h = x > 0.2 && x < 0.3 ? 3.7 : 3.03;
    structure.beam([x, 6, -2.85], [x, h + 0.24, -2.85], 0.014, 0x968164);
    drum(structure, x, h + 0.22, -2.85, 0.077, 0.162, 0.12, BRASS, 6);
    gem(glass, x, h, -2.85, 0.136, 0.23, 0.12, 0xffc678);
    drum(structure, x, h - 0.18, -2.85, 0.139, 0.068, 0.085, 0xad875e, 6);
    gem(glass, x, h - 0.29, -2.85, 0.033, 0.073, 0.028, 0xe6bd88);
  }
  floor.box(0, -0.19, 6, 36, 0.32, 42, 0x303146);
  const hues = [0x373a54, 0x3c3d5b, 0x40405c, 0x343851];
  for (let iz = -3; iz <= 13; iz++)
    for (let ix = -7; ix <= 7; ix++) {
      const x = ix * 1.18 + (iz % 2) * 0.59,
        z = iz * 0.89;
      floor.box(x, -0.025, z, 1.15, 0.055, 0.855, hues[Math.abs(ix * 7 + iz * 11) % hues.length]);
      if ((ix + iz) % 4 === 0) gem(floor, x, 0.008, z, 0.173, 0.012, 0.095, 0x74646c);
    }
  // Refracted jewel tones on the stone; broad in the distance, narrowing toward the action.
  floorPane(
    glass,
    [
      [-2.7, -2.9],
      [-1.96, -2.9],
      [-0.65, 1.22],
      [-1.01, 0.98],
    ],
    0.016,
    0x40536c,
  );
  floorPane(
    glass,
    [
      [-1.88, -2.9],
      [-1.43, -2.9],
      [-0.4, 0.95],
      [-0.65, 1.21],
    ],
    0.016,
    0x575671,
  );
  floorPane(
    glass,
    [
      [-1.36, -2.9],
      [-0.95, -2.9],
      [-0.26, 0.38],
      [-0.39, 0.82],
    ],
    0.016,
    0x465a6b,
  );
  floorPane(
    floor,
    [
      [-0.57, 2.1],
      [0.57, 2.1],
      [0.91, 18.4],
      [-0.91, 18.4],
    ],
    0.018,
    0x3c405e,
  );
  for (const sign of [-1, 1]) floor.beam([sign * 0.57, 0.026, 2.1], [sign * 0.91, 0.026, 18.4], 0.016, 0x9e8b76);
  for (const z of [3.6, 6.6, 9.6, 12.6, 15.6]) {
    const size = 0.37 + (z - 3.6) * 0.011;
    floorPane(
      floor,
      [
        [0, z - 1.02],
        [size, z],
        [0, z + 1.02],
        [-size, z],
      ],
      0.031,
      0x827781,
    );
    floorPane(
      floor,
      [
        [0, z - 0.89],
        [size * 0.78, z],
        [0, z + 0.89],
        [-size * 0.78, z],
      ],
      0.039,
      0x4c536e,
    );
    floorPane(
      floor,
      [
        [0, z - 0.44],
        [size * 0.34, z - 0.1],
        [size * 0.69, z],
        [size * 0.34, z + 0.1],
        [0, z + 0.44],
        [-size * 0.34, z + 0.1],
        [-size * 0.69, z],
        [-size * 0.34, z - 0.1],
      ],
      0.046,
      0xb0a18e,
    );
  }
  for (const side of [-1, 1]) {
    // Gold inlaid chevrons lead up the nave into the arena.
    floor.beam([side * 3.62, 0.025, 6.1], [side * 2.07, 0.025, 2.25], 0.022, 0x998169);
    floor.beam([side * 2.07, 0.025, 2.25], [side * 2.65, 0.025, -1.35], 0.023, 0x998169);
  }
  const { x, z } = RUNE_GOLEM;
  drum(floor, x, 0.005, z, 1.24, 1.42, 0.16, 0x252a45, 12);
  drum(floor, x, 0.075, z, 1.22, 1.26, 0.08, 0x897463, 12);
  drum(floor, x, 0.116, z, 1.17, 1.22, 0.057, 0x49445f, 12);
  ring(glass, x, 0.149, z, 1.02, 0.016, 0xb29aa0, 36, true);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    gem(
      glass,
      x + Math.cos(a) * 1.08,
      0.15,
      z + Math.sin(a) * 1.08,
      0.033,
      0.012,
      0.064,
      i % 3 ? 0xb4a5b5 : 0xffca73,
      -a,
    );
  }
  const shadow = paintedGeometry();
  stoneShadow(shadow, x, 0.15, z + 0.04, 0.84, 0.4);
  root.add(structure.finish(), glass.finish(true), floor.finish(), shadow.finish(true));
  return root;
}
function stoneShadow(a: Art, x: number, y: number, z: number, w: number, d: number) {
  a.piece(new T.CircleGeometry(1, 18).rotateX(-Math.PI / 2).scale(w, 1, d), 0x302d48, x, y, z);
}
