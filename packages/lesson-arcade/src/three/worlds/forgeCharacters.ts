import * as THREE from "three";
import {
  makeContactShadow,
  makeSoftGlowDisc,
  organicLathe,
  paintEllipsoidFeature,
  roundedRectShape,
  sculptBatch,
  type SculptBatch,
  type Vec3,
} from "./forgeSculpt";

const SKIN = 0xffd5b0;
const SKIN_WARM = 0xedb38c;
const HAIR_MAIN = 0x804a29;
const HAIR_LIGHT = 0xab673b;
const HAIR_SHADE = 0x57301b;
const TUNIC = 0x398c6b;
const TUNIC_DEEP = 0x26654d;
const TUNIC_CUFF = 0x76b395;
const PANTS = 0x345e48;
const APRON = 0xb06c3e;
const APRON_LIGHT = 0xc9824f;
const APRON_SHADE = 0x824c28;
const LEATHER_DARK = 0x5d3924;
const BOOT_MAIN = 0x7a4c30;
const BOOT_CUFF = 0xaf784d;
const SOLE = 0x3c2519;
const BRASS = 0xe6b555;
const GOLD = 0xffda6e;
const GOGGLE_GLASS = 0xa2f0e6;
const JADE_GLOW = 0x72f7cb;
const WOOD = 0x865637;
const EYE_DARK = 0x321a11;
const IRIS = 0x744123;
const BLUSH = 0xf5998c;
const MOUTH_DARK = 0x8c3834;
const TONGUE = 0xf0827a;

const FLAME_CORE = 0xfff5a8;
const FLAME_GOLD = 0xffcb4e;
const FLAME_MID = 0xff8d29;
const FLAME_TIP = 0xee5422;
const WING_PARCHMENT = 0xe3c295;
const WING_SHADE = 0xba9164;

/** Paint adorable storybook anime eyes, brows, rosy cheeks, and joyful open smile onto head. */
function paintApprenticeFace(ink: SculptBatch, low: boolean) {
  const headCenter: Vec3 = [0, 1.32, 0.02];
  const headRadii: Vec3 = [0.245, 0.252, 0.238];
  const seg = low ? 6 : 10;

  for (const side of [-1, 1] as const) {
    // Expressive curved eyebrows positioned cleanly below the bangs!
    paintEllipsoidFeature(
      ink,
      (p) => {
        p.moveTo(0.044, 0.072);
        p.quadraticCurveTo(0.094, 0.096, 0.144, 0.068);
        p.quadraticCurveTo(0.095, 0.082, 0.048, 0.06);
        p.closePath();
      },
      HAIR_SHADE,
      headCenter,
      headRadii,
      0.008,
      side,
      seg,
    );

    // Rosy oval cheek blush (cleanly lifted above cheek contour with zero clipping)
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.128, -0.054, 0.036, 0.018, 0, Math.PI * 2, false, 0),
      BLUSH,
      headCenter,
      headRadii,
      0.011,
      side,
      seg,
    );

    // Upper lash & glossy eye contour
    paintEllipsoidFeature(
      ink,
      (p) => {
        p.moveTo(0.04, 0.012);
        p.quadraticCurveTo(0.092, 0.068, 0.148, 0.016);
        p.quadraticCurveTo(0.148, -0.044, 0.094, -0.045);
        p.quadraticCurveTo(0.042, -0.042, 0.04, 0.012);
        p.closePath();
      },
      EYE_DARK,
      headCenter,
      headRadii,
      0.009,
      side,
      seg,
    );

    // Crisp creamy white sclera
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.093, 0.002, 0.046, 0.042, 0, Math.PI * 2, false, 0),
      0xfffdf5,
      headCenter,
      headRadii,
      0.011,
      side,
      seg,
    );

    // Warm chestnut iris
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.091, 0.001, 0.035, 0.039, 0, Math.PI * 2, false, 0),
      IRIS,
      headCenter,
      headRadii,
      0.013,
      side,
      seg,
    );

    // Deep glossy pupil
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.091, 0.003, 0.021, 0.025, 0, Math.PI * 2, false, 0),
      EYE_DARK,
      headCenter,
      headRadii,
      0.015,
      side,
      seg,
    );

    // Primary bright white upper catchlight
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.078, 0.02, 0.013, 0.013, 0, Math.PI * 2, false, 0),
      0xffffff,
      headCenter,
      headRadii,
      0.017,
      side,
      seg,
    );

    // Secondary tiny warm amber catchlight
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.105, -0.015, 0.007, 0.006, 0, Math.PI * 2, false, 0),
      0xffe3a3,
      headCenter,
      headRadii,
      0.017,
      side,
      seg,
    );
  }

  // Cheerful open anime smile (warm, joyful, matching actor.webp!)
  paintEllipsoidFeature(
    ink,
    (p) => {
      p.moveTo(-0.062, -0.088);
      p.quadraticCurveTo(0, -0.078, 0.062, -0.088);
      p.quadraticCurveTo(0.048, -0.15, 0, -0.152);
      p.quadraticCurveTo(-0.048, -0.15, -0.062, -0.088);
      p.closePath();
    },
    MOUTH_DARK,
    headCenter,
    headRadii,
    0.009,
    1,
    seg,
  );
  paintEllipsoidFeature(
    ink,
    (p) => {
      p.moveTo(-0.04, -0.126);
      p.quadraticCurveTo(0, -0.11, 0.04, -0.126);
      p.quadraticCurveTo(0.024, -0.148, 0, -0.149);
      p.quadraticCurveTo(-0.024, -0.148, -0.04, -0.126);
      p.closePath();
    },
    TONGUE,
    headCenter,
    headRadii,
    0.011,
    1,
    seg,
  );
}

/** Sculpt layered messy brown anime hair locks framing forehead, cheeks, and back of head. */
function sculptApprenticeHair(organic: SculptBatch, low: boolean) {
  const seg = low ? 12 : 20;
  const tSeg = low ? 6 : 9;
  const rSeg = low ? 5 : 7;

  // Smooth hair crown & back volume
  organic.gradient(
    new THREE.SphereGeometry(0.268, seg, Math.round(seg * 0.75)).scale(1.06, 1.0, 1.04),
    HAIR_SHADE,
    HAIR_MAIN,
    -0.25,
    0.25,
    0,
    1.38,
    -0.025,
  );

  // Layered messy front bangs lifted cleanly above eyebrows (NO tips poking between eyes!)
  const frontLocks: Array<{ pts: Vec3[]; rad: number[]; col: number; tip: number }> = [
    // Center playful swept bang hovering cleanly above brow bridge
    {
      pts: [
        [-0.01, 1.54, 0.16],
        [0.015, 1.47, 0.24],
        [0.035, 1.405, 0.252],
      ],
      rad: [0.046, 0.042, 0.009],
      col: HAIR_LIGHT,
      tip: HAIR_MAIN,
    },
    // Left inner bang curving gently left above left brow
    {
      pts: [
        [-0.075, 1.54, 0.15],
        [-0.115, 1.465, 0.228],
        [-0.135, 1.402, 0.236],
      ],
      rad: [0.044, 0.038, 0.008],
      col: HAIR_MAIN,
      tip: HAIR_SHADE,
    },
    // Right inner bang curving gently right above right brow
    {
      pts: [
        [0.095, 1.53, 0.15],
        [0.145, 1.46, 0.215],
        [0.165, 1.4, 0.215],
      ],
      rad: [0.044, 0.038, 0.008],
      col: HAIR_LIGHT,
      tip: HAIR_MAIN,
    },
    // Left cheek-framing sideburn
    {
      pts: [
        [-0.18, 1.46, 0.08],
        [-0.255, 1.34, 0.1],
        [-0.245, 1.2, 0.115],
      ],
      rad: [0.052, 0.044, 0.009],
      col: HAIR_MAIN,
      tip: HAIR_SHADE,
    },
    // Right cheek-framing sideburn
    {
      pts: [
        [0.18, 1.46, 0.08],
        [0.255, 1.34, 0.1],
        [0.245, 1.21, 0.11],
      ],
      rad: [0.052, 0.044, 0.009],
      col: HAIR_MAIN,
      tip: HAIR_SHADE,
    },
    // Flared left spiky-soft ear tufts
    {
      pts: [
        [-0.2, 1.45, -0.02],
        [-0.31, 1.39, -0.02],
        [-0.36, 1.32, 0.01],
      ],
      rad: [0.054, 0.042, 0.009],
      col: HAIR_MAIN,
      tip: HAIR_LIGHT,
    },
    {
      pts: [
        [-0.19, 1.34, -0.07],
        [-0.29, 1.25, -0.07],
        [-0.32, 1.16, -0.03],
      ],
      rad: [0.05, 0.038, 0.009],
      col: HAIR_SHADE,
      tip: HAIR_MAIN,
    },
    // Flared right tufts
    {
      pts: [
        [0.2, 1.45, -0.02],
        [0.31, 1.39, -0.02],
        [0.35, 1.32, 0.01],
      ],
      rad: [0.054, 0.042, 0.009],
      col: HAIR_MAIN,
      tip: HAIR_LIGHT,
    },
    {
      pts: [
        [0.19, 1.34, -0.07],
        [0.29, 1.25, -0.07],
        [0.31, 1.17, -0.03],
      ],
      rad: [0.05, 0.038, 0.009],
      col: HAIR_SHADE,
      tip: HAIR_MAIN,
    },
    // Playful crown cowlicks / ahoge tufts above goggles
    {
      pts: [
        [-0.12, 1.57, -0.02],
        [-0.22, 1.64, -0.03],
        [-0.28, 1.67, -0.01],
      ],
      rad: [0.048, 0.036, 0.008],
      col: HAIR_LIGHT,
      tip: HAIR_MAIN,
    },
    {
      pts: [
        [0.06, 1.59, -0.01],
        [0.14, 1.66, -0.02],
        [0.21, 1.68, 0.0],
      ],
      rad: [0.05, 0.038, 0.008],
      col: HAIR_LIGHT,
      tip: HAIR_MAIN,
    },
    {
      pts: [
        [-0.02, 1.6, -0.04],
        [-0.05, 1.68, -0.05],
        [-0.09, 1.72, -0.03],
      ],
      rad: [0.045, 0.032, 0.007],
      col: HAIR_LIGHT,
      tip: HAIR_MAIN,
    },
  ];

  for (const lock of frontLocks) {
    organic.taperedCurve(lock.pts, lock.rad, lock.col, tSeg, rSeg, 0.72, lock.tip);
  }

  if (!low) {
    for (const bx of [-0.14, -0.04, 0.06, 0.15]) {
      organic.taperedCurve(
        [
          [bx, 1.32, -0.21],
          [bx * 1.12, 1.19, -0.24],
          [bx * 1.18, 1.09, -0.2],
        ],
        [0.055, 0.044, 0.01],
        HAIR_SHADE,
        6,
        6,
        0.7,
        HAIR_MAIN,
      );
    }
  }
}

/** Build the sculpted smooth organic Apprentice Blacksmith matching actor.webp. */
export function makeApprentice(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-apprentice";
  group.position.set(-1.24, 0.14, 0.34);
  group.rotation.y = 0.36;

  const seg = low ? 10 : 18;
  const organic = sculptBatch();
  const skinBatch = sculptBatch();
  const metal = sculptBatch();
  const ink = sculptBatch();

  // --- Boots & Trousers ---
  for (const side of [-1, 1] as const) {
    const lx = side * 0.135;
    const footYaw = side * 0.16;

    const sole = new THREE.CapsuleGeometry(0.088, 0.11, 4, seg)
      .rotateX(Math.PI / 2)
      .scale(0.95, 0.45, 1.15)
      .rotateY(footYaw);
    organic.piece(sole, SOLE, lx, 0.036, 0.048);

    const foot = new THREE.CapsuleGeometry(0.086, 0.11, 5, seg)
      .rotateX(Math.PI / 2)
      .scale(0.96, 0.78, 1.12)
      .rotateY(footYaw);
    organic.piece(foot, BOOT_MAIN, lx, 0.082, 0.045);

    organic.piece(
      organicLathe(
        [
          [0.082, 0.08],
          [0.075, 0.16],
          [0.088, 0.27],
        ],
        seg,
      ),
      BOOT_MAIN,
      lx,
      0,
      0,
    );

    organic.piece(
      organicLathe(
        [
          [0.095, 0.23],
          [0.112, 0.25],
          [0.105, 0.31],
          [0.086, 0.32],
        ],
        seg,
      ),
      BOOT_CUFF,
      lx,
      0,
      0,
    );

    organic.piece(
      organicLathe(
        [
          [0.078, 0.3],
          [0.112, 0.38],
          [0.108, 0.5],
          [0.098, 0.58],
        ],
        seg,
      ),
      PANTS,
      lx,
      0,
      0,
    );
  }

  // --- Forest-Jade Tunic Torso ---
  organic.loft(
    [
      [0.5, 0.235, 0.185],
      [0.58, 0.225, 0.175],
      [0.72, 0.205, 0.165],
      [0.88, 0.232, 0.178],
      [1.01, 0.242, 0.162],
      [1.08, 0.172, 0.125],
      [1.11, 0.1, 0.092],
    ],
    seg,
    TUNIC,
    TUNIC_DEEP,
  );

  organic.piece(
    new THREE.TorusGeometry(0.112, 0.032, low ? 6 : 10, seg).rotateX(Math.PI / 2).scale(1.08, 1, 0.95),
    TUNIC_DEEP,
    0,
    1.09,
    0.005,
  );
  skinBatch.piece(
    organicLathe(
      [
        [0.075, 1.06],
        [0.072, 1.15],
        [0.082, 1.19],
      ],
      seg,
    ),
    SKIN_WARM,
    0,
    0,
    0.01,
  );

  // --- Continuous Draped Leather Blacksmith Apron ---
  organic.loft(
    [
      [0.44, 0.25, 0.2, 0, 0.025],
      [0.56, 0.238, 0.192, 0, 0.022],
      [0.69, 0.222, 0.184, 0, 0.018],
    ],
    seg,
    APRON,
    APRON_SHADE,
    false,
    false,
  );
  const bibShape = roundedRectShape(0.32, 0.36, 0.048);
  const bibGeo = new THREE.ExtrudeGeometry(bibShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: low ? 2 : 3,
    curveSegments: 8,
  });
  organic.piece(bibGeo, APRON, 0, 0.85, 0.152);

  // Warm-highlighted stitched front apron patch pocket
  const pocketShape = roundedRectShape(0.165, 0.135, 0.026);
  organic.piece(
    new THREE.ExtrudeGeometry(pocketShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 6,
    }),
    APRON_LIGHT,
    0,
    0.835,
    0.198,
  );
  organic.roundedSlab(0, 0.892, 0.214, 0.15, 0.022, 0.014, 0.005, APRON_SHADE);

  // Leather shoulder straps + gleaming brass rivets
  for (const side of [-1, 1] as const) {
    organic.taperedCurve(
      [
        [side * 0.125, 0.99, 0.175],
        [side * 0.155, 1.095, 0.06],
        [side * 0.135, 0.96, -0.15],
      ],
      [0.026, 0.028, 0.024],
      LEATHER_DARK,
      8,
      6,
      0.45,
    );
    metal.piece(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 10).rotateX(Math.PI / 2), GOLD, side * 0.125, 0.985, 0.2);
  }

  // Wrapped leather waist belt + gleaming gold buckle + hanging miniature wrench
  organic.piece(
    new THREE.TorusGeometry(0.228, 0.034, low ? 6 : 10, seg).rotateX(Math.PI / 2).scale(1.06, 1, 0.88),
    LEATHER_DARK,
    0,
    0.68,
    0.015,
  );
  metal.roundedSlab(0, 0.68, 0.218, 0.12, 0.095, 0.038, 0.014, GOLD, 0, 2);
  organic.roundedSlab(0, 0.68, 0.23, 0.062, 0.052, 0.02, 0.006, LEATHER_DARK);
  metal.capsuleBetween([-0.105, 0.65, 0.212], [-0.115, 0.51, 0.225], 0.014, 0xb8c5d4, 6, 3);
  metal.piece(new THREE.TorusGeometry(0.026, 0.009, 5, 10, Math.PI * 1.45).rotateZ(0.8), 0xb8c5d4, -0.105, 0.645, 0.216);

  // --- Left Confident Resting Arm (hand on hip) ---
  organic.ellipsoid(-0.245, 0.97, 0.01, 0.095, 0.095, 0.09, TUNIC, seg);
  organic.taperedLimb([-0.25, 0.96, 0.01], [-0.385, 0.8, 0.04], 0.072, 0.066, TUNIC, low ? 8 : 12);
  organic.piece(
    new THREE.TorusGeometry(0.064, 0.024, 6, 12).rotateZ(-0.78),
    TUNIC_CUFF,
    -0.38,
    0.805,
    0.04,
  );
  skinBatch.taperedLimb([-0.378, 0.798, 0.042], [-0.27, 0.66, 0.125], 0.054, 0.048, SKIN, low ? 8 : 10);
  organic.piece(
    new THREE.CylinderGeometry(0.068, 0.054, 0.075, low ? 8 : 12).rotateZ(0.82),
    LEATHER_DARK,
    -0.312,
    0.705,
    0.095,
  );
  organic.ellipsoid(-0.25, 0.645, 0.145, 0.068, 0.062, 0.06, APRON, low ? 8 : 12);

  // --- Sculpted Organic Anime Head (warm healthy peach skin with gentle inner warmth!) ---
  skinBatch.piece(
    organicLathe(
      [
        [0.01, 1.07],
        [0.105, 1.09],
        [0.195, 1.15],
        [0.242, 1.24],
        [0.248, 1.34],
        [0.232, 1.44],
        [0.172, 1.52],
        [0.075, 1.56],
        [0.008, 1.57],
      ],
      seg,
    ).scale(1.0, 1.0, 0.96),
    SKIN,
    0,
    0,
    0.02,
  );

  for (const side of [-1, 1] as const) {
    skinBatch.ellipsoid(side * 0.245, 1.29, 0.0, 0.046, 0.058, 0.032, SKIN, 10, 0, side * 0.2);
    skinBatch.ellipsoid(side * 0.248, 1.29, 0.014, 0.026, 0.034, 0.016, SKIN_WARM, 8);
  }
  skinBatch.ellipsoid(0, 1.278, 0.253, 0.021, 0.016, 0.022, SKIN_WARM, 10);

  paintApprenticeFace(ink, low);
  sculptApprenticeHair(organic, low);

  // --- Brass Aviator Goggles resting cleanly on forehead ---
  organic.piece(
    new THREE.TorusGeometry(0.256, 0.03, low ? 6 : 10, seg + 4).rotateX(Math.PI / 2 - 0.18),
    LEATHER_DARK,
    0,
    1.47,
    0.005,
  );
  metal.capsuleBetween([-0.035, 1.505, 0.238], [0.035, 1.505, 0.238], 0.014, GOLD, 6, 3);
  for (const side of [-1, 1] as const) {
    const gx = side * 0.104;
    const gy = 1.508;
    const gz = 0.228;
    const yaw = side * 0.26;

    const rim = new THREE.CylinderGeometry(0.088, 0.094, 0.068, low ? 12 : 20)
      .rotateX(Math.PI / 2 - 0.16)
      .rotateY(yaw);
    metal.piece(rim, BRASS, gx, gy, gz);

    const lip = new THREE.TorusGeometry(0.082, 0.016, low ? 6 : 10, low ? 12 : 20)
      .rotateX(-0.16)
      .rotateY(yaw);
    metal.piece(lip, GOLD, gx + side * 0.006, gy + 0.004, gz + 0.028);

    const lens = new THREE.SphereGeometry(0.072, low ? 10 : 16, 8)
      .scale(1, 1, 0.38)
      .rotateX(-0.16)
      .rotateY(yaw);
    ink.piece(lens, GOGGLE_GLASS, gx + side * 0.008, gy + 0.005, gz + 0.032);

    ink.ellipsoid(gx + side * 0.008 - 0.022, gy + 0.026, gz + 0.056, 0.02, 0.012, 0.008, 0xffffff, 8, 0, 0, 0.45);
  }

  const torso = new THREE.Group();
  torso.name = "forge-apprentice-torso";
  torso.add(
    organic.finish("smooth", { roughness: 0.66, metalness: 0.03 }),
    skinBatch.finish("smooth", { roughness: 0.62, metalness: 0.01, emissive: 0x3b2216, emissiveIntensity: 0.22 }),
    metal.finish("metal", { roughness: 0.34, metalness: 0.24, emissive: 0x3a260a, emissiveIntensity: 0.18 }),
    ink.finish("unlit"),
  );
  group.add(torso);

  // --- Articulated Right Hammer Arm ---
  const hammerPivot = new THREE.Group();
  hammerPivot.name = "forge-hammer-arm";
  hammerPivot.position.set(0.24, 0.98, 0.02);

  const armOrganic = sculptBatch();
  const armSkin = sculptBatch();
  const armMetal = sculptBatch();
  const armCrystal = sculptBatch();

  armOrganic.ellipsoid(0, 0, 0, 0.095, 0.095, 0.09, TUNIC, seg);
  armOrganic.taperedLimb([0, 0, 0], [0.16, 0.12, 0.05], 0.072, 0.064, TUNIC, low ? 8 : 12);
  armOrganic.piece(
    new THREE.TorusGeometry(0.064, 0.024, 6, 12).rotateZ(0.92),
    TUNIC_CUFF,
    0.155,
    0.118,
    0.05,
  );
  armSkin.taperedLimb([0.16, 0.12, 0.05], [0.28, 0.25, 0.09], 0.052, 0.048, SKIN, low ? 8 : 10);
  armOrganic.piece(
    new THREE.CylinderGeometry(0.068, 0.054, 0.075, low ? 8 : 12).rotateZ(-0.68),
    LEATHER_DARK,
    0.245,
    0.215,
    0.078,
  );
  armOrganic.ellipsoid(0.3, 0.28, 0.1, 0.072, 0.068, 0.066, APRON, low ? 8 : 12);

  // --- Compact Sleek Golden-Jade Rune Hammer (matching actor.webp proportions!) ---
  armOrganic.taperedLimb([0.23, 0.12, 0.08], [0.46, 0.6, 0.12], 0.032, 0.035, WOOD, low ? 8 : 12);
  armMetal.ellipsoid(0.225, 0.105, 0.078, 0.042, 0.034, 0.042, GOLD, 10);
  armMetal.piece(new THREE.CylinderGeometry(0.045, 0.04, 0.05, 10).rotateZ(-0.42), BRASS, 0.44, 0.55, 0.115);

  // Bright gleaming golden striking head + compact faceted jade wedge peen
  armMetal.roundedSlab(0.55, 0.59, 0.13, 0.19, 0.175, 0.165, 0.03, GOLD, -0.4, low ? 2 : 3);
  armMetal.roundedSlab(0.46, 0.63, 0.13, 0.1, 0.16, 0.16, 0.02, BRASS, -0.4, 2);
  const peenShape = new THREE.Shape();
  peenShape.moveTo(0.015, -0.068);
  peenShape.lineTo(-0.1, -0.042);
  peenShape.quadraticCurveTo(-0.14, -0.01, -0.125, 0.048);
  peenShape.lineTo(0.015, 0.068);
  peenShape.closePath();
  const peenGeo = new THREE.ExtrudeGeometry(peenShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 6,
  });
  peenGeo.translate(0, 0, -0.055);
  peenGeo.rotateZ(-0.4);
  armCrystal.piece(peenGeo, JADE_GLOW, 0.42, 0.65, 0.13);

  hammerPivot.add(
    armOrganic.finish("smooth"),
    armSkin.finish("smooth", { roughness: 0.62, metalness: 0.01, emissive: 0x3b2216, emissiveIntensity: 0.2 }),
    armMetal.finish("metal", { roughness: 0.32, metalness: 0.24, emissive: 0x422b0a, emissiveIntensity: 0.2 }),
    armCrystal.finish("crystal", { emissive: 0x3ef0be, emissiveIntensity: 0.52 }),
  );
  group.add(hammerPivot);

  const shadow = makeContactShadow(0.42, 0.34, 0.44, low ? 12 : 20);
  shadow.position.set(0, 0.008, 0.04);
  group.add(shadow);

  const anchor = new THREE.Object3D();
  anchor.name = "forge-apprentice-anchor";
  anchor.position.set(0, 0.92, 0);
  group.add(anchor);

  return { group, torso, hammerPivot, anchor };
}

/** Paint big glossy adorable anime eyes, rosy cheeks, and joyful open smile onto Ember Spirit. */
function paintEmberFace(ink: SculptBatch, low: boolean) {
  const center: Vec3 = [0, 0.02, 0.01];
  const radii: Vec3 = [0.305, 0.295, 0.295];
  const seg = low ? 6 : 10;

  for (const side of [-1, 1] as const) {
    paintEllipsoidFeature(
      ink,
      (p) => {
        p.moveTo(0.068, 0.132);
        p.quadraticCurveTo(0.108, 0.154, 0.145, 0.132);
        p.quadraticCurveTo(0.11, 0.14, 0.072, 0.123);
        p.closePath();
      },
      0xc64918,
      center,
      radii,
      0.007,
      side,
      seg,
    );

    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.172, -0.036, 0.044, 0.021, 0, Math.PI * 2, false, 0),
      0xf57c5e,
      center,
      radii,
      0.012,
      side,
      seg,
    );

    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.106, 0.036, 0.056, 0.068, 0, Math.PI * 2, false, 0),
      EYE_DARK,
      center,
      radii,
      0.01,
      side,
      seg,
    );
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.112, 0.038, 0.048, 0.059, 0, Math.PI * 2, false, 0),
      0xfffdf5,
      center,
      radii,
      0.012,
      side,
      seg,
    );
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.102, 0.036, 0.042, 0.054, 0, Math.PI * 2, false, 0),
      IRIS,
      center,
      radii,
      0.014,
      side,
      seg,
    );
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.102, 0.038, 0.028, 0.037, 0, Math.PI * 2, false, 0),
      EYE_DARK,
      center,
      radii,
      0.016,
      side,
      seg,
    );
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.086, 0.062, 0.017, 0.019, 0, Math.PI * 2, false, 0),
      0xffffff,
      center,
      radii,
      0.019,
      side,
      seg,
    );
    paintEllipsoidFeature(
      ink,
      (p) => p.absellipse(0.118, 0.01, 0.009, 0.008, 0, Math.PI * 2, false, 0),
      0xffe49c,
      center,
      radii,
      0.019,
      side,
      seg,
    );
  }

  paintEllipsoidFeature(
    ink,
    (p) => {
      p.moveTo(-0.048, -0.032);
      p.quadraticCurveTo(0, -0.022, 0.048, -0.032);
      p.quadraticCurveTo(0.034, -0.098, 0, -0.102);
      p.quadraticCurveTo(-0.034, -0.098, -0.048, -0.032);
      p.closePath();
    },
    MOUTH_DARK,
    center,
    radii,
    0.01,
    1,
    seg,
  );
  paintEllipsoidFeature(
    ink,
    (p) => {
      p.moveTo(-0.028, -0.072);
      p.quadraticCurveTo(0, -0.058, 0.028, -0.072);
      p.quadraticCurveTo(0.016, -0.098, 0, -0.1);
      p.quadraticCurveTo(-0.016, -0.098, -0.028, -0.072);
      p.closePath();
    },
    TONGUE,
    center,
    radii,
    0.012,
    1,
    seg,
  );
}

/** Build the smooth adorable plump Ember Bellows Spirit matching ember.webp. */
export function makeEmberSpirit(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-ember";
  group.position.set(1.24, 0.92, 0.32);

  const seg = low ? 14 : 24;
  const bodyBatch = sculptBatch();
  const inkBatch = sculptBatch();

  // Plump teardrop flame body (rotated PI so LatheGeometry seam sits invisibly on the back, zero front crease!)
  const teardrop = organicLathe(
    [
      [0.012, -0.25],
      [0.14, -0.235],
      [0.245, -0.16],
      [0.305, -0.04],
      [0.308, 0.07],
      [0.268, 0.18],
      [0.185, 0.29],
      [0.095, 0.41],
      [0.038, 0.51],
      [0.006, 0.58],
    ],
    seg,
    0.085,
    0.02,
  ).rotateY(Math.PI);
  // Paint smooth radial sunny front-belly warmth directly onto the teardrop vertices (zero intersecting mesh seams!)
  const tdGeo = teardrop.index ? teardrop.toNonIndexed() : teardrop;
  if (tdGeo !== teardrop) teardrop.dispose();
  if (tdGeo.getAttribute("uv")) tdGeo.deleteAttribute("uv");
  const tdPos = tdGeo.getAttribute("position");
  const tdCols = new Float32Array(tdPos.count * 3);
  const cCore = new THREE.Color(FLAME_CORE);
  const cGold = new THREE.Color(FLAME_GOLD);
  const cMid = new THREE.Color(FLAME_MID);
  const cTip = new THREE.Color(FLAME_TIP);
  const cOut = new THREE.Color();
  for (let i = 0; i < tdPos.count; i++) {
    const px = tdPos.getX(i);
    const py = tdPos.getY(i);
    const pz = tdPos.getZ(i);
    const heightT = THREE.MathUtils.clamp((py + 0.22) / 0.78, 0, 1);
    cOut.copy(cGold).lerp(cMid, THREE.MathUtils.smoothstep(heightT, 0.15, 0.62));
    cOut.lerp(cTip, THREE.MathUtils.smoothstep(heightT, 0.58, 0.96));
    // Soft sunlit cream-gold warmth glowing softly across front face & tummy
    const frontDist = Math.hypot(px * 0.95, (py + 0.01) * 1.15, Math.max(0, 0.3 - pz) * 0.85);
    const bellyGlow = pz > 0 ? THREE.MathUtils.clamp(1 - frontDist / 0.32, 0, 1) : 0;
    cOut.lerp(cCore, bellyGlow * bellyGlow * 0.88);
    cOut.toArray(tdCols, i * 3);
  }
  tdGeo.setAttribute("color", new THREE.BufferAttribute(tdCols, 3));
  const teardropMesh = new THREE.Mesh(
    tdGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: false,
      roughness: 0.48,
      metalness: 0.02,
      emissive: 0xff8222,
      emissiveIntensity: 0.44,
    }),
  );
  group.add(teardropMesh);

  // Flowing, hugged organic flame-curl crown tufts sweeping smoothly toward the crest (NO thin antlers!)
  const tSeg = low ? 6 : 9;
  const rSeg = low ? 5 : 7;
  const flameTufts: Array<{ pts: Vec3[]; rad: number[] }> = [
    {
      pts: [
        [-0.19, 0.14, -0.01],
        [-0.24, 0.28, -0.02],
        [-0.15, 0.42, -0.03],
      ],
      rad: [0.09, 0.056, 0.008],
    },
    {
      pts: [
        [0.19, 0.14, -0.01],
        [0.23, 0.27, -0.02],
        [0.14, 0.41, -0.03],
      ],
      rad: [0.088, 0.054, 0.008],
    },
    {
      pts: [
        [-0.08, 0.23, -0.05],
        [-0.11, 0.37, -0.06],
        [-0.04, 0.5, -0.04],
      ],
      rad: [0.075, 0.045, 0.007],
    },
  ];
  for (const tuft of flameTufts) {
    bodyBatch.taperedCurve(tuft.pts, tuft.rad, FLAME_MID, tSeg, rSeg, 0.85, FLAME_TIP);
  }

  // Cute chubby stubby arms and little flame feet
  for (const side of [-1, 1] as const) {
    bodyBatch.taperedCurve(
      [
        [side * 0.24, -0.04, 0.03],
        [side * 0.34, -0.07, 0.06],
        [side * 0.39, -0.095, 0.08],
      ],
      [0.066, 0.046, 0.016],
      FLAME_GOLD,
      6,
      7,
      0.85,
      FLAME_MID,
    );
    bodyBatch.taperedCurve(
      [
        [side * 0.12, -0.2, 0.02],
        [side * 0.14, -0.28, 0.03],
        [side * 0.13, -0.33, 0.04],
      ],
      [0.062, 0.042, 0.014],
      FLAME_MID,
      5,
      7,
      0.85,
      FLAME_TIP,
    );
  }

  paintEmberFace(inkBatch, low);

  const spriteMesh = bodyBatch.finish("smooth", {
    roughness: 0.48,
    metalness: 0.02,
    emissive: 0xff8222,
    emissiveIntensity: 0.44,
  });
  const faceMesh = inkBatch.finish("unlit");
  group.add(spriteMesh, faceMesh);

  const aura = makeSoftGlowDisc(0.68, 0xffaa38, 0.34, low ? 16 : 24, true);
  aura.position.set(0, 0.04, -0.14);
  group.add(aura);

  // --- Articulated Curved Ribbed Leather-and-Brass Bellows Wings ---
  const wings: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const wing = new THREE.Group();
    wing.name = side < 0 ? "forge-ember-wing-left" : "forge-ember-wing-right";
    wing.position.set(side * 0.24, 0.06, -0.12);
    wing.rotation.y = side * -0.22;

    const wLeather = sculptBatch();
    const wBrass = sculptBatch();

    wBrass.piece(new THREE.CylinderGeometry(0.068, 0.068, 0.042, 12).rotateX(Math.PI / 2), BRASS, 0, 0, 0);
    wBrass.piece(new THREE.TorusGeometry(0.058, 0.012, 6, 14), GOLD, 0, 0, 0.018);
    wBrass.ellipsoid(0, 0, 0.025, 0.026, 0.026, 0.014, GOLD, 8);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.01);
    wingShape.quadraticCurveTo(side * 0.15, 0.23, side * 0.41, 0.24);
    wingShape.quadraticCurveTo(side * 0.33, 0.12, side * 0.34, 0.02);
    wingShape.quadraticCurveTo(side * 0.25, -0.02, side * 0.23, -0.1);
    wingShape.quadraticCurveTo(side * 0.14, -0.06, side * 0.08, -0.12);
    wingShape.quadraticCurveTo(side * 0.03, -0.06, 0, 0.01);
    wingShape.closePath();

    const membraneGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 1,
      curveSegments: low ? 6 : 12,
    });
    membraneGeo.translate(0, 0, -0.008);
    wLeather.gradient(membraneGeo, WING_SHADE, WING_PARCHMENT, -0.12, 0.24);

    wLeather.taperedCurve(
      [
        [0, 0.01, 0],
        [side * 0.13, 0.16, 0.012],
        [side * 0.41, 0.24, 0.0],
      ],
      [0.024, 0.02, 0.01],
      LEATHER_DARK,
      8,
      6,
    );
    wBrass.piece(new THREE.CylinderGeometry(0.036, 0.036, 0.034, 10).rotateX(Math.PI / 2), GOLD, side * 0.13, 0.16, 0.012);
    const ribTips: Vec3[] = [
      [side * 0.34, 0.02, 0.005],
      [side * 0.23, -0.1, 0.005],
      [side * 0.08, -0.12, 0.005],
    ];
    for (const tip of ribTips) {
      wLeather.taperedLimb([side * 0.13, 0.16, 0.012], tip, 0.013, 0.008, LEATHER_DARK, 6, false);
    }

    wing.add(
      wLeather.finish("smooth"),
      wBrass.finish("metal", { roughness: 0.32, metalness: 0.24, emissive: 0x3a260a, emissiveIntensity: 0.18 }),
    );
    group.add(wing);
    wings.push(wing);
  }

  const puffMat = new THREE.MeshBasicMaterial({
    color: FLAME_CORE,
    transparent: true,
    opacity: 0.92,
  });
  const puffGeo = organicLathe(
    [
      [0.008, -0.14],
      [0.11, -0.08],
      [0.135, 0.01],
      [0.09, 0.12],
      [0.03, 0.22],
      [0.005, 0.27],
    ],
    low ? 10 : 16,
    0.04,
  ).rotateZ(Math.PI / 2);
  const flamePuff = new THREE.Mesh(puffGeo, puffMat);
  flamePuff.name = "forge-ember-puff";
  flamePuff.visible = false;
  group.add(flamePuff);

  const anchor = new THREE.Object3D();
  anchor.name = "forge-ember-anchor";
  anchor.position.set(0, 0.06, 0);
  group.add(anchor);

  return { group, wings, flamePuff, puffMat, aura, anchor };
}
