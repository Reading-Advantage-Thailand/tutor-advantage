import * as THREE from "three";
import { stonework } from "./wizardSanctuary";

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

function stoneSlab(index: number) {
  const stone = stonework();
  const outline = new THREE.Shape();
  const corners = [
    [-0.22, -0.54],
    [-0.14, -0.65],
    [0.13, -0.65],
    [0.23, -0.49],
    [0.21, 0.48],
    [0.13, 0.6],
    [-0.17, 0.56],
    [-0.24, 0.42],
  ];
  corners.forEach(([x, y], i) => {
    if (i) outline.lineTo(x, y);
    else outline.moveTo(x, y);
  });
  outline.closePath();
  const geo = new THREE.ExtrudeGeometry(outline, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.021,
    bevelThickness: 0.015,
  }).rotateX(-Math.PI / 2);
  stone.piece(geo, [0xa1c1c2, 0xb5caca, 0x9cbab8][index], 0, -0.14, 0);
  stone.box(0, 0.002, 0, 0.078, 0.012, 0.15, 0xe2f5bd, 0.25);
  return stone.finish();
}

function createCart() {
  const timber = stonework();
  timber.box(0, 0.3, 0, 0.86, 0.12, 0.68, 0x624139);
  for (const z of [-0.3, 0.3]) {
    for (let i = 0; i < 3; i++)
      timber.box(0.015, 0.415 + i * 0.117, z, 0.94, 0.1, 0.065, i % 2 ? 0xac704b : 0xca8955);
    for (const x of [-0.377, 0.377]) timber.box(x, 0.53, z * 1.12, 0.077, 0.43, 0.055, 0x684a47);
  }
  for (const x of [-0.44, 0.44]) timber.box(x, 0.5, 0, 0.06, 0.38, 0.61, 0x986546);
  for (const x of [-0.3, 0.3])
    for (const z of [-0.4, 0.4]) {
      timber.piece(new THREE.CylinderGeometry(0.185, 0.185, 0.075, 12).rotateX(Math.PI / 2), 0x423d49, x, 0.19, z);
      timber.piece(new THREE.CylinderGeometry(0.135, 0.135, 0.079, 12).rotateX(Math.PI / 2), 0xa27148, x, 0.19, z);
      timber.piece(new THREE.CylinderGeometry(0.052, 0.052, 0.094, 8).rotateX(Math.PI / 2), 0xe8b66a, x, 0.19, z);
    }
  timber.beam([0.39, 0.37, -0.17], [0.78, 0.19, -0.17], 0.033, 0x81563b);
  for (let i = 0; i < 6; i++) {
    const x = (i % 3) * 0.235 - 0.225,
      z = Math.floor(i / 3) * 0.23 - 0.12;
    timber.piece(new THREE.IcosahedronGeometry(0.155, 0), i % 2 ? 0xeaa765 : 0xd37458, x, 0.75, z);
  }
  return timber.finish();
}

function createVine(side: number, low: boolean) {
  const plant = stonework();
  for (let stem = 0; stem < 3; stem++) {
    const reach = 0.53 + stem * 0.08;
    const knots = Array.from({ length: 7 }, (_, i) => {
      const t = i / 6;
      return new THREE.Vector3(
        side * (reach * t + 0.085 * Math.sin(t * 8 + stem)),
        0.02 + t * (0.86 + stem * 0.14),
        stem * 0.16 - 0.18 + 0.098 * Math.sin(t * 8),
      );
    });
    const curve = new THREE.CatmullRomCurve3(knots);
    plant.piece(
      new THREE.TubeGeometry(curve, low ? 8 : 13, 0.056 + stem * 0.008, low ? 5 : 7, false),
      stem % 2 ? 0x456760 : 0x558067,
      0,
      0,
      0,
    );
    for (let i = 1; i <= 3; i++) {
      const pos = curve.getPoint(i / 4);
      const tilt = side * (i % 2 ? 0.82 : -0.76);
      plant.piece(
        new THREE.OctahedronGeometry(0.17).scale(0.52, 1.46, 0.31).rotateZ(tilt),
        i % 2 ? 0x83a45e : 0x688f60,
        pos.x + side * 0.06,
        pos.y + 0.05,
        pos.z + 0.07,
      );
      if (i === 2 || !low)
        plant.piece(
          new THREE.ConeGeometry(0.043, 0.17, 5).rotateZ(-tilt),
          0xd5a384,
          pos.x - side * 0.08,
          pos.y + 0.04,
          pos.z + 0.04,
        );
    }
  }
  return plant.finish();
}

export function createCrossings(low: boolean) {
  const group = new THREE.Group();
  const bridge = new THREE.Group();
  const slabs = Array.from({ length: 3 }, (_, i) => {
    const slab = stoneSlab(i);
    slab.name = "wizard-bridge-stone-" + i;
    bridge.add(slab);
    return slab;
  });
  const cart = createCart();
  cart.name = "wizard-cart";
  const vines = new THREE.Group();
  const stems = [createVine(1, low), createVine(-1, low)];
  stems.forEach((v, i) => {
    v.position.x = (i ? 1 : -1) * 0.5;
    vines.add(v);
  });
  group.add(bridge, cart, vines);
  return {
    group,
    update(
      kind: "bridge" | "cart" | "vines",
      x: number,
      contact: number,
      correct: boolean,
      feedback: boolean,
      motion: boolean,
      feet: number,
    ) {
      group.position.set(x, 0, 0);
      bridge.visible = kind === "bridge";
      cart.visible = kind === "cart";
      vines.visible = kind === "vines";
      for (let i = 0; i < 3; i++) {
        const t = (contact - i * 0.11) / 0.28;
        const raised = feedback && correct ? smooth(motion ? t : 1, 0, 1) : 0;
        const base = -0.62 - (i % 2) * 0.13;
        const slabX = (i - 1) * 0.47;
        const underfoot = feedback && !correct ? 1 - smooth(Math.abs(feet - slabX), 0.16, 0.52) : 0;
        const height = THREE.MathUtils.lerp(base * (1 - raised), -0.19, underfoot);
        slabs[i].position.set(slabX, height, 0.02);
        slabs[i].rotation.z = (i - 1) * 0.18 * (1 - raised) + (motion ? underfoot * 0.11 : 0);
      }
      const lift = feedback && correct ? smooth(contact, 0, 0.33) : 0;
      const shake = feedback && !correct && motion ? Math.sin(contact * 15) * Math.sin(Math.PI * contact) : 0;
      cart.position.y = lift * 1.38;
      cart.rotation.z = (motion ? -0.14 * lift : 0) + 0.15 * shake;
      const curl = feedback && correct ? smooth(motion ? contact : 1, 0, 0.4) : 0;
      stems.forEach((stem, i) => {
        stem.rotation.z = (i ? -1 : 1) * curl * 1.1 + shake * 0.12;
        stem.scale.y = 1 - curl * 0.58;
      });
    },
  };
}

export function createSpellBook() {
  const group = new THREE.Group();
  const wings = [-1, 1].map((side) => {
    const page = stonework();
    page.box(side * 0.16, 0, 0, 0.334, 0.42, 0.066, 0x664584);
    page.box(side * 0.157, 0, 0.042, 0.29, 0.37, 0.06, 0xffdb88);
    page.box(side * 0.151, 0, 0.082, 0.268, 0.348, 0.018, 0xffedb0);
    page.box(side * 0.152, 0, 0.097, 0.092, 0.009, 0.009, 0x93645c);
    page.box(side * 0.152, -0.055, 0.097, 0.134, 0.012, 0.009, 0x93645c);
    page.piece(new THREE.OctahedronGeometry(0.053).scale(0.57, 1, 0.19), 0xc38b4f, side * 0.157, 0.072, 0.1);
    const wing = page.finish();
    group.add(wing);
    return wing;
  });
  const spine = stonework();
  spine.box(0, 0, 0.017, 0.034, 0.43, 0.1, 0xdcaa61);
  group.add(spine.finish());
  return {
    group,
    open(t: number) {
      wings.forEach((p, i) => {
        p.rotation.y = (i ? -1 : 1) * (0.2 + 1.13 * (1 - clamp(t, 0, 1)));
      });
    },
  };
}

export function createZombieCap() {
  const cap = stonework();
  cap.piece(
    new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.65, 0.84),
    0x48506d,
    0,
    0,
    0,
  );
  cap.piece(new THREE.CylinderGeometry(0.17, 0.165, 0.032, 10).scale(1, 1, 0.89), 0xd1a664, 0, 0.006, 0);
  cap.piece(new THREE.SphereGeometry(0.125, 8, 4).scale(1.1, 0.17, 1), 0x4c5272, 0, -0.014, 0.106);
  return cap.finish();
}
