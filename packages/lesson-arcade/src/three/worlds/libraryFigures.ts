import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { CREAM, GOLD, HONEY, INK, drum, oval, ring, silhouette, star, type LibraryPaint } from "./libraryRoom";

const FEATHER = 0xb86b45,
  DOWN = 0xe7a36e,
  MASK = 0xffdfaa,
  VEST = 0x3c6e73,
  INDIGO = 0x37516a;
function plume(art: LibraryPaint, x: number, y: number, z: number, size: number, side: number, color: number) {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(side * 0.38 * size, 0.03 * size, side * 0.47 * size, 0.54 * size, side * 0.4 * size, size);
  s.bezierCurveTo(side * 0.24 * size, 0.82 * size, -side * 0.22 * size, 0.52 * size, 0, 0);
  s.closePath();
  silhouette(art, s, x, y, z, color, 0.075 * size);
}
export function makeOwl(low: boolean) {
  const root = new T.Group();
  root.name = "library-owl";
  const body = paintedGeometry(),
    detail = low ? 12 : 18;
  oval(body, 0, 0.49, 0, 0.398, 0.48, 0.3, VEST, 0, detail);
  oval(body, 0, 0.49, 0.165, 0.317, 0.39, 0.204, 0xe7ae7a, 0, detail);
  for (const sign of [-1, 1]) {
    oval(body, sign * 0.263, 0.52, 0.215, 0.094, 0.28, 0.08, 0x4b7c7b, sign * 0.3);
    body.beam([sign * 0.085, 0.73, 0.393], [sign * 0.183, 0.51, 0.343], 0.016, GOLD);
    for (const toe of [-0.064, 0, 0.064]) oval(body, sign * 0.21 + toe, 0.066, 0.113, 0.042, 0.042, 0.105, HONEY);
    oval(body, sign * 0.202, 0.102, 0.039, 0.117, 0.075, 0.123, 0xdb984f);
  }
  for (let i = 0; i < 5; i++) {
    const x = ((i % 3) - 1) * 0.102 + (i > 2 ? 0.064 : 0),
      y = i < 3 ? 0.425 : 0.306;
    body.beam([x - 0.031, y + 0.021, 0.355], [x, y - 0.009, 0.368], 0.012, 0xa47055);
    body.beam([x, y - 0.009, 0.368], [x + 0.035, y + 0.025, 0.355], 0.012, 0xa47055);
  }
  oval(body, 0, 0.733, 0.315, 0.144, 0.108, 0.064, 0x9f4c4e);
  oval(body, -0.091, 0.72, 0.348, 0.087, 0.058, 0.048, 0xc86c5a, -0.21);
  oval(body, 0.092, 0.72, 0.348, 0.087, 0.058, 0.048, 0xc86c5a, 0.21);
  oval(body, 0, 0.72, 0.392, 0.038, 0.033, 0.022, GOLD);
  root.add(body.finish());
  const head = new T.Group();
  head.position.y = 1.025;
  root.add(head);
  const face = paintedGeometry();
  oval(face, 0, 0, 0, 0.51, 0.447, 0.343, FEATHER, 0, detail);
  for (const s of [-1, 1]) {
    plume(face, s * 0.31, 0.205, -0.035, 0.316, s, 0x905636);
    plume(face, s * 0.33, 0.236, 0.016, 0.242, s, 0xe69c5e);
    oval(face, s * 0.21, 0.005, 0.156, 0.27, 0.291, 0.181, DOWN, s * 0.23, detail);
    oval(face, s * 0.177, 0.014, 0.229, 0.242, 0.246, 0.15, MASK, -s * 0.17, detail);
    oval(face, s * 0.276, -0.117, 0.329, 0.073, 0.033, 0.022, 0xe9a180, -s * 0.19);
    oval(face, s * 0.203, 0.175, 0.331, 0.161, 0.038, 0.035, 0x984f35, -s * 0.12);
  }
  const beak = new T.Shape();
  beak.moveTo(-0.101, 0.036);
  beak.quadraticCurveTo(0, 0.116, 0.101, 0.036);
  beak.quadraticCurveTo(0.06, -0.049, 0, -0.115);
  beak.quadraticCurveTo(-0.077, -0.047, -0.101, 0.036);
  silhouette(face, beak, 0, -0.045, 0.324, 0xdd8d37, 0.069);
  face.beam([0, 0.012, 0.399], [0.045, -0.045, 0.407], 0.014, 0xffcf75, 0.004);
  // Soft cap with a brass pin and a single feather above the swept ear tufts.
  oval(face, -0.04, 0.322, -0.05, 0.308, 0.098, 0.245, INDIGO, -0.1, detail);
  oval(face, -0.118, 0.386, -0.074, 0.257, 0.119, 0.204, 0x587c82, -0.18, detail);
  plume(face, -0.215, 0.392, -0.036, 0.189, -1, GOLD);
  oval(face, -0.212, 0.326, 0.121, 0.046, 0.045, 0.027, HONEY);
  head.add(face.finish());
  const gaze = new T.Group();
  gaze.position.set(0, 0.059, 0.357);
  head.add(gaze);
  const eyes = paintedGeometry();
  for (const sign of [-1, 1]) {
    oval(eyes, sign * 0.187, 0, 0, 0.108, 0.119, 0.023, 0xedb85f);
    oval(eyes, sign * 0.187 + 0.01, 0.004, 0.019, 0.06, 0.079, 0.025, 0x383346);
    oval(eyes, sign * 0.187 - 0.012, 0.037, 0.044, 0.023, 0.028, 0.01, 0xfff9db);
  }
  gaze.add(eyes.finish());
  const specs = paintedGeometry();
  for (const sign of [-1, 1]) {
    ring(specs, sign * 0.187, 0.055, 0.379, 0.149, 0.015, 0x765548, 1, 1.035);
    ring(specs, sign * 0.187, 0.061, 0.392, 0.149, 0.01, GOLD, 1, 1.035);
    specs.beam([sign * 0.337, 0.082, 0.382], [sign * 0.427, 0.125, 0.188], 0.016, 0xbb854c);
  }
  specs.beam([-0.04, 0.071, 0.39], [0.04, 0.071, 0.39], 0.017, GOLD);
  head.add(specs.finish());
  const wings = [-1, 1].map((sign) => {
    const pivot = new T.Group();
    pivot.position.set(sign * 0.327, 0.73, 0.044);
    const art = paintedGeometry();
    oval(art, sign * 0.059, -0.151, 0, 0.144, 0.218, 0.135, 0x976049, sign * 0.21, detail);
    for (let j = 0; j < 3; j++)
      oval(
        art,
        sign * (0.034 + j * 0.052),
        -0.251 + j * 0.035,
        0.068,
        0.062,
        0.187,
        0.074,
        [0xd48b57, 0xbd724a, 0xa56548][j],
        sign * (0.2 + j * 0.1),
        detail,
      );
    pivot.add(art.finish());
    root.add(pivot);
    return pivot;
  });
  return { root, head, gaze, wings };
}

export function makeGhost(low: boolean) {
  const root = new T.Group();
  root.name = "library-ghost";
  const air = paintedGeometry();
  // A droplet with a scalloped trailing hem and a turned-up page corner.
  const hem = new T.Shape();
  hem.moveTo(-0.264, -0.15);
  hem.bezierCurveTo(-0.32, 0.04, -0.29, 0.331, -0.056, 0.363);
  hem.bezierCurveTo(0.135, 0.395, 0.247, 0.255, 0.255, 0.095);
  hem.bezierCurveTo(0.278, -0.162, 0.352, -0.231, 0.445, -0.163);
  hem.bezierCurveTo(0.39, -0.342, 0.22, -0.375, 0.112, -0.25);
  hem.quadraticCurveTo(0.05, -0.393, -0.044, -0.274);
  hem.quadraticCurveTo(-0.177, -0.43, -0.209, -0.267);
  hem.closePath();
  const geo = new T.ExtrudeGeometry(hem, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSize: 0.047,
    bevelThickness: 0.05,
    bevelSegments: 2,
    curveSegments: low ? 7 : 12,
  });
  air.piece(geo, 0xb9c3e7, 0, 0, -0.108);
  plume(air, 0.02, 0.278, -0.008, 0.16, 1, 0xc9d9ec);
  for (const sign of [-1, 1]) {
    oval(air, sign * 0.093, 0.088, 0.089, 0.033, 0.054, 0.02, 0x424163, sign * 0.09);
    oval(air, sign * 0.159, 0.004, 0.077, 0.044, 0.019, 0.012, 0xb791c2);
  }
  oval(air, 0.008, -0.014, 0.098, 0.032, 0.034, 0.012, 0x756081);
  star(air, -0.096, 0.237, 0.081, 0.038, CREAM);
  root.add(air.finish());
  const arms = [-1, 1].map((sign) => {
    const arm = paintedGeometry();
    oval(arm, sign * 0.087, 0, 0, 0.116, 0.06, 0.053, 0xb3c2e5, sign * 0.35);
    const m = arm.finish();
    m.position.set(sign * 0.231, 0.028, -0.012);
    root.add(m);
    return m;
  });
  return { root, arms };
}

const COBALT = [0x446782, 0x347b74, 0xb25d55];
export function makeBook(shelf: number) {
  const art = paintedGeometry(),
    color = COBALT[shelf];
  art.box(0, 0, -0.021, 0.46, 0.69, 0.128, 0xe6c39a);
  art.box(0, 0, -0.102, 0.51, 0.74, 0.042, color);
  art.box(0, 0, 0.075, 0.51, 0.74, 0.047, color);
  art.box(-0.231, 0, 0, 0.07, 0.739, 0.202, color);
  for (const x of [-0.183, 0.205]) art.box(x, 0, 0.103, 0.017, 0.642, 0.013, HONEY);
  for (const y of [-0.316, 0.316]) art.box(0.012, y, 0.104, 0.383, 0.018, 0.013, GOLD);
  for (const y of [-0.244, 0.235]) art.box(-0.235, y, 0.004, 0.079, 0.039, 0.202, GOLD);
  if (shelf === 0) {
    ring(art, 0.012, 0.019, 0.112, 0.102, 0.015, GOLD);
    star(art, 0.011, 0.021, 0.134, 0.139, CREAM, 4);
  } else if (shelf === 1) {
    const leaf = new T.Shape();
    leaf.moveTo(-0.075, -0.11);
    leaf.bezierCurveTo(-0.13, 0.02, -0.025, 0.11, 0.107, 0.135);
    leaf.bezierCurveTo(0.112, 0.016, 0.045, -0.088, -0.075, -0.11);
    silhouette(art, leaf, 0, 0.02, 0.119, 0xc6dc94);
    art.beam([-0.069, -0.063, 0.155], [0.07, 0.115, 0.155], 0.01, GOLD);
  } else {
    for (let i = 0; i < 5; i++)
      oval(art, (i - 2) * 0.04, 0.045 - Math.abs(i - 2) * 0.009, 0.132, 0.037, 0.105, 0.019, CREAM, -(i - 2) * 0.27);
    oval(art, 0, -0.046, 0.139, 0.058, 0.034, 0.019, GOLD);
  }
  art.box(0.114, -0.365, -0.016, 0.05, 0.105, 0.034, 0xd59658);
  return art.finish();
}
export function makeStamp() {
  const art = paintedGeometry();
  drum(art, 0, 0.023, 0, 0.127, 0.131, 0.047, 0xb07c48, 12);
  drum(art, 0, 0.079, 0, 0.109, 0.133, 0.067, GOLD, 12);
  drum(art, 0, 0.154, 0, 0.05, 0.083, 0.101, 0x7b5346, 12);
  oval(art, 0, 0.231, 0, 0.097, 0.102, 0.092, 0xb9654f);
  const m = art.finish();
  m.name = "library-stamp";
  return m;
}
export function makeArchive(index: number) {
  const ink = paintedGeometry();
  ink.box(0, 0, 0, 0.128, 0.28 + (index % 3) * 0.025, 0.086, COBALT[index % 3]);
  for (const offset of [-0.088, 0.084]) ink.box(0, offset, 0.047, 0.11, 0.021, 0.015, HONEY);
  star(ink, 0, 0.006, 0.056, 0.029, CREAM);
  return ink.finish();
}
export function makeWard() {
  const art = paintedGeometry(),
    shape = new T.Shape();
  shape.moveTo(0, 0.316);
  shape.quadraticCurveTo(0.103, 0.223, 0.247, 0.22);
  shape.quadraticCurveTo(0.26, -0.117, 0, -0.313);
  shape.quadraticCurveTo(-0.26, -0.117, -0.247, 0.22);
  shape.quadraticCurveTo(-0.103, 0.223, 0, 0.316);
  shape.closePath();
  silhouette(art, shape, 0, 0, 0.003, 0xffd883, 0.028);
  const inner = new T.Shape(shape.getPoints(14).map((p) => p.multiplyScalar(0.79)));
  silhouette(art, inner, 0, 0, 0.044, 0x559f9c, 0.02);
  star(art, 0, 0.028, 0.074, 0.119, 0xfff2ba);
  for (const side of [-1, 1]) star(art, side * 0.312, 0.112, 0.09, 0.053, 0xabeee1);
  return art.finish(true);
}
