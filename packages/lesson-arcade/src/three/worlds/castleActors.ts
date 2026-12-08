import * as THREE from "three";
import type { Lane } from "../../castle-defense/model";
import { paintedGeometry } from "../paintedGeometry";
import { drum, ellipse, facet } from "./castleLandscape";
import { castleTowerPoint } from "./castleRoute";

const OAT = 0xffdb9a,
  SAND = 0xe8b979,
  BRONZE = 0xad7248,
  STEEL = 0x42576f;
const BLUE = 0x536f98,
  GOLD = 0xffbe42,
  DARK = 0x3d3447;
export const MUZZLE_HEIGHT = 1.07;
export const MUZZLE_REACH = 0.52;

export function makeTower(lane: Lane) {
  const point = castleTowerPoint(lane),
    group = new THREE.Group();
  group.name = "tower-" + lane;
  group.position.set(point.x, 0.012, point.z);
  const stone = paintedGeometry();
  ellipse(stone, 0.055, 0.006, 0.055, 0.595, 0.51, 0x7f9a71);
  drum(stone, 0, 0.11, 0, 0.49, 0.56, 0.2, 0xa88a67);
  drum(stone, 0, 0.23, 0, 0.443, 0.51, 0.13, OAT);
  drum(stone, 0, 0.48, 0, 0.348, 0.426, 0.47, SAND);
  drum(stone, 0, 0.71, 0, 0.463, 0.35, 0.125, BRONZE);
  drum(stone, 0, 0.79, 0, 0.469, 0.464, 0.12, OAT);
  drum(stone, 0, 0.871, 0, 0.36, 0.39, 0.065, STEEL);
  // Large blue hanging escutcheon, with the point tapering down the stonework.
  stone.box(0, 0.54, 0.352, 0.21, 0.26, 0.035, BLUE);
  stone.piece(
    new THREE.ConeGeometry(0.14, 0.15, 4)
      .rotateZ(Math.PI)
      .rotateY(Math.PI / 4)
      .scale(1, 1, 0.23),
    BLUE,
    0,
    0.35,
    0.36,
  );
  stone.box(0, 0.574, 0.376, 0.128, 0.038, 0.015, OAT);
  stone.box(0, 0.55, 0.375, 0.033, 0.128, 0.015, OAT);
  for (const x of [-0.31, 0.31]) stone.box(x, 0.865, 0.09, 0.15, 0.13, 0.15, SAND);
  group.add(stone.finish());
  const swivel = new THREE.Group();
  swivel.name = "aim-" + lane;
  group.add(swivel);
  const brass = paintedGeometry();
  drum(brass, 0, 0.938, 0, 0.215, 0.25, 0.11, BRONZE);
  const axis = (from: number, to: number, r: number, c: number) =>
    brass.beam([0, MUZZLE_HEIGHT, from], [0, MUZZLE_HEIGHT, to], r, c, r, 8);
  axis(-0.32, 0.32, 0.146, STEEL);
  axis(-0.23, -0.145, 0.169, SAND);
  axis(0.205, 0.295, 0.168, GOLD);
  axis(0.34, 0.485, 0.174, BRONZE);
  axis(0.438, 0.515, 0.181, GOLD);
  axis(0.51, 0.522, 0.114, DARK);
  facet(brass, 0, MUZZLE_HEIGHT + 0.035, -0.26, 0.13, 0.125, 0.16, BLUE);
  for (const sign of [-1, 1]) {
    brass.box(sign * 0.167, 1.01, -0.04, 0.09, 0.23, 0.28, BLUE);
    brass.beam([sign * 0.22, 1.025, -0.04], [(sign * 0.72) / 3, 1.025, -0.04], 0.085, GOLD);
  }
  const barrel = brass.finish();
  swivel.add(barrel);
  const wings = paintedGeometry();
  for (const sign of [-1, 1]) {
    wings.beam([sign * 0.085, 1.085, 0.12], [sign * 0.38, 1.12, -0.08], 0.085, GOLD, 0.049, 5);
    wings.beam([sign * 0.38, 1.12, -0.08], [sign * 0.445, 1.17, -0.275], 0.05, BRONZE, 0.026, 5);
  }
  const levelTwo = wings.finish();
  levelTwo.name = "tower-wings-" + lane;
  swivel.add(levelTwo);
  const crown = paintedGeometry();
  for (const sign of [-1, 1]) {
    crown.beam([sign * 0.22, 0.93, -0.14], [sign * 0.31, 1.32, -0.31], 0.102, BLUE, 0.025, 5);
    facet(crown, sign * 0.31, 1.32, -0.31, 0.067, 0.126, 0.067, 0x69e1de);
  }
  drum(crown, 0, 1.23, -0.19, 0.04, 0.12, 0.21, GOLD, 5);
  const levelThree = crown.finish();
  levelThree.name = "tower-crown-" + lane;
  swivel.add(levelThree);
  const ward = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.036, 5, 18),
    new THREE.MeshBasicMaterial({ color: 0x9ff7ee }),
  );
  ward.rotation.x = -Math.PI / 2;
  ward.position.y = 0.32;
  group.add(ward);
  const focus = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.609, 20),
    new THREE.MeshBasicMaterial({ color: 0xffea84 }),
  );
  focus.rotation.x = -Math.PI / 2;
  focus.position.y = 0.02;
  group.add(focus);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.05, 0.33);
  group.add(anchor);
  return { group, swivel, barrel, levelTwo, levelThree, ward, focus, anchor };
}

export function makeRaider() {
  const group = new THREE.Group(),
    pivot = new THREE.Group();
  group.add(pivot);
  const shadow = paintedGeometry();
  ellipse(shadow, 0.02, 0.003, 0.01, 0.218, 0.164, 0xad8a66);
  group.add(shadow.finish());
  const body = paintedGeometry();
  // Wind-up raiders have red cloaks and two bone horns so they read against sand from above.
  drum(body, 0, 0.235, 0, 0.162, 0.214, 0.235, 0xb53f4c, 7);
  body.piece(new THREE.ConeGeometry(0.23, 0.35, 6).scale(1, 1, 0.64).rotateX(-0.21), 0xe95254, 0, 0.27, -0.073);
  drum(body, 0, 0.37, 0, 0.17, 0.177, 0.105, 0x994351);
  body.piece(new THREE.SphereGeometry(0.207, 8, 5).scale(1, 0.93, 0.88), 0x536077, 0, 0.498, 0);
  body.box(0, 0.494, 0.154, 0.308, 0.086, 0.03, DARK);
  for (const sign of [-1, 1]) {
    body.box(sign * 0.084, 0.506, 0.174, 0.069, 0.03, 0.015, 0xffd785, sign * 0.16);
    body.beam([sign * 0.152, 0.55, 0.009], [sign * 0.236, 0.597, 0.009], 0.063, OAT, 0.044, 5);
    body.beam([sign * 0.236, 0.597, 0.009], [sign * 0.237, 0.689, -0.016], 0.046, OAT, 0.004, 5);
    facet(body, sign * 0.169, 0.277, 0.06, 0.079, 0.097, 0.066, 0xb8775c);
  }
  body.box(0, 0.627, -0.01, 0.09, 0.1, 0.257, 0xf15c52);
  // Red plume and a scarlet back panel keep the approaching figure identifiable from behind.
  facet(body, 0, 0.648, -0.095, 0.09, 0.095, 0.16, 0xe3534d);
  body.box(0, 0.529, -0.172, 0.09, 0.22, 0.027, 0xeeb75e);
  const chest = body.finish();
  pivot.add(chest);
  const boot = paintedGeometry();
  facet(boot, 0, 0.087, 0.022, 0.09, 0.095, 0.125, 0x513f4a);
  const first = boot.finish(),
    second = first.clone();
  first.position.x = -0.101;
  second.position.x = 0.101;
  pivot.add(first, second);
  return { group, pivot, feet: [first, second] };
}

export function makeShot() {
  const g = paintedGeometry();
  g.beam([0, 0, -0.48], [0, 0, -0.06], 0.012, 0xff943d, 0.072, 6);
  g.beam([0, 0, -0.21], [0, 0, 0], 0.041, 0xffe16b, 0.098, 6);
  facet(g, 0, 0, 0, 0.096, 0.096, 0.15, 0xffffc4);
  const bolt = g.finish(true);
  const spark = paintedGeometry();
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    const start = [Math.sin(angle) * 0.097, Math.sin(i * 1.7) * 0.1, Math.cos(angle) * 0.097];
    spark.beam(
      start,
      [start[0] * 3.2, start[1] * 3.1 + 0.07, start[2] * 3.2],
      0.052,
      i % 2 ? 0xffe174 : 0xff9d57,
      0.012,
      4,
    );
  }
  facet(spark, 0, 0, 0, 0.129, 0.156, 0.099, 0xfff1a7);
  const burst = spark.finish(true);
  return { bolt, burst };
}
