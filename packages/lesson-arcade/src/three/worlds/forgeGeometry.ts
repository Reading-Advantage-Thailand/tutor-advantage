import * as THREE from "three";
import type { RelicKind } from "../../rune-forge-chamber/model";
import { makeContactShadow, organicLathe, roundedRectShape, sculptBatch, type SculptBatch } from "./forgeSculpt";

export { makeForgeChamber } from "./forgeChamber";
export { makeApprentice, makeEmberSpirit } from "./forgeCharacters";

const WOOD_BARK = 0x6b4328;
const WOOD_BARK_DARK = 0x4b2e1b;
const WOOD_TOP = 0xb98250;
const WOOD_RING = 0x8e5c35;
const OBSIDIAN = 0x444c57;
const IRON_TOP = 0x7c8694;
const IRON_EDGE = 0x5c6674;
const BRASS = 0xd9a648;
const GOLD = 0xf6ce64;
const JADE = 0x4fe8b8;
const JADE_BRIGHT = 0x9effdf;
const CRYSTAL_TIP = 0x7ef7db;
const SAPPHIRE = 0x58b0f2;
const GRIP_DARK = 0x49352b;
const FLAME_CORE = 0xfff3a6;
const FLAME_MID = 0xff932d;
const FLAME_TIP = 0xef5422;

/** Sculpt a flared, organically bark-fluted oak tree stump (NOT a plain cylinder!). */
function buildFlutedOakStump(organic: SculptBatch, low: boolean) {
  const seg = low ? 18 : 32;
  const stump = organicLathe(
    [
      [0.72, 0.0],
      [0.65, 0.07],
      [0.59, 0.18],
      [0.57, 0.31],
      [0.6, 0.41],
      [0.59, 0.44],
      [0.01, 0.44],
    ],
    seg,
  );

  // Add subtle organic radial bark flutes & flared root lobes around the circumference
  const pos = stump.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const r = Math.hypot(px, pz);
    if (r < 0.08) continue;
    const angle = Math.atan2(pz, px);
    const rootFactor = Math.max(0, 1 - py / 0.28);
    const barkWave = Math.sin(angle * 7 + 0.4) * 0.024 + Math.cos(angle * 11 - 0.8) * 0.014;
    const rootLobe = Math.sin(angle * 5) * 0.055 * rootFactor * rootFactor;
    const scale = (r + barkWave + rootLobe) / r;
    pos.setX(i, px * scale);
    pos.setZ(i, pz * scale);
  }
  pos.needsUpdate = true;
  stump.computeVertexNormals();
  organic.gradient(stump, WOOD_BARK_DARK, WOOD_BARK, 0.0, 0.44);

  // Cut sunlit oak top surface + painted concentric growth rings (matching anvil.webp!)
  organic.piece(new THREE.CylinderGeometry(0.575, 0.585, 0.024, seg), WOOD_TOP, 0, 0.436, 0);
  organic.piece(new THREE.TorusGeometry(0.41, 0.012, 5, seg).rotateX(Math.PI / 2), WOOD_RING, 0, 0.448, 0);
  organic.piece(new THREE.TorusGeometry(0.24, 0.01, 5, seg).rotateX(Math.PI / 2), WOOD_RING, 0, 0.448, 0);
}

/** Build the sculpted Arcane Anvil resting on its organically bark-fluted oak stump (matching anvil.webp!). */
export function makeAnvil(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-anvil";
  group.position.set(0, 0.14, 0.25);

  const woodBatch = sculptBatch();
  const bodyBatch = sculptBatch();
  const metalBatch = sculptBatch();

  buildFlutedOakStump(woodBatch, low);

  // --- Sculpted Profiled Anvil Silhouette (smooth beveled ExtrudeGeometry matching anvil.webp!) ---
  const profile = new THREE.Shape();
  // Start at left bottom foot, curve arch underneath waist, up right foot, sweeping hourglass waist, overhanging heel, flat face
  profile.moveTo(-0.42, 0.44);
  profile.lineTo(-0.18, 0.44);
  // Arched recess under the anvil base (iconic detail in anvil.webp!)
  profile.quadraticCurveTo(0.0, 0.56, 0.18, 0.44);
  profile.lineTo(0.44, 0.44);
  profile.lineTo(0.44, 0.52);
  // Graceful sweeping concave right waist up to overhanging heel
  profile.bezierCurveTo(0.26, 0.56, 0.22, 0.72, 0.58, 0.85);
  profile.lineTo(0.62, 0.94);
  // Flat top work face across to horn shoulder
  profile.lineTo(-0.36, 0.94);
  profile.lineTo(-0.46, 0.89);
  profile.lineTo(-0.46, 0.74);
  // Left curved waist down to left foot
  profile.bezierCurveTo(-0.26, 0.7, -0.24, 0.56, -0.42, 0.52);
  profile.closePath();

  const bevelSeg = low ? 2 : 4;
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 0.38,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.028,
    bevelSegments: bevelSeg,
    curveSegments: low ? 10 : 18,
  });
  bodyGeo.translate(0, 0, -0.19);
  bodyBatch.gradient(bodyGeo, OBSIDIAN, IRON_EDGE, 0.44, 0.96);

  // Polished steel top anvil face plate + recessed hardy hole on right heel
  metalBatch.roundedSlab(0.14, 0.955, 0, 0.96, 0.055, 0.44, 0.018, IRON_TOP, 0, bevelSeg);
  bodyBatch.roundedSlab(0.44, 0.982, 0, 0.09, 0.015, 0.09, 0.005, 0x22262d, 0, 1);

  // Smooth tapered slightly up-curved conical anvil horn pointing left (LatheGeometry!)
  const hornGeo = organicLathe(
    [
      [0.006, 0.0],
      [0.052, 0.08],
      [0.105, 0.22],
      [0.148, 0.38],
      [0.168, 0.52],
    ],
    low ? 12 : 22,
    0.045,
  );
  hornGeo.rotateZ(-Math.PI / 2);
  hornGeo.scale(1.0, 0.86, 0.92);
  metalBatch.piece(hornGeo, IRON_TOP, -0.94, 0.835, 0);

  // Thick beveled brass collar band around horn shoulder + gleaming gold rivets (matching anvil.webp!)
  metalBatch.roundedSlab(-0.34, 0.84, 0, 0.11, 0.265, 0.495, 0.022, BRASS, 0, bevelSeg);
  for (const rz of [-0.14, 0.0, 0.14]) {
    metalBatch.ellipsoid(-0.34, 0.982, rz, 0.024, 0.016, 0.024, GOLD, 8);
  }
  for (const ry of [0.76, 0.84, 0.92]) {
    metalBatch.ellipsoid(-0.34, ry, 0.254, 0.022, 0.022, 0.015, GOLD, 8);
  }
  // Brass clamp brackets bolting anvil feet onto oak stump
  for (const fx of [-0.33, 0.33]) {
    metalBatch.roundedSlab(fx, 0.46, 0.215, 0.095, 0.11, 0.09, 0.016, BRASS, 0, 1);
    metalBatch.ellipsoid(fx, 0.52, 0.22, 0.022, 0.016, 0.022, GOLD, 8);
  }

  group.add(
    woodBatch.finish("smooth", { roughness: 0.72 }),
    bodyBatch.finish("metal", { roughness: 0.44, metalness: 0.28 }),
    metalBatch.finish("metal", { roughness: 0.3, metalness: 0.3, emissive: 0x261d12, emissiveIntensity: 0.14 }),
  );

  // --- Sculpted Recessed Glowing Jade Rune Glyphs on Front Anvil Waist (matching anvil.webp!) ---
  const runeGlowMat = new THREE.MeshBasicMaterial({ color: JADE_BRIGHT });
  const runeGlyphs = new THREE.Group();
  runeGlyphs.name = "forge-anvil-runes";
  runeGlyphs.position.set(0.06, 0.71, 0.228);

  // Central luminous diamond rune + vertical stem + flanking arcane glyph strokes
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, 0.105);
  diamondShape.lineTo(0.068, 0.015);
  diamondShape.lineTo(0, -0.095);
  diamondShape.lineTo(-0.068, 0.015);
  diamondShape.closePath();
  const innerHole = new THREE.Path();
  innerHole.moveTo(0, 0.055);
  innerHole.lineTo(0.032, 0.015);
  innerHole.lineTo(0, -0.042);
  innerHole.lineTo(-0.032, 0.015);
  innerHole.closePath();
  diamondShape.holes.push(innerHole);

  const runeParts = new THREE.Group();
  const centerRune = new THREE.Mesh(
    new THREE.ExtrudeGeometry(diamondShape, { depth: 0.018, bevelEnabled: false }),
    runeGlowMat,
  );
  runeParts.add(centerRune);

  const strokeGeo = new THREE.CapsuleGeometry(0.014, 0.095, 3, 6);
  const strokes: readonly (readonly [x: number, y: number, rz: number, sy: number])[] = [
    [0, 0.015, 0, 0.35], // Center dot
    [-0.14, 0.03, 0.28, 1.0], // Left rune bar
    [-0.18, 0.075, -0.95, 0.65], // Left hook
    [-0.11, -0.055, 0.78, 0.6], // Lower-left rune diamond tick
    [0.14, 0.045, -0.32, 1.0], // Right rune bar
    [0.2, 0.085, 0.85, 0.75], // Right upper chevron
    [0.29, 0.095, -1.25, 0.85], // Heel rune streak
  ];
  for (const [sx, sy, rz, syScale] of strokes) {
    const m = new THREE.Mesh(strokeGeo, runeGlowMat);
    m.position.set(sx, sy, 0.009);
    m.rotation.z = rz;
    m.scale.set(1, syScale, 0.8);
    runeParts.add(m);
  }
  runeGlyphs.add(runeParts);
  group.add(runeGlyphs);

  // Soft dark contact shadow grounding the oak stump on the dais
  const shadow = makeContactShadow(0.84, 0.74, 0.48, low ? 14 : 24);
  shadow.position.set(0, 0.008, 0);
  group.add(shadow);

  const workSurface = new THREE.Object3D();
  workSurface.name = "forge-anvil-anchor";
  workSurface.position.set(0.06, 0.99, 0);
  group.add(workSurface);

  return { group, workSurface, runeGlowMat };
}

/** Build one handcrafted fantasy Masterwork Crystal Relic (matching relic.webp!). */
function buildRelicMesh(kind: RelicKind, scale: number, low: boolean): THREE.Group {
  const relic = new THREE.Group();
  const smooth = sculptBatch();
  const metal = sculptBatch();
  const crystal = sculptBatch();
  const glow = sculptBatch();

  const seg = low ? 8 : 14;

  if (kind === "sword") {
    // --- Crystal Rune Sword (matching relic.webp!) ---
    // Turned wrapped leather grip + spiral leather grip bands
    smooth.piece(
      organicLathe(
        [
          [0.036, -0.34],
          [0.044, -0.22],
          [0.04, -0.1],
        ],
        seg,
      ),
      GRIP_DARK,
    );
    for (const gy of [-0.28, -0.22, -0.16]) {
      metal.piece(new THREE.TorusGeometry(0.043, 0.008, 5, seg).rotateX(Math.PI / 2), 0x765c4a, 0, gy, 0);
    }
    // Gilded pommel collar + faceted sapphire pommel crystal!
    metal.piece(new THREE.CylinderGeometry(0.056, 0.048, 0.05, seg), GOLD, 0, -0.355, 0);
    crystal.piece(new THREE.OctahedronGeometry(0.088).scale(0.85, 1.12, 0.72), SAPPHIRE, 0, -0.44, 0);

    // Sweeping Winged Golden Crossguard (sleek feathered wings matching relic.webp!)
    const guardShape = new THREE.Shape();
    guardShape.moveTo(0, -0.12);
    guardShape.quadraticCurveTo(0.12, -0.1, 0.34, -0.05);
    guardShape.quadraticCurveTo(0.27, 0.01, 0.17, 0.0);
    guardShape.quadraticCurveTo(0.28, 0.06, 0.37, 0.11);
    guardShape.quadraticCurveTo(0.2, 0.11, 0.09, 0.04);
    guardShape.lineTo(0, 0.16);
    guardShape.lineTo(-0.09, 0.04);
    guardShape.quadraticCurveTo(-0.2, 0.11, -0.37, 0.11);
    guardShape.quadraticCurveTo(-0.28, 0.06, -0.17, 0.0);
    guardShape.quadraticCurveTo(-0.27, 0.01, -0.34, -0.05);
    guardShape.quadraticCurveTo(-0.12, -0.1, 0, -0.12);
    guardShape.closePath();

    const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: low ? 6 : 10,
    });
    guardGeo.translate(0, 0, -0.028);
    metal.piece(guardGeo, GOLD, 0, -0.04, 0);

    // Inset emerald-jade diamond gem in center of crossguard
    glow.piece(new THREE.OctahedronGeometry(0.052).scale(0.8, 1.15, 0.45), JADE_BRIGHT, 0, -0.035, 0.044);

    // Faceted Beveled Turquoise-Jade Crystal Blade (true 3D diamond crystal blade!)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.105, 0.04);
    bladeShape.lineTo(-0.092, 0.68);
    bladeShape.lineTo(0, 0.92);
    bladeShape.lineTo(0.092, 0.68);
    bladeShape.lineTo(0.105, 0.04);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.022,
      bevelSegments: 1,
    });
    bladeGeo.translate(0, 0, -0.013);
    crystal.gradient(bladeGeo, JADE, CRYSTAL_TIP, 0.04, 0.92);

    // Radiant glowing inner mint core spine running up the blade
    glow.piece(new THREE.OctahedronGeometry(0.046).scale(0.55, 7.6, 0.55), JADE_BRIGHT, 0, 0.46, 0);
  } else if (kind === "staff") {
    // --- Starlight Staff ---
    smooth.piece(
      organicLathe(
        [
          [0.032, -0.45],
          [0.038, 0.1],
          [0.046, 0.42],
        ],
        seg,
      ),
      WOOD_BARK,
    );
    metal.piece(new THREE.TorusGeometry(0.048, 0.014, 6, seg).rotateX(Math.PI / 2), GOLD, 0, 0.36, 0);
    metal.piece(new THREE.TorusGeometry(0.04, 0.012, 6, seg).rotateX(Math.PI / 2), GOLD, 0, -0.42, 0);
    // Golden crescent cradle holding orbiting star crystal
    metal.piece(new THREE.TorusGeometry(0.18, 0.028, low ? 6 : 10, low ? 14 : 24, Math.PI * 1.45).rotateZ(-0.7), GOLD, 0, 0.58, 0);
    crystal.piece(new THREE.OctahedronGeometry(0.145).scale(0.85, 1.25, 0.85), CRYSTAL_TIP, 0, 0.6, 0);
    glow.piece(new THREE.OctahedronGeometry(0.08), JADE_BRIGHT, 0, 0.6, 0);
  } else if (kind === "shield") {
    // --- Guardian Heater Shield ---
    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, -0.34);
    shieldShape.bezierCurveTo(0.24, -0.22, 0.3, 0.05, 0.28, 0.32);
    shieldShape.quadraticCurveTo(0, 0.39, -0.28, 0.32);
    shieldShape.bezierCurveTo(-0.3, 0.05, -0.24, -0.22, 0, -0.34);
    shieldShape.closePath();

    const shieldRim = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.018,
      bevelSegments: 2,
      curveSegments: low ? 8 : 14,
    });
    shieldRim.translate(0, 0, -0.024);
    metal.piece(shieldRim, GOLD, 0, 0.12, 0);

    const shieldCore = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.058,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.01,
      bevelSegments: 1,
      curveSegments: low ? 8 : 14,
    }).scale(0.84, 0.84, 1);
    shieldCore.translate(0, 0, -0.029);
    crystal.gradient(shieldCore, JADE, CRYSTAL_TIP, -0.28, 0.32, 0, 0.12, 0.014);

    glow.piece(new THREE.OctahedronGeometry(0.115).scale(0.82, 1.25, 0.45), JADE_BRIGHT, 0, 0.14, 0.06);
  } else if (kind === "spear") {
    // --- Wind Crystal Spear ---
    smooth.piece(
      organicLathe(
        [
          [0.028, -0.48],
          [0.034, 0.25],
          [0.04, 0.32],
        ],
        seg,
      ),
      WOOD_BARK,
    );
    metal.piece(new THREE.CylinderGeometry(0.058, 0.038, 0.12, seg), GOLD, 0, 0.33, 0);
    // Winged gold ferrule guards
    for (const side of [-1, 1] as const) {
      metal.taperedCurve(
        [
          [0, 0.34, 0],
          [side * 0.11, 0.39, 0],
          [side * 0.16, 0.46, 0],
        ],
        [0.024, 0.018, 0.006],
        GOLD,
        5,
        6,
      );
    }
    // Faceted elongated crystal leaf-spearhead
    const spearShape = new THREE.Shape();
    spearShape.moveTo(0, 0.36);
    spearShape.quadraticCurveTo(0.115, 0.52, 0, 0.92);
    spearShape.quadraticCurveTo(-0.115, 0.52, 0, 0.36);
    spearShape.closePath();
    const spearGeo = new THREE.ExtrudeGeometry(spearShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.016,
      bevelSegments: 1,
      curveSegments: 8,
    });
    spearGeo.translate(0, 0, -0.011);
    crystal.gradient(spearGeo, JADE, CRYSTAL_TIP, 0.36, 0.92);
    glow.piece(new THREE.OctahedronGeometry(0.045).scale(0.5, 4.2, 0.5), JADE_BRIGHT, 0, 0.6, 0);
  } else {
    // --- Flame-Jade Battleaxe ---
    smooth.piece(
      organicLathe(
        [
          [0.036, -0.44],
          [0.04, 0.48],
        ],
        seg,
      ),
      WOOD_BARK_DARK,
    );
    metal.ellipsoid(0, -0.45, 0, 0.052, 0.045, 0.052, GOLD, 10);
    metal.roundedSlab(0, 0.32, 0, 0.16, 0.22, 0.11, 0.024, GOLD, 0, 2);

    // Sweeping crescent twin crystal blades (left solar amber, right turquoise jade!)
    for (const [side, col, tipCol] of [
      [-1, FLAME_MID, FLAME_CORE],
      [1, JADE, CRYSTAL_TIP],
    ] as const) {
      const blade = new THREE.Shape();
      blade.moveTo(side * 0.06, 0.24);
      blade.quadraticCurveTo(side * 0.22, 0.14, side * 0.36, 0.1);
      blade.quadraticCurveTo(side * 0.44, 0.32, side * 0.36, 0.56);
      blade.quadraticCurveTo(side * 0.22, 0.5, side * 0.06, 0.4);
      blade.closePath();
      const geo = new THREE.ExtrudeGeometry(blade, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.014,
        bevelSegments: 1,
        curveSegments: 8,
      });
      geo.translate(0, 0, -0.012);
      crystal.gradient(geo, col, tipCol, 0.1, 0.56);
    }
    glow.piece(new THREE.OctahedronGeometry(0.06), JADE_BRIGHT, 0, 0.32, 0.06);
  }

  // Only finalize batches that received pieces
  if (kind !== "shield") {
    relic.add(smooth.finish("smooth", { roughness: 0.65 }));
  }
  relic.add(
    metal.finish("metal", { roughness: 0.28, metalness: 0.24, emissive: 0x4d330c, emissiveIntensity: 0.26 }),
    crystal.finish("crystal", { emissive: 0x3ef0be, emissiveIntensity: 0.56, roughness: 0.14 }),
    glow.finish("unlit"),
  );
  relic.scale.setScalar(scale);
  return relic;
}

/** Build the 4 evolving weapon stages resting flush on top of the anvil work surface. */
export function makeWeaponStages(low = false) {
  const group = new THREE.Group();
  group.name = "forge-weapon";
  group.position.set(0.08, 1.12, 0.25);

  const bevelSeg = low ? 1 : 2;

  // Stage 0: Sleek Beveled Arcane Iron Ore Ingot with embedded glowing jade crystal flecks
  const s0Metal = sculptBatch();
  const s0Crystal = sculptBatch();
  const ingotShape = new THREE.Shape();
  ingotShape.moveTo(-0.27, 0);
  ingotShape.lineTo(0.27, 0);
  ingotShape.lineTo(0.21, 0.105);
  ingotShape.lineTo(-0.21, 0.105);
  ingotShape.closePath();
  const ingotGeo = new THREE.ExtrudeGeometry(ingotShape, {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: bevelSeg,
  });
  ingotGeo.translate(0, 0.018, -0.075);
  s0Metal.gradient(ingotGeo, OBSIDIAN, IRON_TOP, 0, 0.13);
  s0Crystal.piece(new THREE.OctahedronGeometry(0.045).scale(1.4, 0.65, 0.9), JADE_BRIGHT, -0.09, 0.125, 0.02);
  s0Crystal.piece(new THREE.OctahedronGeometry(0.038).scale(1.3, 0.6, 0.8), JADE, 0.09, 0.12, -0.02);

  const stage0 = new THREE.Group();
  stage0.name = "forge-stage-0";
  stage0.add(
    s0Metal.finish("metal", { roughness: 0.38, metalness: 0.28 }),
    s0Crystal.finish("crystal", { emissive: 0x3ef0be, emissiveIntensity: 0.72 }),
  );
  group.add(stage0);

  // Stage 1: Glowing Molten Heated Blade Blank (smooth beveled molten bar + clean radiant top core!)
  const s1Hot = sculptBatch();
  const s1Core = sculptBatch();
  const blankShape = new THREE.Shape();
  blankShape.moveTo(-0.34, 0.018);
  blankShape.lineTo(0.26, 0.018);
  blankShape.lineTo(0.39, 0.068);
  blankShape.lineTo(0.26, 0.118);
  blankShape.lineTo(-0.34, 0.118);
  blankShape.closePath();
  const blankGeo = new THREE.ExtrudeGeometry(blankShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: bevelSeg,
  });
  blankGeo.translate(0, 0.0, -0.055);
  s1Hot.gradient(blankGeo, FLAME_TIP, FLAME_MID, 0, 0.13);
  s1Core.roundedSlab(-0.02, 0.072, 0.042, 0.48, 0.046, 0.08, 0.018, FLAME_CORE, 0, 1);

  const stage1 = new THREE.Group();
  stage1.name = "forge-stage-1";
  stage1.visible = false;
  stage1.add(
    s1Hot.finish("smooth", { emissive: 0xff621a, emissiveIntensity: 0.68, roughness: 0.35 }),
    s1Core.finish("unlit"),
  );
  group.add(stage1);

  // Stage 2: Tempered Rune-Etched Forged Blade resting horizontally on the anvil
  const s2Smooth = sculptBatch();
  const s2Metal = sculptBatch();
  const s2Glow = sculptBatch();
  s2Smooth.capsuleBetween([-0.46, 0.085, 0], [-0.26, 0.085, 0], 0.034, GRIP_DARK, 8, 4);
  s2Metal.roundedSlab(-0.22, 0.085, 0, 0.068, 0.24, 0.095, 0.018, GOLD, 0, 2);

  const tempBlade = new THREE.Shape();
  tempBlade.moveTo(-0.18, 0.028);
  tempBlade.lineTo(0.38, 0.038);
  tempBlade.lineTo(0.56, 0.085);
  tempBlade.lineTo(0.38, 0.132);
  tempBlade.lineTo(-0.18, 0.142);
  tempBlade.closePath();
  const tempGeo = new THREE.ExtrudeGeometry(tempBlade, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.016,
    bevelSegments: 1,
  });
  tempGeo.translate(0, 0, -0.015);
  s2Metal.gradient(tempGeo, 0x8ea7bd, 0xd4e6f5, 0.028, 0.142);
  s2Glow.capsuleBetween([-0.1, 0.086, 0.03], [0.36, 0.086, 0.03], 0.018, JADE_BRIGHT, 6, 3);

  const stage2 = new THREE.Group();
  stage2.name = "forge-stage-2";
  stage2.visible = false;
  stage2.add(
    s2Smooth.finish("smooth"),
    s2Metal.finish("metal", { roughness: 0.28, metalness: 0.28, emissive: 0x222c38, emissiveIntensity: 0.16 }),
    s2Glow.finish("unlit"),
  );
  group.add(stage2);

  // Stage 3: Masterwork Crystal Relic (one prebuilt handcrafted group per RelicKind)
  const stage3 = new THREE.Group();
  stage3.name = "forge-stage-3";
  stage3.visible = false;
  const relicMeshes: Record<RelicKind, THREE.Group> = {
    sword: buildRelicMesh("sword", 0.96, low),
    staff: buildRelicMesh("staff", 0.96, low),
    shield: buildRelicMesh("shield", 0.96, low),
    spear: buildRelicMesh("spear", 0.96, low),
    axe: buildRelicMesh("axe", 0.96, low),
  };
  for (const [kind, mesh] of Object.entries(relicMeshes)) {
    mesh.name = `forge-masterwork-${kind}`;
    mesh.visible = kind === "sword";
    stage3.add(mesh);
  }
  group.add(stage3);

  return { group, stage0, stage1, stage2, stage3, relicMeshes };
}

/** Build the Trophy Rack holding up to 5 gleaming miniature forged Masterwork Relics. */
export function makeTrophyRack(low = false) {
  const group = new THREE.Group();
  group.name = "forge-trophy-rack";
  group.position.set(2.02, 2.34, -1.76);

  const kinds: readonly RelicKind[] = ["sword", "staff", "shield", "spear", "axe"];
  const trophies = kinds.map((kind, index) => {
    const mesh = buildRelicMesh(kind, 0.36, low);
    mesh.name = `forge-trophy-${index}`;
    mesh.position.set(-0.44 + index * 0.22, 0, 0);
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  });

  const anchor = new THREE.Object3D();
  anchor.name = "forge-trophy-anchor";
  anchor.position.set(0, 0.04, 0);
  group.add(anchor);

  return { group, trophies, anchor };
}
