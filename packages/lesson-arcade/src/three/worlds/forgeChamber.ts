import * as THREE from "three";
import {
  makeContactShadow,
  makeSoftGlowDisc,
  organicLathe,
  roundedRectShape,
  sculptBatch,
  type SculptBatch,
} from "./forgeSculpt";

const STONE_DEEP = 0x453630;
const STONE_DARK = 0x5f4c42;
const STONE_MID = 0x7e6858;
const STONE_WARM = 0x9f836c;
const STONE_LIGHT = 0xb99b80;
const FLOOR_MORTAR = 0x503f35;
const FLOOR_TILE_A = 0x907057;
const FLOOR_TILE_B = 0x7f624d;
const FLOOR_TILE_C = 0xa07e63;
const WOOD = 0x865637;
const WOOD_LIGHT = 0xa8714a;
const WOOD_DARK = 0x583825;
const CLAY = 0x9e664a;
const CLAY_LIGHT = 0xc18560;
const BRASS = 0xd9a64a;
const GOLD = 0xf5cc62;
const JADE = 0x52ebb8;
const CRYSTAL_WARM = 0xffe49c;
const FLAME_CORE = 0xfff5b2;
const FLAME_GOLD = 0xffbd3c;
const FLAME_MID = 0xff7f24;
const FLAME_TIP = 0xe8481d;

/** Build a continuous elliptical/semicircular stone arch band (outer & inner smooth curves). */
function addStoneArchRing(
  batch: SculptBatch,
  centerX: number,
  centerY: number,
  z: number,
  innerRx: number,
  innerRy: number,
  thickness: number,
  depth: number,
  color: number,
  curveSeg: number,
  bevelSeg: number,
) {
  const outerRx = innerRx + thickness;
  const outerRy = innerRy + thickness * 0.85;
  const s = new THREE.Shape();
  s.absellipse(0, 0, outerRx, outerRy, 0, Math.PI, false, 0);
  s.lineTo(-innerRx, 0);
  s.absellipse(0, 0, innerRx, innerRy, Math.PI, 0, true, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.025,
    bevelSegments: bevelSeg,
    curveSegments: curveSeg,
  });
  geo.translate(0, 0, -depth / 2);
  batch.gradient(geo, STONE_DARK, color, 0, outerRy, centerX, centerY, z);
}

/** Add subtle beveled radial stone voussoir trim blocks hugging an elliptical arch smoothly. */
function addArchVoussoirs(
  batch: SculptBatch,
  centerX: number,
  centerY: number,
  z: number,
  rx: number,
  ry: number,
  count: number,
  width: number,
  height: number,
  depth: number,
  low: boolean,
) {
  for (let i = 0; i < count; i++) {
    const a = ((i + 0.5) / count) * Math.PI;
    const isKeystone = i === Math.floor(count / 2);
    const boost = isKeystone ? 0.035 : 0;
    const vx = centerX + Math.cos(a) * (rx + boost);
    const vy = centerY + Math.sin(a) * (ry + boost);
    // Tangent angle along ellipse (dx = -rx sin a, dy = ry cos a)
    const tangentAngle = Math.atan2(ry * Math.cos(a), -rx * Math.sin(a));
    const col = isKeystone ? STONE_LIGHT : i % 2 === 0 ? STONE_WARM : STONE_MID;
    batch.roundedSlab(
      vx,
      vy,
      z,
      width * (isKeystone ? 1.18 : 1),
      height * (isKeystone ? 1.24 : 1),
      depth,
      0.022,
      col,
      tangentAngle,
      low ? 1 : 2,
    );
  }
}

/** Build an explicit inward-facing curved barrel-vault stone ceiling shell with guaranteed inward normals. */
function addBarrelVaultCeiling(
  batch: SculptBatch,
  springY: number,
  rx: number,
  ry: number,
  zStart: number,
  zEnd: number,
  arcSeg: number,
  zSeg: number,
) {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= zSeg; iz++) {
    const z = THREE.MathUtils.lerp(zStart, zEnd, iz / zSeg);
    for (let ia = 0; ia <= arcSeg; ia++) {
      // Sweep from right springing (a=0) over crown (a=PI/2) to left springing (a=PI)
      const a = (ia / arcSeg) * Math.PI;
      const x = Math.cos(a) * rx;
      const y = springY + Math.sin(a) * ry;
      positions.push(x, y, z);
      // Inward normal pointing toward interior of room
      const nx = -Math.cos(a) / rx;
      const ny = -Math.sin(a) / ry;
      const invLen = 1 / Math.hypot(nx, ny);
      normals.push(nx * invLen, ny * invLen, 0);
    }
  }

  const stride = arcSeg + 1;
  for (let iz = 0; iz < zSeg; iz++) {
    for (let ia = 0; ia < arcSeg; ia++) {
      const a = iz * stride + ia;
      const b = a + 1;
      const c = (iz + 1) * stride + ia + 1;
      const d = (iz + 1) * stride + ia;
      // Front-facing when viewed from inside the chamber (+z camera looking toward -z)
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  batch.gradient(geo, STONE_MID, STONE_DEEP, springY, springY + ry, 0, 0, 0);
}

/** Sculpt a ceramic jar or bowl on a shelf/workbench using LatheGeometry. */
function addCeramicPot(
  batch: SculptBatch,
  x: number,
  y: number,
  z: number,
  scale: number,
  color: number,
  seg: number,
  tall = true,
) {
  const profile: readonly (readonly [number, number])[] = tall
    ? [
        [0.09, 0],
        [0.145, 0.06],
        [0.16, 0.16],
        [0.125, 0.26],
        [0.082, 0.32],
        [0.105, 0.36],
        [0.088, 0.37],
      ]
    : [
        [0.11, 0],
        [0.18, 0.05],
        [0.21, 0.13],
        [0.195, 0.16],
        [0.165, 0.155],
      ];
  batch.piece(organicLathe(profile, seg).scale(scale, scale, scale), color, x, y, z);
}

/** Sculpt a woven wicker basket filled with glowing faceted quartz crystals (matching wide.webp!). */
function addCrystalBasket(
  wood: SculptBatch,
  crystal: SculptBatch,
  x: number,
  y: number,
  z: number,
  scale: number,
  low: boolean,
) {
  const seg = low ? 10 : 16;
  wood.piece(
    organicLathe(
      [
        [0.14, 0],
        [0.2, 0.06],
        [0.23, 0.18],
        [0.25, 0.22],
        [0.21, 0.225],
        [0.17, 0.12],
      ],
      seg,
    ).scale(scale, scale, scale),
    WOOD_LIGHT,
    x,
    y,
    z,
  );
  const shards: readonly (readonly [dx: number, dz: number, h: number, tiltX: number, tiltZ: number])[] = [
    [-0.07, 0.02, 0.3, 0.12, 0.24],
    [0.02, -0.02, 0.36, -0.08, -0.04],
    [0.09, 0.03, 0.27, 0.15, -0.26],
  ];
  for (const [dx, dz, h, tx, tz] of shards) {
    const geo = organicLathe(
      [
        [0.055, 0],
        [0.062, h * 0.65],
        [0.005, h],
      ],
      6,
    )
      .scale(scale, scale, scale)
      .rotateX(tx)
      .rotateZ(tz);
    crystal.piece(geo, CRYSTAL_WARM, x + dx * scale, y + 0.12 * scale, z + dz * scale);
  }
}

/** Sculpt a glowing crystal wall sconce with curved brass mount and soft additive halo. */
function addWallSconce(
  metal: SculptBatch,
  crystal: SculptBatch,
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  side: -1 | 1,
  low: boolean,
) {
  metal.roundedSlab(x + side * 0.06, y - 0.05, z, 0.05, 0.22, 0.12, 0.014, BRASS);
  metal.taperedCurve(
    [
      [x + side * 0.04, y - 0.09, z],
      [x - side * 0.06, y - 0.11, z + 0.02],
      [x - side * 0.11, y - 0.02, z + 0.03],
    ],
    [0.022, 0.018, 0.02],
    BRASS,
    6,
    6,
  );
  metal.piece(
    organicLathe(
      [
        [0.035, 0],
        [0.092, 0.045],
        [0.078, 0.07],
      ],
      low ? 8 : 14,
    ),
    GOLD,
    x - side * 0.11,
    y - 0.04,
    z + 0.03,
  );

  const crystalGeo = organicLathe(
    [
      [0.03, 0],
      [0.088, 0.08],
      [0.072, 0.22],
      [0.004, 0.34],
    ],
    6,
  );
  crystal.piece(crystalGeo, CRYSTAL_WARM, x - side * 0.11, y + 0.01, z + 0.03);

  const halo = makeSoftGlowDisc(0.58, 0xffc864, 0.42, low ? 14 : 22, true);
  halo.position.set(x - side * 0.11, y + 0.16, z + 0.08);
  root.add(halo);
}

/** Paint a warm smooth vertical vertex-color gradient onto a flame LatheGeometry. */
function makeGradientFlameGeo(
  points: readonly (readonly [number, number])[],
  segments: number,
  bendX: number,
  bendZ: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  colorBottom: number,
  colorMid: number,
  colorTop: number,
): THREE.BufferGeometry {
  const raw = organicLathe(points, segments, bendX, bendZ).scale(scaleX, scaleY, scaleZ);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  if (geo.getAttribute("uv")) geo.deleteAttribute("uv");
  const pos = geo.getAttribute("position");
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const span = Math.max(0.001, maxY - minY);
  const c0 = new THREE.Color(colorBottom);
  const c1 = new THREE.Color(colorMid);
  const c2 = new THREE.Color(colorTop);
  const cur = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / span, 0, 1);
    if (t < 0.5) {
      cur.copy(c0).lerp(c1, t * 2);
    } else {
      cur.copy(c1).lerp(c2, (t - 0.5) * 2);
    }
    cur.toArray(colors, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Build the complete curved vaulted stone Rune Forge Chamber matching wide.webp & cover.webp. */
export function makeForgeChamber(low: boolean) {
  const root = new THREE.Group();
  root.name = "forge-chamber";

  const stone = sculptBatch();
  const wood = sculptBatch();
  const metal = sculptBatch();
  const crystal = sculptBatch();
  const unlit = sculptBatch();

  const curveSeg = low ? 14 : 26;
  const bevelSeg = low ? 1 : 2;

  // --- 1. Extended Warm Cobblestone Floor (fills 100% of portrait & wide viewports!) ---
  stone.piece(new THREE.BoxGeometry(28, 0.24, 24), FLOOR_MORTAR, 0, -0.12, 6.0);

  const tileColors = [FLOOR_TILE_A, FLOOR_TILE_B, FLOOR_TILE_C, STONE_WARM];
  const zRows = low ? 8 : 12;
  const xCols = low ? 10 : 14;
  for (let iz = 0; iz < zRows; iz++) {
    const z = -2.0 + iz * (low ? 1.12 : 0.76);
    const rowShift = (iz % 2) * 0.48;
    for (let ix = 0; ix < xCols; ix++) {
      const x = -6.2 + ix * (12.4 / xCols) + rowShift;
      if (Math.hypot(x, z - 0.25) < 1.38) continue;
      const w = (12.0 / xCols) * 0.92;
      const d = (low ? 1.02 : 0.68) * 0.9;
      const c = tileColors[Math.abs(ix * 5 + iz * 7) % tileColors.length];
      stone.roundedSlab(x, 0.008, z, w, 0.045, d, 0.016, c, 0, 1);
    }
  }

  // --- 2. Central Raised Circular Stone Dais (matching wide.webp!) ---
  stone.piece(
    organicLathe(
      [
        [1.72, 0.0],
        [1.68, 0.05],
        [1.61, 0.13],
        [1.56, 0.145],
        [0.01, 0.145],
      ],
      low ? 20 : 36,
    ),
    STONE_DARK,
    0,
    0,
    0.25,
  );
  stone.piece(new THREE.CylinderGeometry(1.36, 1.38, 0.02, low ? 20 : 36), 0x3b3332, 0, 0.142, 0.25);
  const curbCount = low ? 14 : 24;
  for (let i = 0; i < curbCount; i++) {
    const a = (i / curbCount) * Math.PI * 2;
    const cx = Math.cos(a) * 1.52;
    const cz = 0.25 + Math.sin(a) * 1.52;
    const col = i % 2 === 0 ? STONE_WARM : STONE_MID;
    const block = new THREE.BoxGeometry(0.36, 0.085, 0.22);
    block.rotateY(-a + Math.PI / 2);
    stone.piece(block, col, cx, 0.125, cz);
  }

  // --- 3. Full-Enclosure Curved Stone Walls & Vaulted Barrel Ceiling (ZERO Void Bars!) ---
  stone.gradient(new THREE.BoxGeometry(26, 9.0, 0.35), STONE_DEEP, STONE_DARK, -4.5, 4.5, 0, 4.0, -2.55);

  // Tighter interlocking warm masonry ashlar stone courses on back wall (authentic medieval stonework)
  const brickRows = low ? 6 : 10;
  for (let row = 0; row < brickRows; row++) {
    const by = 0.26 + row * 0.42;
    const cols = low ? 9 : 14;
    const step = 11.4 / cols;
    for (let col = 0; col < cols; col++) {
      const bx = -5.7 + (col + 0.5) * step + (row % 2) * (step * 0.5);
      if (Math.abs(bx) < 1.36 && by < 3.55) continue;
      const tone = (row + col) % 3 === 0 ? STONE_MID : (row + col) % 3 === 1 ? STONE_DARK : STONE_WARM;
      stone.roundedSlab(bx, by, -2.36, step * 0.94, 0.39, 0.075, 0.018, tone, 0, 1);
    }
  }

  // Explicit inward-facing Curved Barrel Vault Ceiling enclosing the entire top of the chamber (z: -2.8..+10.5)
  addBarrelVaultCeiling(stone, 1.82, 5.15, 2.75, -2.8, 10.5, low ? 16 : 28, low ? 4 : 7);

  // Warm masonry side walls at x = ±5.15 meeting the barrel vault cleanly
  for (const side of [-1, 1] as const) {
    stone.gradient(
      new THREE.BoxGeometry(0.42, 4.4, 14.0),
      STONE_DEEP,
      STONE_DARK,
      -2.2,
      2.2,
      side * 5.15,
      2.0,
      3.5,
    );
  }

  // --- 4. Three Continuous Curved Stone Vaulted Arches (ZERO floating bricks!) ---
  // Back chamber elliptical arch framing hearth & side bays
  addStoneArchRing(stone, 0, 1.92, -1.55, 2.78, 1.72, 0.42, 0.46, STONE_WARM, curveSeg, bevelSeg);
  addArchVoussoirs(stone, 0, 1.92, -1.3, 2.98, 1.88, low ? 9 : 13, 0.34, 0.44, 0.14, low);

  // Mid grand main vaulted arch over the forge dais
  addStoneArchRing(stone, 0, 1.96, 0.08, 3.24, 1.92, 0.46, 0.52, STONE_LIGHT, curveSeg, bevelSeg);
  addArchVoussoirs(stone, 0, 1.96, 0.36, 3.46, 2.1, low ? 11 : 15, 0.36, 0.48, 0.16, low);

  // Foreground framing arch (clearly visible sweeping across top of tall portrait viewports!)
  addStoneArchRing(stone, 0, 2.02, 2.28, 3.58, 2.12, 0.48, 0.52, STONE_MID, curveSeg, bevelSeg);

  // Sturdy stepped stone pilasters supporting the arches + wide outer alcove arches
  for (const side of [-1, 1] as const) {
    for (const [px, pz, pw] of [
      [side * 3.0, -1.55, 0.62],
      [side * 3.44, 0.08, 0.66],
      [side * 3.78, 2.28, 0.68],
      [side * 4.82, -1.85, 0.56],
    ]) {
      stone.roundedSlab(px, 0.18, pz, pw + 0.18, 0.38, pw + 0.18, 0.03, STONE_WARM, 0, bevelSeg);
      stone.roundedSlab(px, 1.14, pz, pw, 1.66, pw, 0.035, STONE_MID, 0, bevelSeg);
      stone.roundedSlab(px, 1.96, pz, pw + 0.2, 0.22, pw + 0.2, 0.03, STONE_LIGHT, 0, bevelSeg);
    }
    // Side arched alcove frames visible on wide classroom displays
    const bayX = side * 3.92;
    addStoneArchRing(stone, bayX, 1.82, -2.02, 0.78, 0.74, 0.22, 0.28, STONE_WARM, low ? 10 : 16, 1);
    stone.roundedSlab(bayX, 0.92, -2.18, 1.56, 1.82, 0.12, 0.02, STONE_DEEP, 0, 1);
  }

  // --- 5. Iconic Curved Stone Hearth & Bell-Curved Chimney Hood (matching wide.webp!) ---
  const hz = -1.92;
  const lowerHearthShape = new THREE.Shape();
  lowerHearthShape.moveTo(-1.32, 0);
  lowerHearthShape.lineTo(1.32, 0);
  lowerHearthShape.lineTo(1.32, 0.74);
  lowerHearthShape.lineTo(-1.32, 0.74);
  lowerHearthShape.closePath();
  const logHole = new THREE.Path();
  logHole.moveTo(-0.62, 0.02);
  logHole.lineTo(0.62, 0.02);
  logHole.lineTo(0.62, 0.16);
  logHole.absarc(0, 0.16, 0.62, 0, Math.PI, false);
  logHole.closePath();
  lowerHearthShape.holes.push(logHole);

  const lowerGeo = new THREE.ExtrudeGeometry(lowerHearthShape, {
    depth: 0.78,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: bevelSeg,
    curveSegments: low ? 10 : 18,
  });
  lowerGeo.translate(0, 0, -0.39);
  stone.piece(lowerGeo, STONE_MID, 0, 0, hz);

  // Dark back of firewood alcove + neatly stacked rounded oak firewood logs!
  unlit.piece(new THREE.BoxGeometry(1.32, 0.62, 0.1), 0x1c110f, 0, 0.3, hz - 0.32);
  const logSpots: readonly (readonly [number, number])[] = [
    [-0.36, 0.12],
    [-0.12, 0.12],
    [0.12, 0.12],
    [0.36, 0.12],
    [-0.24, 0.27],
    [0.0, 0.27],
    [0.24, 0.27],
    [-0.1, 0.4],
    [0.12, 0.4],
  ];
  for (const [lx, ly] of logSpots) {
    wood.piece(new THREE.CylinderGeometry(0.082, 0.086, 0.44, 8).rotateX(Math.PI / 2), WOOD_DARK, lx, ly, hz + 0.05);
    wood.piece(new THREE.CircleGeometry(0.072, 8), WOOD_LIGHT, lx, ly, hz + 0.274);
  }

  // Thick projecting beveled sandstone hearth mantle slab
  stone.roundedSlab(0, 0.78, hz + 0.06, 2.86, 0.17, 0.96, 0.036, STONE_LIGHT, 0, bevelSeg);

  // Upper Firebox Wall with True Semicircular Curved Firebox Opening!
  const fireboxOuter = new THREE.Shape();
  fireboxOuter.moveTo(-1.26, 0.85);
  fireboxOuter.lineTo(1.26, 0.85);
  fireboxOuter.lineTo(1.26, 1.56);
  fireboxOuter.absarc(0, 1.56, 1.26, 0, Math.PI, false);
  fireboxOuter.closePath();

  const fireboxHole = new THREE.Path();
  fireboxHole.moveTo(-0.84, 0.86);
  fireboxHole.lineTo(0.84, 0.86);
  fireboxHole.lineTo(0.84, 1.44);
  fireboxHole.absarc(0, 1.44, 0.84, 0, Math.PI, false);
  fireboxHole.closePath();
  fireboxOuter.holes.push(fireboxHole);

  const fireboxGeo = new THREE.ExtrudeGeometry(fireboxOuter, {
    depth: 0.76,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.025,
    bevelSegments: bevelSeg,
    curveSegments: curveSeg,
  });
  fireboxGeo.translate(0, 0, -0.38);
  stone.piece(fireboxGeo, STONE_WARM, 0, 0, hz);

  // Curved radial arch voussoirs framing the hearth mouth
  addArchVoussoirs(stone, 0, 1.44, hz + 0.4, 1.0, 1.0, low ? 7 : 11, 0.25, 0.3, 0.14, low);

  // Warm dark glowing brick back inside firebox recess
  unlit.gradient(new THREE.BoxGeometry(1.72, 1.52, 0.08), 0x3b1a10, 0x1b0f0e, -0.76, 0.76, 0, 1.56, hz - 0.34);

  // Graceful Bell-Curved Tapered Stone Chimney Hood (matching wide.webp!)
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-1.18, 2.15);
  hoodShape.bezierCurveTo(-1.12, 2.52, -0.76, 2.82, -0.68, 3.16);
  hoodShape.lineTo(-0.66, 4.7);
  hoodShape.lineTo(0.66, 4.7);
  hoodShape.lineTo(0.68, 3.16);
  hoodShape.bezierCurveTo(0.76, 2.82, 1.12, 2.52, 1.18, 2.15);
  hoodShape.closePath();
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
    depth: 0.68,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: bevelSeg,
    curveSegments: curveSeg,
  });
  hoodGeo.translate(0, 0, -0.34);
  stone.gradient(hoodGeo, STONE_WARM, STONE_DARK, 2.15, 4.7, 0, 0, hz - 0.02);

  // --- 6. Cozy Workshop Workbenches, Shelves, Pots, Crystal Baskets & Hanging Tools ---
  for (const side of [-1, 1] as const) {
    const bx = side * 2.66;
    const bz = 0.28;
    wood.roundedSlab(bx, 0.72, bz, 1.15, 0.11, 1.48, 0.025, WOOD_LIGHT, 0, bevelSeg);
    wood.roundedSlab(bx, 0.24, bz, 1.0, 0.08, 1.32, 0.02, WOOD_DARK, 0, 1);
    for (const dx of [-0.46, 0.46]) {
      for (const dz of [-0.6, 0.6]) {
        wood.taperedLimb([bx + dx, 0, bz + dz], [bx + dx, 0.7, bz + dz], 0.055, 0.062, WOOD_DARK, 8, false);
      }
    }
    const benchShadow = makeContactShadow(0.72, 0.88, 0.36, low ? 10 : 16);
    benchShadow.position.set(bx, 0.012, bz);
    root.add(benchShadow);

    // Wall shelves on both sides of chamber
    wood.roundedSlab(side * 2.48, 1.48, -1.96, 1.14, 0.085, 0.36, 0.02, WOOD_LIGHT, 0, 1);
    wood.roundedSlab(side * 2.48, 2.02, -1.96, 1.14, 0.085, 0.36, 0.02, WOOD, 0, 1);

    // Amber crystal wall sconces on inner pillars
    addWallSconce(metal, crystal, root, side * 2.66, 1.88, -1.16, side, low);
    if (!low) {
      addWallSconce(metal, crystal, root, side * 3.12, 1.96, 0.46, side, low);
    }
  }

  // Left workbench & shelf props
  addCrystalBasket(wood, crystal, -2.56, 0.77, 0.42, 1.05, low);
  addCeramicPot(wood, -2.68, 0.77, -0.18, 0.85, CLAY_LIGHT, low ? 8 : 14, false);
  addCrystalBasket(wood, crystal, -2.62, 1.52, -1.94, 0.75, low);
  addCeramicPot(wood, -2.18, 1.52, -1.94, 0.75, CLAY, low ? 8 : 12, true);
  addCeramicPot(wood, -2.54, 2.06, -1.94, 0.7, CLAY_LIGHT, low ? 8 : 12, false);

  // Right workbench & shelf props
  addCeramicPot(wood, 2.62, 0.77, 0.32, 1.08, CLAY, low ? 10 : 16, true);
  addCeramicPot(wood, 2.48, 0.77, -0.22, 0.82, CLAY_LIGHT, low ? 8 : 14, false);
  addCeramicPot(wood, 2.55, 1.52, -1.94, 0.72, CLAY_LIGHT, low ? 8 : 12, true);

  // Hanging blacksmith tools on left back wall beside hearth
  wood.roundedSlab(-1.78, 1.56, -2.26, 0.78, 0.07, 0.08, 0.015, WOOD_DARK, 0, 1);
  for (const tx of [-2.02, -1.86, -1.7, -1.54]) {
    metal.capsuleBetween([tx, 1.54, -2.2], [tx, 1.12, -2.2], 0.018, 0x626b78, 6, 3);
  }

  // --- 7. Ornate Brass-Trimmed Oak Trophy Shelf (back-right, completely clear of bell-curved chimney!) ---
  const rackX = 2.02;
  const rackY = 2.08;
  const rackZ = -1.78;
  wood.roundedSlab(rackX, rackY, rackZ, 1.38, 0.11, 0.28, 0.025, WOOD_DARK, 0, bevelSeg);
  metal.roundedSlab(rackX, rackY + 0.06, rackZ + 0.02, 1.42, 0.045, 0.3, 0.014, GOLD, 0, 1);
  for (const dx of [-0.5, 0.5]) {
    metal.taperedCurve(
      [
        [rackX + dx, rackY - 0.04, rackZ + 0.06],
        [rackX + dx, rackY - 0.16, rackZ - 0.02],
        [rackX + dx, rackY - 0.28, rackZ - 0.14],
      ],
      [0.024, 0.02, 0.018],
      BRASS,
      5,
      6,
    );
  }

  // Finalize static chamber meshes
  const stoneMesh = stone.finish("smooth", { roughness: 0.78, metalness: 0.03 });
  stoneMesh.name = "forge-architecture";
  const woodMesh = wood.finish("smooth", { roughness: 0.66, metalness: 0.04 });
  woodMesh.name = "forge-woodwork";
  const metalMesh = metal.finish("metal", {
    roughness: 0.34,
    metalness: 0.24,
    emissive: 0x3a260a,
    emissiveIntensity: 0.16,
  });
  metalMesh.name = "forge-fixtures";
  const crystalMesh = crystal.finish("crystal", {
    emissive: 0xffb84d,
    emissiveIntensity: 0.72,
    roughness: 0.18,
  });
  crystalMesh.name = "forge-crystals";
  const unlitMesh = unlit.finish("unlit");
  unlitMesh.name = "forge-recesses";
  root.add(stoneMesh, woodMesh, metalMesh, crystalMesh, unlitMesh);

  // --- 8. Layered Smooth Teardrop Hearth Flames & Glowing Coal Bed (LatheGeometry!) ---
  const hearth = new THREE.Group();
  hearth.name = "forge-hearth";
  hearth.position.set(0, 0.87, hz + 0.06);

  const coalMat = new THREE.MeshBasicMaterial({ color: 0xff6e1f });
  const coalBed = new THREE.Mesh(
    organicLathe(
      [
        [0.64, 0],
        [0.62, 0.07],
        [0.45, 0.12],
        [0.01, 0.14],
      ],
      low ? 12 : 20,
    ),
    coalMat,
  );
  hearth.add(coalBed);

  const hearthLogs = sculptBatch();
  hearthLogs.taperedLimb([-0.46, 0.05, 0.1], [0.38, 0.14, -0.08], 0.06, 0.055, 0x3b2218, 8);
  hearthLogs.taperedLimb([0.44, 0.05, 0.12], [-0.36, 0.15, -0.06], 0.058, 0.052, 0x47281b, 8);
  hearth.add(hearthLogs.finish("smooth", { roughness: 0.85 }));

  // Warm storybook Z-layered hearth flames with rich smooth vertical vertex-color gradients (no stark flat white triangle!)
  const flameVertexMat = new THREE.MeshBasicMaterial({ vertexColors: true });

  const outerFlameGeo = makeGradientFlameGeo(
    [
      [0.02, 0.0],
      [0.34, 0.06],
      [0.44, 0.22],
      [0.38, 0.42],
      [0.24, 0.64],
      [0.11, 0.85],
      [0.03, 0.99],
      [0.005, 1.07],
    ],
    low ? 12 : 22,
    0.09,
    0.02,
    1.0,
    1.0,
    0.56,
    0xe64618,
    FLAME_MID,
    FLAME_GOLD,
  );
  const outerFlame = new THREE.Mesh(outerFlameGeo, flameVertexMat);
  outerFlame.name = "forge-flame-outer";
  outerFlame.position.set(0, 0.06, -0.1);
  hearth.add(outerFlame);

  const innerFlameGeo = makeGradientFlameGeo(
    [
      [0.02, 0.0],
      [0.22, 0.05],
      [0.25, 0.18],
      [0.19, 0.36],
      [0.1, 0.54],
      [0.028, 0.68],
      [0.004, 0.74],
    ],
    low ? 12 : 20,
    -0.065,
    0.015,
    1.0,
    1.0,
    0.45,
    0xffaa2e,
    0xffe074,
    0xfff3b8,
  );
  const innerFlame = new THREE.Mesh(innerFlameGeo, flameVertexMat);
  innerFlame.name = "forge-flame-inner";
  innerFlame.position.set(0, 0.07, 0.2);
  hearth.add(innerFlame);

  const sideFlames: THREE.Mesh[] = [];
  for (const [sx, sz, bend, scaleH, cBot, cMid, cTop] of [
    [-0.31, 0.02, -0.08, 1.0, 0xe8531b, FLAME_MID, FLAME_GOLD],
    [0.31, 0.02, 0.08, 1.0, 0xf26c1e, 0xffa634, 0xffe27a],
    [0.0, 0.06, 0.05, 1.2, 0xf0651d, FLAME_GOLD, FLAME_CORE],
  ] as const) {
    const sfGeo = makeGradientFlameGeo(
      [
        [0.01, 0],
        [0.18, 0.05],
        [0.22, 0.17],
        [0.15, 0.36],
        [0.04, 0.55],
        [0.004, 0.63],
      ],
      low ? 10 : 16,
      bend,
      0.01,
      1.0,
      scaleH,
      0.5,
      cBot,
      cMid,
      cTop,
    );
    const sf = new THREE.Mesh(sfGeo, flameVertexMat);
    sf.position.set(sx, 0.07, sz);
    hearth.add(sf);
    sideFlames.push(sf);
  }

  const hearthGlow = makeSoftGlowDisc(1.58, 0xff9a2e, 0.44, low ? 18 : 28, true);
  hearthGlow.position.set(0, 0.52, 0.24);
  hearth.add(hearthGlow);
  root.add(hearth);

  // --- 9. Rotating Ornate Luminous Jade Rune Circle on Central Dais ---
  const runeRingGroup = new THREE.Group();
  runeRingGroup.name = "forge-rune-circle";
  runeRingGroup.position.set(0, 0.16, 0.25);

  const runeMat = new THREE.MeshBasicMaterial({
    color: JADE,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  const outerTorus = new THREE.Mesh(
    new THREE.TorusGeometry(1.26, 0.028, low ? 5 : 8, low ? 28 : 48).rotateX(Math.PI / 2),
    runeMat,
  );
  const midTorus = new THREE.Mesh(
    new THREE.TorusGeometry(1.02, 0.016, low ? 5 : 8, low ? 24 : 40).rotateX(Math.PI / 2),
    runeMat,
  );
  const innerTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.022, low ? 5 : 8, low ? 22 : 36).rotateX(Math.PI / 2),
    runeMat,
  );
  runeRingGroup.add(outerTorus, midTorus, innerTorus);

  const glyphCount = low ? 8 : 16;
  const glyphGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.055, 0.16, 0.02), {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 4,
  }).rotateX(-Math.PI / 2);
  const glyphs = new THREE.InstancedMesh(glyphGeo, runeMat, glyphCount);
  glyphs.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < glyphCount; i++) {
    const angle = (i / glyphCount) * Math.PI * 2;
    const rad = i % 2 === 0 ? 1.14 : 0.89;
    dummy.position.set(Math.cos(angle) * rad, 0.004, Math.sin(angle) * rad);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.scale.setScalar(i % 2 === 0 ? 1.0 : 0.78);
    dummy.updateMatrix();
    glyphs.setMatrixAt(i, dummy.matrix);
  }
  runeRingGroup.add(glyphs);

  const runeGlow = makeSoftGlowDisc(1.55, 0x4ff5be, 0.36, low ? 18 : 28, true);
  runeGlow.rotation.x = -Math.PI / 2;
  runeGlow.position.y = -0.004;
  runeRingGroup.add(runeGlow);

  root.add(runeRingGroup);

  return {
    root,
    hearth,
    hearthGlow,
    coalMat,
    outerFlame,
    innerFlame,
    sideFlames,
    runeRingGroup,
    runeGlow,
    runeMat,
  };
}
