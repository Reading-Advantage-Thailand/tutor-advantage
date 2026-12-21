import * as THREE from "three";
import { paintedGeometry } from "../paintedGeometry";

type Batch = ReturnType<typeof paintedGeometry>;
type Profile = readonly (readonly [radius: number, height: number])[];

export function turned(profile: Profile, sides: number) {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );
}

function panel(batch: Batch, points: number[][], tint: number, x: number, y: number, z: number) {
  const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
  batch.piece(new THREE.ShapeGeometry(shape), tint, x, y, z);
}

function arch(batch: Batch, x: number, base: number, z: number, radius: number, sill: number, tint: number) {
  const points = [
    [-radius, 0],
    [radius, 0],
  ];
  for (let i = 0; i <= 16; i++) {
    const a = (i * Math.PI) / 16;
    points.push([radius * Math.cos(a), sill + radius * Math.sin(a)]);
  }
  panel(batch, points, tint, x, base, z);
}

function makeWindow(wall: Batch) {
  const x = 0.79,
    y = 0.32,
    z = -1.91;
  arch(wall, x, y - 0.11, z, 1.14, 1.48, 0x332e41);
  arch(wall, x, y - 0.06, z + 0.01, 1.085, 1.49, 0xa97457);
  arch(wall, x, y, z + 0.02, 1.015, 1.44, 0xf9cc94);
  // Panes overlook the hills. The sill and lower leaves sit above the landscape.
  wall.piece(new THREE.CircleGeometry(0.19, 22), 0xffecb2, x + 0.3, y + 1.83, z + 0.028);
  panel(
    wall,
    [
      [-0.76, 1.47],
      [-0.61, 1.49],
      [-0.55, 1.56],
      [-0.42, 1.57],
      [-0.34, 1.51],
      [-0.19, 1.5],
      [-0.16, 1.46],
    ],
    0xf9ddb4,
    x,
    y,
    z + 0.029,
  );
  panel(
    wall,
    [
      [-1.01, 0],
      [1.01, 0],
      [1.01, 1.13],
      [0.69, 1.02],
      [0.33, 1.15],
      [-0.25, 0.89],
      [-0.56, 0.99],
      [-1.01, 0.86],
    ],
    0xcf9d93,
    x,
    y,
    z + 0.035,
  );
  panel(
    wall,
    [
      [-1.01, 0],
      [1.01, 0],
      [1.01, 0.86],
      [0.52, 0.7],
      [0.25, 0.74],
      [-0.39, 0.6],
      [-0.74, 0.78],
      [-1.01, 0.67],
    ],
    0x91aaa2,
    x,
    y,
    z + 0.046,
  );
  for (let i = 0; i < 11; i++) {
    const trunk = -0.94 + i * 0.18;
    const h = 0.1 + 0.04 * (i % 3);
    const base = 0.52 + 0.07 * Math.cos(i * 0.7);
    panel(
      wall,
      [
        [trunk - 0.048, base],
        [trunk, base + h],
        [trunk + 0.048, base],
      ],
      0x77968f,
      x,
      y,
      z + 0.052,
    );
  }
  wall.box(x, y + 0.88, z + 0.063, 2.04, 0.04, 0.025, 0xac795d);
  wall.box(x, y + 1.21, z + 0.064, 0.042, 2.44, 0.025, 0xac795d);
  wall.box(x, y + 1.44, z + 0.065, 2.03, 0.033, 0.026, 0xb47f5c);
  for (const sign of [-1, 1]) {
    wall.beam([x, y + 1.44, z + 0.064], [x + sign * 0.74, y + 2.12, z + 0.064], 0.021, 0xb47f5c);
  }
  wall.box(x, y - 0.01, z + 0.1, 2.35, 0.115, 0.32, 0xddaa79);
}

function apothecaryJar(batch: Batch, x: number, y: number, z: number, size: number, tint: number) {
  const profile: Profile = [
    [0.13, 0],
    [0.18, 0.045],
    [0.18, 0.3],
    [0.13, 0.34],
    [0.1, 0.38],
    [0.1, 0.42],
  ];
  batch.piece(turned(profile, 9).scale(size, size, size), tint, x, y, z);
  batch.piece(
    new THREE.CylinderGeometry(0.108 * size, 0.105 * size, 0.075 * size, 9),
    0xb68658,
    x,
    y + 0.445 * size,
    z,
  );
  batch.box(x, y + 0.18 * size, z + 0.172 * size, 0.16 * size, 0.12 * size, 0.012, 0xd7caa9);
}

function driedHerbs(batch: Batch, x: number, y: number, z: number, seed: number) {
  batch.beam([x, y, z], [x, y - 0.24, z], 0.009, 0xb99b72);
  for (let i = -2; i <= 2; i++) {
    const dx = i * 0.081,
      dy = 0.56 + 0.08 * Math.cos(i + seed);
    batch.beam([x, y - 0.22, z], [x + dx, y - dy, z + 0.024 * i], 0.008, 0x858866);
    const leaf = new THREE.OctahedronGeometry(1).scale(0.052, 0.13, 0.026).rotateZ(dx * 2.5);
    batch.piece(leaf, i % 2 ? 0x8caa88 : 0xabaf8b, x + dx, y - dy, z + 0.024 * i);
  }
}

export function createWorkshop(low: boolean) {
  const wall = paintedGeometry(),
    furniture = paintedGeometry();
  wall.box(0, 2.0, -2.1, 18, 9.2, 0.22, 0x454659);
  wall.box(0, 0.05, -1.96, 15, 1.65, 0.07, 0x323947);
  for (const x of [-4.2, -2.12, -0.48, 2.07, 4.12]) {
    wall.box(x, 1.88, -1.97, 0.115, 7.1, 0.08, 0x393443);
    wall.box(x + 0.052, 1.88, -1.915, 0.024, 7.1, 0.035, 0x765a5a);
  }
  makeWindow(wall);
  // The bottom shelf stays in view in portrait; the outer cabinets are revealed on the teacher display.
  furniture.box(0.52, 0.39, -1.4, 3.73, 0.11, 0.53, 0xa9775d);
  furniture.box(0.52, 0.307, -1.16, 3.69, 0.06, 0.04, 0x725553);
  for (const [x, size, tint] of [
    [-0.28, 0.83, 0x83a99d],
    [0.04, 0.64, 0xb08fbc],
    [1.42, 0.9, 0x9dacc1],
    [1.76, 1.04, 0xc08073],
  ]) {
    apothecaryJar(furniture, x, 0.452, -1.4, size, tint);
  }

  // Tall cabinet of specimen bottles on one side, a few tied herbs frame the other.
  for (const x of [-2.96, 2.99]) {
    wall.box(x, 1.35, -1.8, 1.55, 2.84, 0.15, 0x654f53);
    wall.box(x, 1.38, -1.71, 1.4, 2.61, 0.025, 0x323344);
    for (let row = 0; row < 3; row++) {
      const level = 0.3 + row * 0.77;
      furniture.box(x, level, -1.47, 1.63, 0.082, 0.52, 0xa97a61);
      const colors = [0x7d9e93, 0xcf9771, 0x9189a6, 0x8faaa8];
      for (let j = 0; j < (low ? 3 : 4); j++) {
        apothecaryJar(
          furniture,
          x - 0.49 + j * 0.31,
          level + 0.043,
          -1.45,
          0.65 + ((row + j) % 3) * 0.17,
          colors[(j + row) % colors.length],
        );
      }
    }
  }
  for (const x of [-1.6, -1.17]) driedHerbs(furniture, x, 3.48 - 0.18 * Math.abs(x), -1.47, x);
  wall.box(0, 3.49, -1.8, 16, 0.16, 0.3, 0x725458);
  wall.box(0, 3.39, -1.64, 16, 0.026, 0.04, 0xc08b70);

  furniture.box(0, -0.72, 0.74, 12, 1.44, 1.3, 0x24565b);
  furniture.box(0, -0.6, 1.39, 12, 1.21, 0.1, 0x34777a);
  for (let i = -4; i <= 4; i++) {
    const x = i * 1.23;
    furniture.box(x, -0.53, 1.45, 1.08, 0.72, 0.045, 0x254f5b);
    furniture.box(x, -0.53, 1.48, 1.015, 0.652, 0.025, 0x396a6f);
    furniture.box(x, -0.32, 1.505, 0.19, 0.044, 0.043, 0xcda371);
  }
  furniture.box(0, -0.048, 0.73, 12.2, 0.19, 1.48, 0x7b4f48);
  for (let i = 0; i < 4; i++) {
    furniture.box(0, 0.06, 0.12 + i * 0.38, 12.15, 0.073, 0.372, i % 2 ? 0xd5a976 : 0xdcb27f);
  }
  furniture.box(0, 0.034, 1.46, 12.22, 0.087, 0.06, 0xf4cb93);
  // A woven runner under the kettle, using bands sized to survive the low tier.
  furniture.box(0.7, 0.103, 0.77, 1.68, 0.012, 1.2, 0x795575);
  for (const side of [-1, 1]) {
    furniture.box(0.7 + side * 0.74, 0.111, 0.77, 0.033, 0.004, 1.19, 0xcda0a3);
  }
  // Bound order ledger with two worn page sections and a ribbon on the player's side of the counter.
  furniture.piece(new THREE.BoxGeometry(0.49, 0.041, 0.32).rotateY(-0.17), 0x694651, -0.95, 0.126, 1.04);
  furniture.piece(new THREE.BoxGeometry(0.46, 0.037, 0.296).rotateY(-0.17), 0xe7ce9c, -0.95, 0.157, 1.04);
  furniture.piece(new THREE.BoxGeometry(0.49, 0.025, 0.32).rotateY(-0.17), 0x915a58, -0.95, 0.184, 1.04);
  furniture.piece(new THREE.BoxGeometry(0.051, 0.004, 0.325).rotateY(-0.17), 0xe0ae78, -1.08, 0.201, 1.022);
  furniture.piece(new THREE.BoxGeometry(0.041, 0.006, 0.073).rotateY(-0.17), 0x5c8c83, -0.86, 0.167, 1.212);
  const bowl = turned(
    [
      [0.08, 0],
      [0.125, 0.037],
      [0.168, 0.125],
      [0.167, 0.151],
      [0.142, 0.156],
      [0.106, 0.07],
      [0.072, 0.041],
    ],
    9,
  );
  furniture.piece(bowl, 0xc8ad98, -1.49, 0.099, 0.43);
  furniture.beam([-1.49, 0.16, 0.44], [-1.65, 0.38, 0.47], 0.027, 0x958792, 0.041);
  const shop = new THREE.Group();
  shop.add(wall.finish(true), furniture.finish());
  return shop;
}
