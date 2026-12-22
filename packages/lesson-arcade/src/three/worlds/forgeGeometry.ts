import * as THREE from "three";
import type { RelicKind } from "../../rune-forge-chamber/model";
import { paintedGeometry } from "../paintedGeometry";

const STONE_DARK = 0x4b3f39;
const STONE_MID = 0x736254;
const STONE_LIGHT = 0x9b8672;
const FLOOR_WARM = 0x876f5a;
const FLOOR_DARK = 0x5c4a3e;
const WOOD = 0x7a5136;
const WOOD_DARK = 0x543726;
const OBSIDIAN = 0x3a424d;
const IRON = 0x5d6775;
const BRASS = 0xd9a748;
const GOLD = 0xf4cc64;
const JADE = 0x55e8ba;
const JADE_BRIGHT = 0xa9ffdf;
const CRYSTAL_TIP = 0x7df5d7;
const TUNIC = 0x3b7b59;
const APRON = 0x9c673d;
const SKIN = 0xf5caa4;
const HAIR = 0x6f4328;
const FLAME_CORE = 0xffe478;
const FLAME_MID = 0xff942d;
const FLAME_TIP = 0xef5824;

function radialLathe(points: readonly [number, number][], segments: number) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

export function makeForgeChamber(low: boolean) {
  const root = new THREE.Group();
  root.name = "forge-chamber";

  const arch = paintedGeometry();
  const seg = low ? 10 : 18;

  // Stone floor slab & decorative tiles
  arch.box(0, -0.09, 0.2, 8.2, 0.18, 5.4, FLOOR_DARK);
  const tileCols = low ? 5 : 8;
  for (let ix = 0; ix < tileCols; ix++) {
    const x = -3.2 + (ix + 0.5) * (6.4 / tileCols);
    arch.box(x, 0.004, 1.35, 6.0 / tileCols - 0.08, 0.02, 0.9, ix % 2 ? FLOOR_WARM : STONE_MID);
    arch.box(x, 0.004, -0.95, 6.0 / tileCols - 0.08, 0.02, 0.9, ix % 2 ? STONE_MID : FLOOR_WARM);
  }

  // Central raised circular stone dais
  arch.piece(new THREE.CylinderGeometry(1.42, 1.54, 0.12, seg), STONE_LIGHT, 0, 0.06, 0.15);
  arch.piece(new THREE.CylinderGeometry(1.24, 1.28, 0.14, seg), STONE_DARK, 0, 0.065, 0.15);

  // Back masonry wall
  arch.box(0, 1.8, -2.25, 8.2, 3.8, 0.28, STONE_DARK);
  arch.box(-2.6, 1.45, -2.08, 2.3, 2.9, 0.16, STONE_MID);
  arch.box(2.6, 1.45, -2.08, 2.3, 2.9, 0.16, STONE_MID);

  // Central vaulted hearth surround & chimney hood
  arch.box(0, 0.34, -1.78, 2.25, 0.68, 0.72, STONE_LIGHT);
  arch.box(-0.92, 1.05, -1.76, 0.44, 0.92, 0.68, STONE_MID);
  arch.box(0.92, 1.05, -1.76, 0.44, 0.92, 0.68, STONE_MID);
  // Hearth arch lintel & tapered chimney
  arch.box(0, 1.56, -1.76, 2.28, 0.34, 0.7, STONE_LIGHT);
  arch.piece(new THREE.CylinderGeometry(0.68, 1.18, 1.1, 4).rotateY(Math.PI / 4), STONE_MID, 0, 2.22, -1.82);
  arch.box(0, 3.05, -1.86, 1.05, 0.75, 0.62, STONE_DARK);
  // Dark interior firebox recess
  arch.box(0, 0.95, -1.98, 1.46, 0.95, 0.22, 0x241715);
  // Firewood log storage recess under hearth
  arch.box(0, 0.18, -1.46, 1.18, 0.32, 0.2, 0x2d1d17);
  for (const lx of [-0.34, 0, 0.34]) {
    arch.piece(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 6).rotateX(Math.PI / 2), WOOD_DARK, lx, 0.15, -1.46);
  }

  // Vaulted stone pillars & overhead ribs on left and right
  for (const side of [-1, 1]) {
    arch.box(side * 3.15, 1.55, -1.15, 0.64, 3.1, 0.64, STONE_LIGHT);
    arch.box(side * 3.15, 0.2, -1.15, 0.76, 0.4, 0.76, STONE_MID);
    arch.box(side * 3.45, 1.65, 0.75, 0.62, 3.3, 0.62, STONE_MID);
    // Stone arch rib spanning toward ceiling center
    const steps = low ? 4 : 6;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const angle = THREE.MathUtils.lerp(0.22, Math.PI * 0.48, t);
      const ax = side * Math.cos(angle) * 3.15;
      const ay = 2.05 + Math.sin(angle) * 1.42;
      arch.box(ax, ay, -1.05, 0.72, 0.28, 0.46, i % 2 ? STONE_LIGHT : STONE_MID, side * (angle - Math.PI / 2));
    }
    // Side wooden workbenches with tools & crystal baskets
    arch.box(side * 2.55, 0.56, 0.32, 0.95, 0.1, 1.25, WOOD);
    arch.box(side * 2.55, 0.26, -0.18, 0.85, 0.52, 0.12, WOOD_DARK);
    arch.box(side * 2.55, 0.26, 0.82, 0.85, 0.52, 0.12, WOOD_DARK);
    // Wall shelves
    arch.box(side * 2.6, 1.45, -1.86, 1.15, 0.09, 0.32, WOOD);
    // Sconce bracket on pillar
    arch.box(side * 2.79, 1.78, -1.05, 0.18, 0.12, 0.12, BRASS);
  }

  // Trophy rack wooden bar on back-right wall
  arch.box(2.05, 2.02, -1.85, 1.75, 0.14, 0.22, WOOD_DARK);
  arch.box(2.05, 2.09, -1.83, 1.78, 0.05, 0.24, BRASS);

  const staticMesh = arch.finish();
  staticMesh.name = "forge-architecture";
  root.add(staticMesh);

  // Glowing amber crystal sconces on left & right pillars
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe291 });
  const lanternGeo = new THREE.OctahedronGeometry(0.14);
  for (const side of [-1, 1]) {
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.scale.set(0.68, 1.4, 0.68);
    lantern.position.set(side * 2.72, 1.97, -1.05);
    root.add(lantern);
  }

  // Glowing ember bed + dynamic hearth flames
  const hearth = new THREE.Group();
  hearth.name = "forge-hearth";
  hearth.position.set(0, 0.7, -1.78);

  const coalMat = new THREE.MeshBasicMaterial({ color: 0xff6e1f });
  const coalBed = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.65, 0.12, low ? 8 : 14), coalMat);
  hearth.add(coalBed);

  const outerFlameMat = new THREE.MeshBasicMaterial({ color: FLAME_MID });
  const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.86, low ? 6 : 9), outerFlameMat);
  outerFlame.name = "forge-flame-outer";
  outerFlame.position.set(0, 0.44, 0.02);
  hearth.add(outerFlame);

  const innerFlameMat = new THREE.MeshBasicMaterial({ color: FLAME_CORE });
  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.56, low ? 5 : 8), innerFlameMat);
  innerFlame.name = "forge-flame-inner";
  innerFlame.position.set(0, 0.31, 0.08);
  hearth.add(innerFlame);

  const sideFlames: THREE.Mesh[] = [];
  for (const sx of [-0.28, 0.28]) {
    const sideFlame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 5), outerFlameMat);
    sideFlame.position.set(sx, 0.24, 0.06);
    sideFlame.rotation.z = sx > 0 ? -0.18 : 0.18;
    hearth.add(sideFlame);
    sideFlames.push(sideFlame);
  }
  root.add(hearth);

  // Rotating jade rune circle on central dais
  const runeRingGroup = new THREE.Group();
  runeRingGroup.name = "forge-rune-circle";
  runeRingGroup.position.set(0, 0.145, 0.15);

  const runeMat = new THREE.MeshBasicMaterial({
    color: JADE,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const outerTorus = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.032, 4, low ? 20 : 36).rotateX(Math.PI / 2),
    runeMat,
  );
  const innerTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.024, 4, low ? 16 : 28).rotateX(Math.PI / 2),
    runeMat,
  );
  runeRingGroup.add(outerTorus, innerTorus);

  // Glyph ticks around the jade rune circle
  const glyphCount = low ? 6 : 12;
  const glyphGeo = new THREE.BoxGeometry(0.06, 0.015, 0.18);
  const glyphs = new THREE.InstancedMesh(glyphGeo, runeMat, glyphCount);
  glyphs.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < glyphCount; i++) {
    const angle = (i / glyphCount) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 0.94, 0, Math.sin(angle) * 0.94);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    glyphs.setMatrixAt(i, dummy.matrix);
  }
  runeRingGroup.add(glyphs);
  root.add(runeRingGroup);

  return {
    root,
    hearth,
    coalMat,
    outerFlame,
    innerFlame,
    sideFlames,
    runeRingGroup,
    runeMat,
  };
}

export function makeAnvil(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-anvil";
  group.position.set(0, 0.13, 0.15);

  const parts = paintedGeometry();
  const seg = low ? 8 : 14;

  // Oak tree stump base
  parts.piece(new THREE.CylinderGeometry(0.56, 0.64, 0.42, seg), WOOD, 0, 0.21, 0);
  parts.piece(new THREE.CylinderGeometry(0.57, 0.58, 0.06, seg), WOOD_DARK, 0, 0.41, 0);

  // Obsidian-and-iron anvil feet, waist, top face, and horn
  parts.box(0, 0.49, 0, 0.78, 0.14, 0.46, OBSIDIAN);
  parts.box(0, 0.66, 0, 0.46, 0.24, 0.34, OBSIDIAN);
  parts.box(0.04, 0.84, 0, 0.94, 0.18, 0.44, IRON);
  // Horn pointing left
  parts.piece(
    new THREE.ConeGeometry(0.14, 0.46, low ? 6 : 10).rotateZ(Math.PI / 2),
    IRON,
    -0.63,
    0.84,
    0,
  );
  // Brass bands & rivets
  parts.box(-0.34, 0.84, 0, 0.1, 0.21, 0.47, BRASS);
  parts.box(0.42, 0.49, 0, 0.08, 0.16, 0.49, BRASS);
  parts.box(-0.34, 0.49, 0, 0.08, 0.16, 0.49, BRASS);

  const mesh = parts.finish();
  group.add(mesh);

  // Glowing jade rune inlays carved on front face of anvil
  const runeGlowMat = new THREE.MeshBasicMaterial({ color: JADE_BRIGHT });
  const runeInlay = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.025), runeGlowMat);
  runeInlay.position.set(0.08, 0.68, 0.18);
  group.add(runeInlay);

  const workSurface = new THREE.Object3D();
  workSurface.name = "forge-anvil-anchor";
  workSurface.position.set(0.02, 0.96, 0);
  group.add(workSurface);

  return { group, workSurface, runeGlowMat };
}

export function makeApprentice(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-apprentice";
  group.position.set(-1.18, 0.13, 0.28);
  group.rotation.y = 0.42;

  const body = paintedGeometry();
  const seg = low ? 7 : 11;

  // Boots & legs
  body.box(-0.12, 0.16, 0, 0.16, 0.32, 0.2, WOOD_DARK);
  body.box(0.12, 0.16, 0, 0.16, 0.32, 0.2, WOOD_DARK);
  body.box(-0.12, 0.42, 0, 0.15, 0.22, 0.18, 0x2b5a42);
  body.box(0.12, 0.42, 0, 0.15, 0.22, 0.18, 0x2b5a42);

  // Forest-green tunic + warm leather apron
  body.box(0, 0.78, 0, 0.48, 0.54, 0.32, TUNIC);
  body.box(0, 0.72, 0.15, 0.38, 0.56, 0.08, APRON);
  body.box(0, 0.67, 0.17, 0.44, 0.07, 0.08, WOOD_DARK); // Belt
  body.box(0, 0.67, 0.21, 0.11, 0.09, 0.04, BRASS); // Buckle

  // Left resting arm on hip
  body.beam([-0.26, 0.96, 0.02], [-0.36, 0.72, 0.05], 0.075, TUNIC, 0.065, 6);
  body.piece(new THREE.DodecahedronGeometry(0.07), APRON, -0.34, 0.66, 0.08);

  // Head, hair & brass goggles
  body.piece(new THREE.SphereGeometry(0.24, seg, low ? 6 : 8), SKIN, 0, 1.24, 0.02);
  body.piece(new THREE.SphereGeometry(0.26, seg, low ? 6 : 8), HAIR, 0, 1.32, -0.02);
  // Goggles band & twin lenses
  body.box(0, 1.38, 0.14, 0.42, 0.07, 0.16, WOOD_DARK);
  for (const gx of [-0.1, 0.1]) {
    body.piece(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 8).rotateX(Math.PI / 2), BRASS, gx, 1.39, 0.21);
    body.piece(new THREE.CylinderGeometry(0.05, 0.05, 0.075, 8).rotateX(Math.PI / 2), JADE_BRIGHT, gx, 1.39, 0.22);
  }
  // Eyes
  for (const ex of [-0.08, 0.08]) {
    body.piece(new THREE.SphereGeometry(0.026, 5, 5), 0x2c1b15, ex, 1.24, 0.23);
  }

  const torso = body.finish();
  group.add(torso);

  // Articulated hammer arm pivoting at right shoulder
  const hammerPivot = new THREE.Group();
  hammerPivot.name = "forge-hammer-arm";
  hammerPivot.position.set(0.28, 0.98, 0.04);

  const armParts = paintedGeometry();
  armParts.beam([0, 0, 0], [0.24, 0.22, 0.08], 0.075, TUNIC, 0.065, 6);
  armParts.piece(new THREE.DodecahedronGeometry(0.075), APRON, 0.26, 0.24, 0.09);
  // Hammer handle
  armParts.beam([0.24, 0.14, 0.08], [0.42, 0.62, 0.12], 0.036, WOOD, 0.034, 6);
  // Gold & jade rune hammer head
  armParts.box(0.45, 0.64, 0.13, 0.34, 0.17, 0.17, GOLD, -0.25);
  armParts.box(0.56, 0.61, 0.13, 0.12, 0.15, 0.15, JADE, -0.25);

  hammerPivot.add(armParts.finish());
  group.add(hammerPivot);

  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.9, 0);
  group.add(anchor);

  return { group, torso, hammerPivot, anchor };
}

export function makeEmberSpirit(low: boolean) {
  const group = new THREE.Group();
  group.name = "forge-ember";
  group.position.set(1.22, 0.78, 0.18);

  const body = paintedGeometry();
  const seg = low ? 8 : 14;
  // Teardrop flame spirit body
  body.piece(
    radialLathe(
      [
        [0.01, -0.22],
        [0.18, -0.18],
        [0.29, -0.04],
        [0.27, 0.12],
        [0.16, 0.27],
        [0.02, 0.44],
      ],
      seg,
    ),
    FLAME_MID,
    0,
    0,
    0,
  );
  // Bright inner belly highlight & side tufts
  body.piece(new THREE.SphereGeometry(0.18, 7, 6), FLAME_CORE, 0, -0.02, 0.13);
  body.piece(new THREE.ConeGeometry(0.09, 0.22, 5).rotateZ(0.5), FLAME_TIP, -0.18, 0.22, -0.02);
  body.piece(new THREE.ConeGeometry(0.08, 0.2, 5).rotateZ(-0.45), FLAME_TIP, 0.17, 0.24, -0.02);
  // Expressive eyes
  for (const ex of [-0.09, 0.09]) {
    body.piece(new THREE.SphereGeometry(0.036, 6, 5), 0x3b1b11, ex, 0.04, 0.26);
  }
  const spriteMesh = body.finish(true);
  group.add(spriteMesh);

  // Articulated leather-and-brass bellows wings
  const wings: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(side * 0.22, 0.06, -0.08);
    const w = paintedGeometry();
    w.piece(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6).rotateX(Math.PI / 2), BRASS, 0, 0, 0);
    w.box(side * 0.18, 0.08, -0.02, 0.34, 0.19, 0.03, 0xa87d56, side * 0.35);
    w.beam([0, 0, 0], [side * 0.34, 0.18, -0.02], 0.018, WOOD_DARK, 0.014, 5);
    wing.add(w.finish());
    group.add(wing);
    wings.push(wing);
  }

  // Puff fireball emitted toward anvil on strike
  const puffMat = new THREE.MeshBasicMaterial({ color: FLAME_CORE, transparent: true, opacity: 0.9 });
  const flamePuff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14), puffMat);
  flamePuff.name = "forge-ember-puff";
  flamePuff.visible = false;
  group.add(flamePuff);

  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.05, 0);
  group.add(anchor);

  return { group, wings, flamePuff, puffMat, anchor };
}

function buildRelicMesh(kind: RelicKind, scale = 1): THREE.Mesh {
  const part = paintedGeometry();
  if (kind === "sword") {
    // Crystal Sword Relic (matches relic.webp)
    part.box(0, -0.22, 0, 0.07, 0.26, 0.06, 0x3f3644); // Grip
    part.piece(new THREE.OctahedronGeometry(0.075), 0x4ca2e8, 0, -0.37, 0); // Pommel
    part.box(0, -0.08, 0, 0.42, 0.08, 0.09, GOLD); // Winged crossguard
    part.box(-0.18, -0.04, 0, 0.14, 0.06, 0.07, BRASS, 0.4);
    part.box(0.18, -0.04, 0, 0.14, 0.06, 0.07, BRASS, -0.4);
    part.box(0, 0.29, 0, 0.16, 0.66, 0.055, JADE); // Crystal blade
    part.piece(new THREE.ConeGeometry(0.115, 0.24, 4).rotateY(Math.PI / 4), CRYSTAL_TIP, 0, 0.72, 0); // Point
  } else if (kind === "staff") {
    // Starlight Staff
    part.beam([0, -0.38, 0], [0, 0.45, 0], 0.036, WOOD, 0.042, 6);
    part.piece(new THREE.TorusGeometry(0.14, 0.03, 5, 10), GOLD, 0, 0.56, 0);
    part.piece(new THREE.OctahedronGeometry(0.13), CRYSTAL_TIP, 0, 0.56, 0);
  } else if (kind === "shield") {
    // Guardian Shield
    part.box(0, 0.12, 0, 0.46, 0.54, 0.08, JADE);
    part.box(0, 0.12, 0.03, 0.5, 0.58, 0.04, GOLD);
    part.piece(new THREE.OctahedronGeometry(0.13), CRYSTAL_TIP, 0, 0.14, 0.08);
  } else if (kind === "spear") {
    // Wind Spear
    part.beam([0, -0.42, 0], [0, 0.34, 0], 0.032, WOOD, 0.032, 6);
    part.box(0, 0.34, 0, 0.16, 0.07, 0.08, GOLD);
    part.piece(new THREE.ConeGeometry(0.12, 0.46, 4).rotateY(Math.PI / 4), CRYSTAL_TIP, 0, 0.6, 0);
  } else {
    // Flame Axe
    part.beam([0, -0.38, 0], [0, 0.44, 0], 0.038, WOOD_DARK, 0.042, 6);
    part.box(0, 0.34, 0, 0.16, 0.18, 0.1, GOLD);
    part.box(-0.22, 0.36, 0, 0.28, 0.34, 0.055, FLAME_MID, 0.15);
    part.box(0.22, 0.36, 0, 0.28, 0.34, 0.055, JADE, -0.15);
  }
  const mesh = part.finish();
  mesh.scale.setScalar(scale);
  return mesh;
}

export function makeWeaponStages() {
  const group = new THREE.Group();
  group.name = "forge-weapon";
  group.position.set(0.02, 1.09, 0.15);

  // Stage 0: Raw Ingot
  const s0 = paintedGeometry();
  s0.box(0, 0.07, 0, 0.54, 0.14, 0.2, IRON);
  s0.box(0, 0.14, 0, 0.44, 0.05, 0.14, 0x7b8594);
  const stage0 = s0.finish();
  stage0.name = "forge-stage-0";
  group.add(stage0);

  // Stage 1: Glowing Blank (molten heated bar)
  const s1 = paintedGeometry();
  s1.box(0, 0.07, 0, 0.72, 0.11, 0.16, FLAME_TIP);
  s1.box(0, 0.09, 0, 0.58, 0.07, 0.11, FLAME_CORE);
  const stage1 = s1.finish(true);
  stage1.name = "forge-stage-1";
  stage1.visible = false;
  group.add(stage1);

  // Stage 2: Tempered Blade (shaped metal + brass crossguard + jade runes)
  const s2 = paintedGeometry();
  s2.box(-0.34, 0.08, 0, 0.2, 0.06, 0.06, WOOD_DARK);
  s2.box(-0.22, 0.08, 0, 0.07, 0.26, 0.09, GOLD);
  s2.box(0.14, 0.08, 0, 0.66, 0.13, 0.06, 0x8ea3b5);
  s2.box(0.14, 0.11, 0, 0.52, 0.05, 0.075, JADE);
  s2.piece(new THREE.ConeGeometry(0.09, 0.2, 4).rotateZ(-Math.PI / 2), FLAME_CORE, 0.54, 0.08, 0);
  const stage2 = s2.finish();
  stage2.name = "forge-stage-2";
  stage2.visible = false;
  group.add(stage2);

  // Stage 3: Masterwork Crystal Relic (one prebuilt mesh per RelicKind, toggled via visible)
  const stage3 = new THREE.Group();
  stage3.name = "forge-stage-3";
  stage3.visible = false;
  const relicMeshes: Record<RelicKind, THREE.Mesh> = {
    sword: buildRelicMesh("sword", 0.92),
    staff: buildRelicMesh("staff", 0.92),
    shield: buildRelicMesh("shield", 0.92),
    spear: buildRelicMesh("spear", 0.92),
    axe: buildRelicMesh("axe", 0.92),
  };
  for (const [kind, mesh] of Object.entries(relicMeshes)) {
    mesh.name = `forge-masterwork-${kind}`;
    mesh.visible = kind === "sword";
    stage3.add(mesh);
  }
  group.add(stage3);

  return { group, stage0, stage1, stage2, stage3, relicMeshes };
}

export function makeTrophyRack() {
  const group = new THREE.Group();
  group.name = "forge-trophy-rack";
  group.position.set(2.05, 2.28, -1.78);

  const kinds: readonly RelicKind[] = ["sword", "staff", "shield", "spear", "axe"];
  const trophies = kinds.map((kind, index) => {
    const mesh = buildRelicMesh(kind, 0.44);
    mesh.name = `forge-trophy-${index}`;
    mesh.position.set(-0.68 + index * 0.34, 0, 0);
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  });

  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.05, 0);
  group.add(anchor);

  return { group, trophies, anchor };
}
