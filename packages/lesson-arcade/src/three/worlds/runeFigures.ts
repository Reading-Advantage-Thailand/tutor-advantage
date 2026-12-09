import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { BRASS, INK, border, drum, facet, gem, plate, spark, stone, type Art, type XY } from "./runeArt";
import { RUNE_CASTER, RUNE_GOLEM } from "./runeLayout";

const AMETHYST = 0x69668c,
  LIGHT = 0xaaa8bc,
  DEEP = 0x43405e,
  JOINT = 0x353349,
  PEARL = 0xd8cbcc;
function armor(
  a: Art,
  x: number,
  y: number,
  z: number,
  points: readonly XY[],
  crest: XY,
  h: number,
  colors: readonly number[],
) {
  plate(a, x, y, z - 0.056, points, 0.061, DEEP);
  facet(a, x, y, z + 0.006, points, crest, h, colors);
}
function head() {
  const root = new T.Group(),
    base = paintedGeometry(),
    face = paintedGeometry(),
    glow = paintedGeometry(),
    eyeArt = paintedGeometry(),
    browArt = paintedGeometry();
  root.name = "rune-golem-head";
  base.piece(new T.IcosahedronGeometry(1, 0).scale(0.565, 0.475, 0.37), AMETHYST, 0, 0.07, 0.04);
  const mask: XY[] = [
    [-0.53, 0.28],
    [-0.28, 0.425],
    [0, 0.4],
    [0.34, 0.435],
    [0.51, 0.23],
    [0.44, -0.07],
    [0.25, -0.32],
    [0, -0.382],
    [-0.27, -0.285],
    [-0.47, -0.09],
  ];
  armor(base, 0, 0, 0.16, mask, [-0.074, 0.1], 0.154, [
    LIGHT,
    0xd2cbd0,
    PEARL,
    0xb7abcb,
    0xa4a1b9,
    0x9086a4,
    0x807c99,
    0xb0a5b6,
    0xa49cb3,
    0xc9c3cc,
  ]);
  for (const sign of [-1, 1]) {
    const sx = (v: number) => sign * v;
    // Two jointed tines form the forked crown; their tips lean toward the center.
    const horn = [
      [sx(0.39), 0.245, -0.015],
      [sx(0.565), 0.405, -0.018],
      [sx(0.65), 0.655, -0.04],
      [sx(0.615), 0.852, -0.047],
    ];
    for (let i = 0; i < 3; i++)
      base.beam(
        horn[i],
        horn[i + 1],
        [0.14, 0.11, 0.066][i],
        [0x8a7481, 0xe4bd83, 0xffe3a1][i],
        [0.126, 0.066, 0.006][i],
        5,
      );
    base.beam([sx(0.58), 0.453, -0.029], [sx(0.455), 0.654, -0.04], 0.057, 0xe8c894, 0.009, 5);
    gem(base, sx(0.45), 0.288, 0.095, 0.145, 0.172, 0.095, BRASS, sign * 0.47);
    gem(glow, sx(0.45), 0.304, 0.167, 0.074, 0.098, 0.026, 0x80ccca, sign * 0.47);
    const cheek: XY[] = [
      [sx(0.49), 0.14],
      [sx(0.31), 0.068],
      [sx(0.145), -0.065],
      [sx(0.22), -0.24],
      [sx(0.42), -0.139],
    ];
    armor(face, 0, 0, 0.258, cheek, [sx(0.35), -0.023], 0.069, [0xbbadbd, 0xd8d0ce, 0xab99af, 0x988da8, 0xb8abc0]);
    const eye: XY[] = [
      [sx(0.09), 0.108],
      [sx(0.14), 0.185],
      [sx(0.374), 0.202],
      [sx(0.342), 0.075],
      [sx(0.176), 0.043],
    ];
    plate(base, 0, 0, 0.319, eye, 0.034, 0x31304c);
    facet(
      eyeArt,
      0,
      0,
      0.358,
      eye.map(([x, y]) => [x * 0.92 + sx(0.015), (y - 0.124) * 0.67 + 0.124]),
      [sx(0.219), 0.125],
      0.014,
      [0xffda70, 0xffe9a5],
    );
    gem(eyeArt, sx(0.211) - 0.023, 0.123, 0.392, 0.024, 0.047, 0.008, 0x483b57);
    gem(eyeArt, sx(0.211) - 0.031, 0.142, 0.404, 0.009, 0.012, 0.003, 0xffffdc);
    const brow: XY[] = [
      [sx(0.061), 0.178],
      [sx(0.131), 0.286],
      [sx(0.393), 0.304],
      [sx(0.457), 0.27],
      [sx(0.324), 0.208],
      [sx(0.13), 0.157],
    ];
    armor(browArt, 0, 0, 0.308, brow, [sx(0.267), 0.238], 0.066, [0x898199, 0xdacacd, 0xbcb2c3, 0xa495ac, 0x9b8ca6]);
  }
  const nose: XY[] = [
    [-0.065, 0.165],
    [0.055, 0.165],
    [0.089, -0.026],
    [-0.005, -0.094],
    [-0.093, -0.019],
  ];
  facet(face, 0, 0, 0.343, nose, [-0.005, 0.035], 0.1, [0xcdbac2, 0x847e9c, 0xa199b0]);
  const mouth: XY[] = [
    [-0.17, -0.142],
    [-0.036, -0.172],
    [0.116, -0.145],
    [0.154, -0.16],
    [-0.035, -0.213],
    [-0.15, -0.185],
  ];
  plate(face, 0, 0, 0.307, mouth, 0.013, 0x4b415e);
  gem(base, 0, 0.365, 0.212, 0.139, 0.189, 0.107, BRASS);
  gem(glow, 0, 0.372, 0.276, 0.087, 0.127, 0.065, 0xa7ded1);
  const eyes = eyeArt.finish(true),
    brows = browArt.finish();
  eyes.name = "rune-golem-eyes";
  root.add(base.finish(), face.finish(), glow.finish(true), eyes, brows);
  return { root, eyes, brows };
}
function arm(sign: number) {
  const root = new T.Group(),
    structure = paintedGeometry(),
    plating = paintedGeometry(),
    light = paintedGeometry();
  root.name = sign < 0 ? "rune-throwing-arm" : "rune-off-arm";
  root.position.set(sign * 0.63, 1.56, 0.035);
  stone(structure, 0, 0, 0, 0.266, 0.265, 0.245, JOINT);
  structure.beam([0, -0.09, 0], [sign * 0.093, -0.47, 0.039], 0.151, DEEP, 0.151, 6);
  drum(structure, sign * 0.065, -0.34, 0.05, 0.18, 0.16, 0.093, 0xaf8d7d, 8);
  const shield: XY[] = [
    [-0.25, 0.11],
    [-0.12, 0.27],
    [0.12, 0.25],
    [0.257, 0.083],
    [0.229, -0.14],
    [0.043, -0.21],
    [-0.196, -0.13],
  ];
  armor(
    plating,
    0,
    0,
    0.124,
    shield,
    [sign * 0.069, 0.066],
    0.14,
    [0x8b89ad, 0xbcafc3, 0xd4c5c6, 0x9591b0, 0x7a7799, 0x706c91, 0xaaa1b6],
  );
  border(plating, 0, -0.013, 0.13, shield.slice(2, 6), 0.024, BRASS, false);
  gem(light, 0, 0.01, 0.279, 0.047, 0.09, 0.027, 0xe9c992);
  stone(structure, sign * 0.08, -0.549, 0.116, 0.259, 0.303, 0.257, AMETHYST, sign * 0.22);
  const knuckles: XY[] = [
    [-0.22, 0.073],
    [-0.13, 0.184],
    [0.177, 0.167],
    [0.231, 0.04],
    [0.117, -0.155],
    [-0.123, -0.203],
    [-0.226, -0.068],
  ];
  armor(structure, sign * 0.077, -0.59, 0.257, knuckles, [0.014, 0.016], 0.094, [
    LIGHT,
    0xc0b9c6,
    0xb2a8bc,
    0x9287a1,
    0x78758f,
    0x8c829b,
  ]);
  for (let n = 0; n < 3; n++)
    gem(structure, sign * 0.077 + (n - 1) * 0.094, -0.682, 0.342, 0.046, 0.067, 0.032, 0x82758f, sign * 0.15);
  root.add(structure.finish(), light.finish(true));
  const plateMesh = plating.finish();
  root.add(plateMesh);
  return { root, plate: plateMesh };
}
export function makeRuneGolem() {
  const root = new T.Group(),
    upper = new T.Group(),
    base = paintedGeometry(),
    torso = paintedGeometry();
  root.name = "rune-golem";
  root.position.set(RUNE_GOLEM.x, RUNE_GOLEM.y, RUNE_GOLEM.z);
  upper.name = "rune-golem-torso";
  for (const sign of [-1, 1]) {
    stone(base, sign * 0.34, 0.16, 0.086, 0.299, 0.168, 0.349, DEEP);
    const foot: XY[] = [
      [-0.25, -0.06],
      [-0.21, 0.096],
      [0.08, 0.146],
      [0.223, 0.089],
      [0.244, -0.053],
    ];
    armor(base, sign * 0.34, 0.104, 0.356, foot, [sign * 0.054, 0.04], 0.065, [0x9291ab, 0xb3a8bb, 0x9991a9, 0x807a99]);
    stone(base, sign * 0.31, 0.55, 0, 0.189, 0.331, 0.206, AMETHYST, sign * -0.2);
    drum(base, sign * 0.31, 0.405, 0.006, 0.178, 0.213, 0.088, BRASS, 7);
    gem(base, sign * 0.33, 0.562, 0.147, 0.179, 0.209, 0.1, LIGHT, sign * 0.13);
  }
  stone(torso, 0, 0.88, -0.025, 0.426, 0.315, 0.273, DEEP);
  drum(torso, 0, 0.887, 0, 0.418, 0.354, 0.118, 0xa58c83, 8);
  stone(torso, 0, 1.28, 0, 0.625, 0.456, 0.341, AMETHYST);
  const chest: XY[] = [
    [-0.51, 0.26],
    [-0.184, 0.347],
    [0.177, 0.347],
    [0.534, 0.244],
    [0.465, -0.096],
    [0.243, -0.282],
    [0, -0.389],
    [-0.251, -0.265],
    [-0.463, -0.108],
  ];
  armor(torso, 0, 1.27, 0.195, chest, [-0.13, 0.107], 0.132, [
    LIGHT,
    PEARL,
    0xc3bcc8,
    0xa69bb3,
    0x9284a2,
    0xa395ab,
    0x847f9d,
    0x9c96ac,
    0xb3a9b9,
  ]);
  const socket: XY[] = [
    [-0.23, 0.083],
    [-0.14, 0.222],
    [0.101, 0.24],
    [0.229, 0.078],
    [0.159, -0.161],
    [-0.03, -0.254],
    [-0.18, -0.148],
  ];
  plate(torso, 0, 1.34, 0.315, socket, 0.037, 0x393851);
  border(torso, 0, 1.34, 0.359, socket, 0.021, BRASS);
  const coreArt = paintedGeometry();
  gem(coreArt, 0, 0, 0, 0.169, 0.221, 0.112, 0x58d1cc);
  gem(coreArt, -0.025, 0.015, 0.066, 0.087, 0.136, 0.061, 0xbbf7dd);
  spark(coreArt, -0.062, 0.077, 0.127, 0.061, 0xffffda);
  const core = coreArt.finish(true);
  core.position.set(0, 1.34, 0.415);
  core.name = "rune-core";
  const neck = paintedGeometry();
  drum(neck, 0, 1.63, 0, 0.247, 0.274, 0.22, 0x55516b, 8);
  const face = head();
  face.root.position.set(0, 1.92, 0.023);
  const arms = [arm(-1), arm(1)];
  const sash = paintedGeometry(),
    sashPts: XY[] = [
      [-0.211, 0.013],
      [0.22, 0.018],
      [0.147, -0.327],
      [-0.021, -0.472],
      [-0.175, -0.333],
    ];
  plate(sash, 0, 0.87, 0.233, sashPts, 0.06, 0x4b5877);
  border(sash, 0, 0.87, 0.3, sashPts, 0.016, 0xb19978);
  gem(sash, 0, 0.662, 0.306, 0.066, 0.105, 0.013, 0xe3b97e);
  const sashPlate = sash.finish();
  const plates = [arms[1].plate, sashPlate, arms[0].plate];
  plates.forEach((p, i) => (p.name = "rune-plate-" + i));
  const cracks = Array.from({ length: 3 }, (_, i) => {
    const a = paintedGeometry(),
      x = i === 1 ? 0.075 : i === 2 ? -0.14 : 0.13,
      sign = i === 2 ? -1 : 1;
    const points: XY[] = [
      [x, 1.42],
      [x + sign * 0.124, 1.51],
      [x + sign * 0.095, 1.6],
      [x + sign * 0.243, 1.575],
    ];
    const dy = i === 1 ? -0.31 : 0;
    const onFace = i === 1;
    const scar: XY[] = onFace
      ? [
          [0.36, 0.25],
          [0.415, 0.112],
          [0.328, 0.021],
          [0.354, -0.076],
          [0.218, -0.12],
        ]
      : points;
    const y = onFace ? 0 : dy,
      z = onFace ? 0.387 : 0.373;
    border(a, 0, y, z, scar, 0.025, 0x48374c, false);
    border(a, 0, y, z + 0.015, scar, 0.012, i === 2 ? 0xffc78b : 0xf6b991, false);
    const mesh = a.finish(true);
    mesh.name = "rune-crack-" + i;
    (onFace ? face.root : upper).add(mesh);
    return mesh;
  });
  const rubble = Array.from({ length: 3 }, (_, i) => {
    const a = paintedGeometry(),
      side = i % 2 === 0 ? 1 : -1,
      x = side * (0.63 + i * 0.065),
      z = 0.26 + (i % 2) * 0.18;
    stone(a, x, 0.066, z, 0.121, 0.049, 0.11, i % 2 ? 0xa695ba : 0x817b9b, 0.37);
    gem(a, x - side * 0.16, 0.055, z + 0.081, 0.082, 0.042, 0.065, 0xc3a284, 0.74);
    const mesh = a.finish();
    mesh.name = "rune-rubble-" + i;
    root.add(mesh);
    return mesh;
  });
  upper.add(torso.finish(), neck.finish(), sashPlate, core, face.root, ...arms.map((a) => a.root));
  root.add(base.finish(), upper);
  return {
    root,
    upper,
    head: face.root,
    eyes: face.eyes,
    brows: face.brows,
    arms: arms.map((a) => a.root),
    plates,
    cracks,
    rubble,
    core,
  };
}

function pad(index: number) {
  const root = new T.Group(),
    art = paintedGeometry(),
    glow = paintedGeometry(),
    cool = index === 0;
  root.name = "rune-pad-" + index;
  const pts: XY[] = cool
    ? [
        [0, 0.207],
        [0.151, 0.016],
        [0.068, -0.145],
        [0, -0.203],
        [-0.139, -0.052],
        [-0.13, 0.056],
      ]
    : [
        [-0.138, 0.0],
        [-0.069, 0.096],
        [-0.048, 0.225],
        [0.06, 0.129],
        [0.151, -0.006],
        [0.108, -0.145],
        [-0.016, -0.193],
        [-0.141, -0.092],
      ];
  plate(art, 0, 0, -0.038, pts, 0.069, 0x574f69);
  facet(
    glow,
    0,
    0,
    0.032,
    pts,
    [-0.034, 0.013],
    0.069,
    cool ? [0x72c9d3, 0x9beae4, 0x4b9db3, 0x5baabf] : [0xffbb6b, 0xffdc8d, 0xc98b55, 0xf7ae60],
  );
  if (cool)
    border(
      glow,
      0,
      0,
      0.109,
      [
        [0, 0.114],
        [0.072, 0.008],
        [0, -0.11],
        [-0.071, 0.006],
      ],
      0.013,
      0xe6ffef,
    );
  else spark(glow, -0.01, -0.028, 0.105, 0.078, 0xffefbd);
  root.add(art.finish(), glow.finish(true));
  return root;
}
export function makeRuneCaster() {
  const root = new T.Group(),
    body = new T.Group();
  root.name = "rune-caster";
  root.position.set(RUNE_CASTER.x, RUNE_CASTER.y, RUNE_CASTER.z);
  const art = paintedGeometry(),
    glow = paintedGeometry();
  art.piece(new T.CylinderGeometry(0.62, 0.82, 0.18, 8).scale(1.26, 1, 0.7), INK, 0, 0.09, 0);
  art.piece(new T.CylinderGeometry(0.687, 0.659, 0.064, 8).scale(1.26, 1, 0.7), BRASS, 0, 0.198, 0);
  art.piece(new T.CylinderGeometry(0.5, 0.61, 0.24, 8).scale(1.26, 1, 0.7), 0x64617e, 0, 0.334, 0);
  art.piece(new T.CylinderGeometry(0.735, 0.52, 0.19, 8).scale(1.25, 1, 0.7), 0x827e97, 0, 0.545, 0);
  art.piece(new T.CylinderGeometry(0.74, 0.735, 0.046, 8).scale(1.25, 1, 0.7), 0xd7b188, 0, 0.657, 0);
  art.piece(new T.CylinderGeometry(0.703, 0.72, 0.045, 8).scale(1.25, 1, 0.7), 0x454761, 0, 0.697, 0);
  // The banner and three heart windows make the near lectern read as the player's side.
  const banner: XY[] = [
    [-0.35, 0.109],
    [0.35, 0.109],
    [0.31, -0.15],
    [0, -0.246],
    [-0.31, -0.15],
  ];
  plate(art, 0, 0.42, 0.416, banner, 0.038, 0x375d71);
  border(art, 0, 0.42, 0.463, banner, 0.016, 0xb4a383);
  const crest: XY[] = [
    [0, -0.089],
    [-0.087, -0.012],
    [-0.083, 0.049],
    [-0.05, 0.076],
    [-0.018, 0.074],
    [0, 0.046],
    [0.036, 0.076],
    [0.071, 0.07],
    [0.091, 0.032],
    [0.071, -0.018],
  ];
  const hearts = Array.from({ length: 3 }, (_, i) => {
    plate(art, (i - 1) * 0.194, 0.412, 0.469, crest, 0.01, 0x26394c);
    const a = paintedGeometry();
    facet(a, 0, 0, 0, crest, [0, 0.014], 0.015, [0xff9c99, 0xf17e91, 0xffb2a0]);
    const mesh = a.finish(true);
    mesh.position.set((i - 1) * 0.194, 0.412, 0.485);
    mesh.name = "rune-heart-" + i;
    body.add(mesh);
    return mesh;
  });
  for (const s of [-1, 1]) {
    gem(art, s * 0.706, 0.56, 0.157, 0.087, 0.103, 0.056, BRASS, s * 0.25);
    gem(glow, s * 0.706, 0.566, 0.19, 0.041, 0.063, 0.027, 0xeddbb0);
  }
  const pads = [pad(0), pad(1)],
    padRoot = new T.Group();
  padRoot.name = "rune-pads";
  padRoot.add(...pads);
  body.add(art.finish(), glow.finish(true), padRoot);
  root.add(body);
  return { root, body, hearts, pads };
}
