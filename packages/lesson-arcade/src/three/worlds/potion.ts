import * as THREE from "three";
import { REAGENTS, type Reagent } from "../../potion-rush/model";
import { paintedGeometry } from "../paintedGeometry";
import type { WorldFactory } from "../types";
import { createPotionCustomer } from "./potionCustomer";
import { createWorkshop, turned } from "./potionWorkshop";

export type PotionVisualState = {
  orderId: number;
  customer: number;
  phase: "words" | "spoiled" | "ready" | "served";
  ingredients: readonly Reagent[];
};

const COPPER = 0xbf7955;
const BRASS = 0xf1cd85;
const INK = 0x34344a;
const FLAVORS: Record<Reagent, number> = {
  root: 0x78c8a5,
  petal: 0xf28a91,
  crystal: 0xaf9ae3,
  dew: 0x7cc3e1,
};
const ease = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

function kettle(low: boolean) {
  const body = paintedGeometry();
  const n = low ? 16 : 24;
  // The kettle is hollow down to the liquid. The lip shows its thickness in profile.
  body.piece(
    turned(
      [
        [0.16, 0.1],
        [0.35, 0.12],
        [0.49, 0.21],
        [0.6, 0.39],
        [0.62, 0.55],
        [0.56, 0.7],
        [0.49, 0.77],
        [0.42, 0.78],
        [0.43, 0.69],
        [0.41, 0.49],
        [0, 0.48],
      ],
      n,
    ),
    0x344e5e,
    0,
    0,
    0,
  );
  body.piece(
    turned(
      [
        [0.595, 0.355],
        [0.606, 0.385],
        [0.601, 0.417],
      ],
      n,
    ),
    0x966554,
    0,
    0,
    0,
  );
  const band = new THREE.TorusGeometry(0.475, 0.049, 5, n).rotateX(-Math.PI / 2);
  body.piece(band, COPPER, 0, 0.773, 0);
  body.piece(
    turned(
      [
        [0.477, 0.784],
        [0.49, 0.807],
        [0.471, 0.818],
        [0.433, 0.81],
      ],
      n,
    ),
    BRASS,
    0,
    0,
    0,
  );
  for (const sign of [-1, 1]) {
    body.piece(new THREE.DodecahedronGeometry(0.067), COPPER, sign * 0.55, 0.63, 0.02);
    body.piece(new THREE.TorusGeometry(0.102, 0.025, 5, 12).rotateY(sign * 0.28), BRASS, sign * 0.6, 0.556, 0.027);
    body.beam([sign * 0.28, 0.17, 0.21], [sign * 0.34, 0.046, 0.24], 0.065, INK, 0.08);
  }
  // Riveted brass herb motif on the front of the pot.
  body.piece(new THREE.CylinderGeometry(0.125, 0.125, 0.025, 8).rotateX(Math.PI / 2), COPPER, 0, 0.5, 0.622);
  body.piece(new THREE.CylinderGeometry(0.098, 0.098, 0.028, 8).rotateX(Math.PI / 2), 0x263948, 0, 0.5, 0.637);
  body.piece(new THREE.OctahedronGeometry(1).scale(0.035, 0.07, 0.009).rotateZ(-0.33), BRASS, 0, 0.502, 0.654);
  body.piece(
    turned(
      [
        [0.39, 0],
        [0.48, 0.019],
        [0.48, 0.057],
        [0.36, 0.082],
      ],
      n,
    ),
    0x4e4548,
    0,
    0,
    0,
  );
  return body.finish();
}

function ingredientShape(id: Reagent) {
  const part = paintedGeometry();
  if (id === "root") {
    part.beam([-0.12, -0.11, 0], [0.13, 0.15, 0], 0.014, 0xa6bc82, 0.008);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      part.piece(
        new THREE.OctahedronGeometry(1).scale(0.061, 0.106, 0.022).rotateZ(side * 0.64),
        i % 2 ? 0x74b995 : 0x9cd394,
        -0.046 + i * 0.044 + side * 0.043,
        -0.018 + i * 0.044,
        0.015,
      );
    }
  } else if (id === "petal") {
    part.piece(
      turned(
        [
          [0.052, -0.14],
          [0.04, -0.063],
          [0.033, 0.063],
        ],
        7,
      ),
      0xffdfb0,
      0,
      0,
      0,
    );
    part.piece(
      turned(
        [
          [0.036, 0.016],
          [0.14, 0.038],
          [0.113, 0.098],
          [0.055, 0.15],
          [0.006, 0.16],
        ],
        9,
      ),
      0xef6c64,
      0,
      0,
      0,
    );
    for (const x of [-0.058, 0.04]) {
      part.piece(new THREE.OctahedronGeometry(0.026).scale(1, 0.42, 0.6), 0xffd697, x, 0.096, 0.08);
    }
  } else if (id === "crystal") {
    for (const x of [-0.072, 0.028]) {
      const h = x > 0 ? 0.19 : 0.113;
      part.piece(
        turned(
          [
            [0.032, -0.096],
            [0.072, -0.042],
            [0.062, h * 0.66],
            [0.004, h],
          ],
          5,
        ).rotateZ(-x * 3.4),
        x > 0 ? 0xb6a1e6 : 0x827fc9,
        x,
        0,
        0,
      );
    }
  } else {
    part.piece(
      turned(
        [
          [0.055, -0.13],
          [0.099, -0.08],
          [0.095, 0.021],
          [0.043, 0.079],
          [0.037, 0.126],
        ],
        8,
      ),
      0x90cee1,
      0,
      0,
      0,
    );
    part.piece(new THREE.CylinderGeometry(0.04, 0.038, 0.044, 8), COPPER, 0, 0.151, 0);
  }
  return part.finish();
}

function serviceBottle() {
  const glass = paintedGeometry();
  glass.piece(
    turned(
      [
        [0.063, 0],
        [0.125, 0.039],
        [0.14, 0.135],
        [0.113, 0.208],
        [0.05, 0.253],
        [0.051, 0.318],
      ],
      9,
    ),
    0xf6c378,
    0,
    0,
    0,
  );
  glass.piece(
    turned(
      [
        [0.05, 0.306],
        [0.063, 0.312],
        [0.063, 0.335],
        [0.049, 0.336],
      ],
      9,
    ),
    BRASS,
    0,
    0,
    0,
  );
  glass.piece(new THREE.CylinderGeometry(0.049, 0.048, 0.056, 8), 0x976b54, 0, 0.353, 0);
  glass.piece(new THREE.OctahedronGeometry(1).scale(0.044, 0.056, 0.01), 0xffedb8, 0, 0.129, 0.134);
  const mesh = glass.finish();
  mesh.name = "corked-potion";
  return mesh;
}

const build: WorldFactory<PotionVisualState> = ({ low, motion }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x454659);
  const camera = new THREE.OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 30);
  camera.position.set(0.17, 3.02, 8);
  camera.lookAt(0, 1.0, 0);
  camera.updateMatrixWorld();
  scene.add(new THREE.HemisphereLight(0xfff2e2, 0xc0a6ba, 1.55));
  const light = new THREE.DirectionalLight(0xffebcd, 2.0);
  light.position.set(-3, 5, 4);
  scene.add(light, createWorkshop(low));

  const patron = createPotionCustomer(low);
  patron.group.scale.setScalar(1.38);
  patron.group.rotation.y = 0.13;
  scene.add(patron.group);
  const chest = new THREE.Object3D();
  chest.position.set(0, 1.22, 0.17);
  patron.group.add(chest);

  const pot = new THREE.Group();
  pot.position.set(0.73, 0.118, 0.73);
  pot.scale.setScalar(1.14);
  pot.add(kettle(low));
  scene.add(pot);
  const lip = new THREE.Object3D();
  lip.position.set(0, 0.8, 0);
  pot.add(lip);

  const brew = new THREE.MeshBasicMaterial({ color: 0x79c3b6 });
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.443, low ? 16 : 24).rotateX(-Math.PI / 2), brew);
  pot.add(water);
  const wake = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.009, 4, 20, Math.PI * 1.46).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xf5edbe }),
  );
  pot.add(wake);
  const bubbleCount = low ? 5 : 9;
  const bubbles = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xb4efe0 }),
    bubbleCount,
  );
  bubbles.frustumCulled = false;
  pot.add(bubbles);
  const transform = new THREE.Object3D();
  const steam = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xab97a8, transparent: true, opacity: 0.65, depthWrite: false }),
    low ? 3 : 5,
  );
  steam.frustumCulled = false;
  pot.add(steam);
  const bottle = serviceBottle();
  scene.add(bottle);
  const glints = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xffe7ab }),
    3,
  );
  glints.frustumCulled = false;
  bottle.add(glints);
  const color = new THREE.Color();
  const splashColor = new THREE.Color();

  const templates = REAGENTS.map((id) => {
    const mesh = ingredientShape(id);
    mesh.name = id;
    return mesh;
  });
  const drops = Array.from({ length: 3 }, () => {
    const shapes = new THREE.Group();
    for (const item of templates) shapes.add(item.clone());
    scene.add(shapes);
    return { shapes, at: -Infinity };
  });
  let cursor = 0,
    lastCount = 0,
    lastOrder = -1;
  let lastPhase: PotionVisualState["phase"] | null = null;
  let arrival = 0,
    serve = 0,
    pouredAt = -Infinity,
    dumpAt = -Infinity;
  const palm = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const customerX = -0.76;

  return {
    scene,
    camera,
    anchors: { pot: lip, customer: chest },
    resize(width, height) {
      const aspect = width / Math.max(height, 1);
      // Bring the face and kettle closer on a tall phone while keeping both handles in frame.
      const visibleWidth = mix(3.1, 3.5, ease(aspect, 0.79, 1.33));
      const spanY = Math.max(2.65, visibleWidth / aspect);
      camera.top = spanY / 2;
      camera.bottom = -camera.top;
      camera.right = (spanY * aspect) / 2;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    },
    update(state, { time }) {
      const newOrder = state.orderId !== lastOrder;
      if (newOrder || state.ingredients.length < lastCount) {
        for (const drop of drops) drop.at = -Infinity;
        pouredAt = -Infinity;
        dumpAt = newOrder ? -Infinity : time;
      }
      if (newOrder) {
        arrival = lastOrder < 0 ? time - 0.45 : time;
        lastOrder = state.orderId;
        lastCount = state.ingredients.length;
        lastPhase = state.phase;
        serve = time - 0.75;
      }
      for (let i = lastCount; i < state.ingredients.length; i++) {
        const id = state.ingredients[i];
        const drop = drops[cursor++ % drops.length];
        drop.at = time;
        for (const item of drop.shapes.children) item.visible = item.name === id;
        pouredAt = time;
      }
      if (state.phase === "served" && lastPhase !== "served") serve = time;
      lastCount = state.ingredients.length;
      lastPhase = state.phase;
      const served = state.phase === "served";
      const ready = state.phase === "ready";
      const spoiled = state.phase === "spoiled";
      const enter = motion ? ease(time - arrival, 0, 0.4) : 1;
      const handoff = served ? (motion ? ease(time - serve, 0, 0.55) : 1) : 0;
      patron.group.position.set(customerX - (1 - enter) * 0.83, -0.65, -0.39);
      patron.pose({ customer: state.customer, time, motion, arrival: enter, serve: handoff });

      const splash = motion ? Math.sin(Math.PI * THREE.MathUtils.clamp((time - pouredAt - 0.2) / 0.24, 0, 1)) : 0;
      const tip = motion ? Math.sin(Math.PI * ease(time - dumpAt, 0, 0.4)) : 0;
      pot.rotation.z = tip * 0.38 + splash * (spoiled ? 0.08 : 0.022);
      const fill = Math.min(1, state.ingredients.length / 5);
      water.position.y = 0.683 + 0.072 * fill;
      for (const drop of drops) {
        const t = THREE.MathUtils.clamp((time - drop.at) / 0.28, 0, 1);
        drop.shapes.visible = motion && t < 1;
        if (drop.shapes.visible) {
          drop.shapes.position.set(
            mix(0.08, 0.73, t),
            mix(0.44, 1.0, t) + Math.sin(t * Math.PI) * 0.72,
            mix(1.37, 0.73, t),
          );
          drop.shapes.rotation.set(0.2 + t * 1.4, t * 2.0, -0.4 + t * 0.5);
        }
      }
      color.setHex(0x70b9a9);
      for (let i = Math.max(0, state.ingredients.length - 3); i < state.ingredients.length; i++) {
        color.lerp(splashColor.setHex(FLAVORS[state.ingredients[i]]), 0.52);
      }
      if (spoiled) color.setHex(0x61506f);
      if (ready || served) color.setHex(0xffc477);
      brew.color.copy(color);
      bubbles.material.color.copy(color).lerp(splashColor.setHex(0xfff3d7), 0.52);
      for (let i = 0; i < bubbleCount; i++) {
        const a = i * 2.39996;
        const life = motion ? (time * (0.65 + i * 0.031) + i * 0.31) % 1 : (i * 0.31) % 1;
        const radius = 0.11 + (i % 4) * 0.065;
        const size = (spoiled ? 0.052 : 0.029) * (1 - life * 0.7) + splash * 0.023;
        transform.position.set(
          Math.cos(a) * radius,
          water.position.y + 0.015 + life * (spoiled ? 0.23 : 0.1) + splash * 0.12,
          Math.sin(a) * radius,
        );
        transform.scale.setScalar(size);
        transform.updateMatrix();
        bubbles.setMatrixAt(i, transform.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;
      steam.visible = spoiled;
      if (spoiled) {
        for (let i = 0; i < steam.count; i++) {
          const life = (i / steam.count + (motion ? time * 0.68 : 0)) % 1;
          transform.position.set(Math.sin(life * 4 + i) * 0.13, 0.81 + life * 0.53, Math.cos(i * 2.4) * 0.15);
          transform.scale.setScalar(0.047 + life * 0.055);
          transform.updateMatrix();
          steam.setMatrixAt(i, transform.matrix);
        }
        steam.instanceMatrix.needsUpdate = true;
      }
      wake.visible = state.ingredients.length > 0;
      wake.position.y = water.position.y + 0.011;
      wake.rotation.y = motion ? time * (spoiled ? -0.6 : 0.85) : 0;
      wake.scale.setScalar(1 + splash * 0.27);
      bottle.visible = ready || served;
      if (bottle.visible) {
        origin.set(0.73, 1.13 + (motion ? Math.sin(time * 3.4) * 0.018 : 0), 0.76);
        patron.handoff.getWorldPosition(palm);
        bottle.position.copy(origin).lerp(palm, handoff);
        bottle.position.y += motion ? Math.sin(handoff * Math.PI) * 0.32 : 0;
        bottle.rotation.z = motion ? Math.sin(handoff * Math.PI) * 0.26 : 0;
        bottle.scale.setScalar(1.3);
        for (let i = 0; i < glints.count; i++) {
          const cycle = motion ? time * 2.7 + i * 2.14 : i;
          const a = i * 2.4;
          transform.position.set(Math.cos(a) * 0.19, 0.26 + Math.sin(a) * 0.17 + Math.sin(cycle) * 0.018, 0.045);
          const size = 0.021 + 0.012 * Math.cos(cycle);
          transform.scale.set(size, size * 1.9, size * 0.45);
          transform.updateMatrix();
          glints.setMatrixAt(i, transform.matrix);
        }
        glints.instanceMatrix.needsUpdate = true;
      }
    },
  };
};
export default build;
