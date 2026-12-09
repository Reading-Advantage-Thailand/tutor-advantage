import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { border, facet, gem, ring, spark, type XY } from "./runeArt";
import {
  RUNE_ENEMY_CAST,
  RUNE_SHIELD_POINT,
  RUNE_SPELL_COLORS,
  runePadPoint,
  type RunePoint,
  type RuneTone,
  runeBattleFrame,
} from "./runeLayout";

function halo(radius: number, color: number, opacity: number) {
  const positions: number[] = [],
    colors: number[] = [],
    rgb = new T.Color(color);
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10,
      b = a + Math.PI / 10;
    positions.push(
      0,
      0,
      0,
      Math.cos(a) * radius,
      Math.sin(a) * radius,
      0,
      Math.cos(b) * radius,
      Math.sin(b) * radius,
      0,
    );
    for (const alpha of [opacity, 0, 0]) colors.push(rgb.r, rgb.g, rgb.b, alpha);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  return new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  );
}
function bolt(tone: RuneTone) {
  const art = paintedGeometry(),
    color = RUNE_SPELL_COLORS[tone],
    enemy = tone === "ember";
  if (enemy) {
    const shape: XY[] = [
      [0.203, 0.015],
      [0.098, 0.135],
      [-0.037, 0.16],
      [-0.169, 0.086],
      [-0.211, 0.021],
      [-0.139, -0.115],
      [-0.035, -0.151],
      [0.121, -0.107],
    ];
    facet(art, 0, 0, 0, shape, [0.008, 0.027], 0.085, [0xffbf79, 0xf5805b, 0xc35d63, 0xffc286]);
    border(art, 0, 0, 0.006, shape, 0.013, 0xe6804f);
    facet(
      art,
      0,
      0,
      0.089,
      [
        [0.124, 0.005],
        [-0.019, 0.097],
        [-0.073, 0.041],
        [-0.081, -0.061],
        [-0.003, -0.078],
      ],
      [0, 0],
      0.018,
      [0xffdfa0, 0xffefa2, 0xffcb7f],
    );
    for (const s of [-1, 1])
      facet(
        art,
        0,
        0,
        0,
        [
          [-0.085, s * 0.12],
          [-0.29, s * 0.17],
          [-0.194, s * 0.041],
        ],
        [-0.16, s * 0.1],
        0.017,
        [0xff9d54],
      );
  } else {
    const width = tone === "reflect" ? 0.32 : 0.24;
    const outline: XY[] = [
      [width, 0.002],
      [0.016, 0.115],
      [-0.061, 0.066],
      [-0.189, 0.087],
      [-0.126, 0],
      [-0.197, -0.088],
      [-0.024, -0.051],
      [0.057, -0.085],
    ];
    facet(art, 0, 0, 0, outline, [-0.017, 0.007], 0.088, [color, 0xe4fff5, color, color, 0xffffff, color]);
    if (tone === "reflect")
      for (const s of [-1, 1])
        facet(
          art,
          -0.05,
          0,
          -0.008,
          [
            [0, s * 0.084],
            [-0.27, s * 0.178],
            [-0.13, s * 0.025],
          ],
          [-0.11, s * 0.084],
          0.014,
          [0x94fff4, 0x41c6d1],
        );
    gem(art, 0.036, 0.004, 0.08, 0.118, 0.027, 0.021, 0xffffde);
  }
  return art.finish(true);
}
function shield() {
  const root = new T.Group(),
    rim = paintedGeometry(),
    pane = paintedGeometry();
  const pts: XY[] = [
    [0, 0.55],
    [0.325, 0.39],
    [0.416, 0.11],
    [0.352, -0.225],
    [0.209, -0.4],
    [0, -0.544],
    [-0.213, -0.409],
    [-0.353, -0.212],
    [-0.416, 0.122],
    [-0.316, 0.393],
  ];
  facet(pane, 0, 0, 0, pts, [-0.045, 0.046], 0.175, [0x509dab, 0x67c9c9, 0x69b5c9, 0x4789b2, 0x3672a2, 0x66b9c8]);
  const glass = pane.finish(true);
  glass.material.transparent = true;
  glass.material.opacity = 0.62;
  glass.material.depthWrite = false;
  glass.material.forceSinglePass = true;
  border(rim, 0, 0, 0.012, pts, 0.026, 0xbaeee1);
  border(
    rim,
    0,
    0,
    0.04,
    pts.map(([x, y]) => [x * 0.89, y * 0.88]),
    0.012,
    0x83e8e2,
  );
  const glyph: XY[] = [
    [0, 0.226],
    [0.17, 0.116],
    [0.118, -0.109],
    [0, -0.212],
    [-0.137, -0.109],
    [-0.17, 0.116],
  ];
  border(rim, 0, 0, 0.192, glyph, 0.023, 0xe7fff0);
  spark(rim, 0, 0.024, 0.214, 0.1, 0xffecab);
  root.add(glass, rim.finish(true));
  root.name = "rune-shield";
  return root;
}
function burst(kind: "strike" | "catch" | "hit") {
  const art = paintedGeometry(),
    accent = kind === "hit" ? 0xee765f : kind === "catch" ? 0x82efe5 : 0xffd483;
  ring(art, 0, 0, 0, 0.235, 0.016, accent, kind === "hit" ? 8 : 12);
  if (kind === "hit") {
    const left: XY[] = [
      [-0.012, 0.071],
      [-0.092, 0.142],
      [-0.18, 0.117],
      [-0.205, 0.034],
      [-0.159, -0.042],
      [-0.016, -0.175],
      [-0.066, -0.013],
      [-0.015, 0.014],
    ];
    facet(art, -0.045, 0.019, 0.026, left, [-0.105, 0.032], 0.031, [0xff9c84, 0xdb6470, 0xffb59c]);
    facet(
      art,
      0.038,
      0.021,
      0.025,
      left.map(([x, y]) => [-x, y]),
      [0.106, 0.022],
      0.03,
      [0xe17170, 0xffa58c],
    );
  } else if (kind === "catch") {
    spark(art, 0, 0, 0.03, 0.18, 0xeafff5);
  } else spark(art, 0, 0, 0.032, 0.254, 0xfff4bc);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI * 0.25 + (kind === "hit" ? 0.19 : 0.02),
      r = 0.35 + (i % 3) * 0.035;
    gem(art, r * Math.cos(a), r * Math.sin(a), 0.016, 0.024, 0.069, 0.021, accent, a - Math.PI / 2);
  }
  return art.finish(true);
}
export function makeRuneFx(low: boolean, motion: boolean) {
  const root = new T.Group();
  root.name = "rune-fx";
  const tones = ["cyan", "gold", "ember", "reflect"] as const;
  const bolts = { cyan: bolt("cyan"), gold: bolt("gold"), ember: bolt("ember"), reflect: bolt("reflect") };
  const projectile = new T.Group();
  projectile.name = "rune-projectile";
  projectile.add(...Object.values(bolts));
  const aura = low ? null : halo(0.43, 0xffffff, 0.25);
  if (aura) projectile.add(aura);
  const trailMat = new T.MeshBasicMaterial({ color: 0xffffff });
  const trail = new T.InstancedMesh(new T.CylinderGeometry(0.048, 0.022, 1, 5), trailMat, 4);
  trail.name = "rune-trajectory";
  trail.frustumCulled = false;
  const barrier = shield();
  if (!low) barrier.add(halo(0.7, 0x7fdfdc, 0.2));
  const warningArt = paintedGeometry();
  gem(warningArt, 0, 0, 0, 0.131, 0.165, 0.11, 0xff9d63);
  gem(warningArt, -0.022, 0.015, 0.08, 0.064, 0.095, 0.031, 0xffdb92);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    gem(warningArt, 0.233 * Math.cos(a), 0.233 * Math.sin(a), 0, 0.025, 0.075, 0.018, 0xffc97a, a - Math.PI / 2);
  }
  const warning = warningArt.finish(true);
  warning.name = "rune-charge";
  const impacts = { strike: burst("strike"), catch: burst("catch"), hit: burst("hit") };
  const impact = new T.Group();
  impact.name = "rune-impact";
  impact.add(...Object.values(impacts));
  const castArt = paintedGeometry();
  ring(castArt, 0, 0, 0, 0.245, 0.021, 0xb6edea, 9);
  spark(castArt, -0.225, 0.1, 0, 0.052, 0xffe4a4);
  const cast = castArt.finish(true);
  cast.name = "rune-cast-flash";
  root.add(projectile, barrier, warning, impact, cast, trail);
  const scratch = new T.Object3D(),
    dir = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  function position(obj: T.Object3D, p: RunePoint) {
    obj.position.set(p.x, p.y, p.z);
  }
  return {
    root,
    update(f: ReturnType<typeof runeBattleFrame>, columns: number, time: number) {
      const m = f.missile;
      projectile.visible = !!m;
      trail.visible = !!m?.trail.length;
      if (m) {
        position(projectile, m.point);
        projectile.rotation.z = m.angle;
        projectile.scale.setScalar(m.scale);
        for (const tone of tones) bolts[tone].visible = tone === m.tone;
        if (aura) aura.material.color.setHex(RUNE_SPELL_COLORS[m.tone]);
        trailMat.color.setHex(RUNE_SPELL_COLORS[m.tone]);
        const n = Math.min(m.trail.length, low ? 3 : 4);
        trail.count = n;
        a.set(m.point.x, m.point.y, m.point.z);
        for (let i = 0; i < n; i++) {
          const p = m.trail[i];
          b.set(p.x, p.y, p.z);
          dir.subVectors(a, b);
          scratch.position.addVectors(a, b).multiplyScalar(0.5);
          scratch.scale.set(1 - i * 0.19, dir.length(), 1 - i * 0.19);
          scratch.quaternion.setFromUnitVectors(up, dir.normalize());
          scratch.updateMatrix();
          trail.setMatrixAt(i, scratch.matrix);
          a.copy(b);
        }
        trail.instanceMatrix.needsUpdate = true;
      }
      barrier.visible = f.shield > 0.015;
      position(barrier, RUNE_SHIELD_POINT);
      barrier.rotation.y = -0.31;
      barrier.rotation.z = -0.16;
      barrier.scale.setScalar(motion ? 0.58 + 0.51 * f.shield : 1);
      warning.visible = f.telegraph > 0.12;
      position(warning, RUNE_ENEMY_CAST);
      warning.scale.setScalar(0.23 + 0.81 * f.charge + (motion ? 0.079 * Math.sin(time * 5) : 0));
      warning.rotation.z = motion ? 0.1 * Math.sin(time * 3.1) : 0;
      cast.visible = f.cast > 0.03;
      if (cast.visible) {
        const pad = runePadPoint(f.activePad ?? 0, columns);
        cast.position.set(pad.x, pad.y, pad.z + 0.21);
        cast.scale.setScalar(motion ? 0.76 + 0.4 * (1 - f.cast) : 0.95);
      }
      impact.visible = !!f.impact;
      if (f.impact) {
        const hit = f.impact;
        position(impact, hit.point);
        impact.position.z += 0.34;
        for (const kind of ["strike", "catch", "hit"] as const) impacts[kind].visible = hit.kind === kind;
        impact.scale.setScalar(motion ? 0.62 + 0.84 * Math.sin(Math.PI * (0.13 + 0.86 * hit.progress)) : 0.95);
        impact.rotation.z = motion ? (hit.kind === "hit" ? 0.04 : 0.28) * hit.progress : 0;
      }
    },
  };
}
