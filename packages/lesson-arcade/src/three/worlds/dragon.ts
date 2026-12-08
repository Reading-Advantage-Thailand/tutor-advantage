import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WorldFactory } from "../types";
import { DRAGON_OUTRO_MS, GATE_FLIGHT_MS } from "../../dragon-flight/model";
import { flightBeats, sampleDragonMotion, type DragonPresentation } from "../../dragon-flight/motion";
import { answerBank, blendedDeflection, dragonFlightPaths, dragonWingPose, fallbackDeflection, flightRatio } from "./dragonChoreography";
import { bindDragonHero, disposeDragonHero, loadDragonHero } from "./dragonHero";
import { batchHatchlings, hatchlingColors } from "./dragonFlock";
import { wingtipWake } from "./dragonWake";

export type { DragonPresentation } from "../../dragon-flight/motion";

const laneColor = [0x77d2f6, 0xa4eee0, 0x97c4ff];
const up = new THREE.Vector3(0, 1, 0);
const gateDepth = -4.9;
const heroDepth = 4.1;
const bossDepth = -6.6;
const portalDiameter = 3.25;
const wingSpan = 3.68;
const makeMaterial = (color: number, glow = 0x000000, intensity = 0) => new THREE.MeshStandardMaterial({
  color, emissive: glow, emissiveIntensity: intensity, roughness: 0.76, flatShading: true,
});

type Shape = { geometry: THREE.BufferGeometry; at: THREE.Vector3; rotation?: THREE.Quaternion };

function solid(geometry: THREE.BufferGeometry, x: number, y: number, z: number): Shape {
  return { geometry, at: new THREE.Vector3(x, y, z) };
}

function beam(start: THREE.Vector3, end: THREE.Vector3, base: number, tip: number): Shape {
  const direction = new THREE.Vector3().subVectors(end, start);
  return {
    geometry: new THREE.CylinderGeometry(tip, base, direction.length(), 5),
    at: new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5),
    rotation: new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()),
  };
}

function mergeShapes(shapes: Shape[], material: THREE.Material) {
  const geometries = shapes.map(({ geometry, at, rotation }) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    flat.deleteAttribute("uv");
    if (rotation) flat.applyQuaternion(rotation);
    return flat.translate(at.x, at.y, at.z);
  });
  const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
  geometries.forEach((part) => part.dispose());
  return mesh;
}

type DragonFace = {
  head: THREE.Group;
  jaw: THREE.Group;
  mouth: THREE.Mesh;
  eyes: { group: THREE.Group; pupil: THREE.Mesh; brow: THREE.Mesh; sign: number }[];
};

function dragonModel(skin: THREE.Material, wing: THREE.Material, horn: THREE.Material, low: boolean, expressive = false) {
  const dragon = new THREE.Group();
  const lengthwise = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, low ? 6 : 8, 5).scale(x, y, z);
  dragon.add(mergeShapes([
    solid(lengthwise(0.28, 0.30, 0.64), 0, 0, 0.06),
    solid(lengthwise(0.17, 0.19, 0.39), 0, 0.18, -0.43),
    ...(expressive ? [] : [
      solid(lengthwise(0.24, 0.24, 0.32), 0, 0.31, -0.79),
      solid(lengthwise(0.19, 0.12, 0.24), 0, 0.245, -1.04),
    ]),
    beam(new THREE.Vector3(0, -0.03, 0.44), new THREE.Vector3(0, -0.01, 1.06), 0.16, 0.11),
    beam(new THREE.Vector3(0, -0.01, 1.04), new THREE.Vector3(0.18, -0.08, 1.56), 0.11, 0.055),
    beam(new THREE.Vector3(0.18, -0.08, 1.55), new THREE.Vector3(0.4, 0.02, 1.83), 0.058, 0),
  ], skin));
  dragon.add(mergeShapes([
    ...(expressive ? [] : [-1, 1].map((side) => beam(
      new THREE.Vector3(side * 0.16, 0.41, -0.76),
      new THREE.Vector3(side * 0.26, 0.67, -0.50), 0.057, 0,
    ))),
    ...[0.0, 0.26, 0.52, 0.78, 1.02].map((z, index) => beam(
      new THREE.Vector3(0, 0.24 - index * 0.035, z), new THREE.Vector3(0, 0.43 - index * 0.055, z + 0.10), 0.063 - index * 0.007, 0,
    )),
  ], horn));

  let face: DragonFace | null = null;
  if (expressive) {
    const head = new THREE.Group();
    head.name = "dragon-head";
    head.position.set(0, 0.19, -0.54);
    head.add(mergeShapes([
      solid(lengthwise(0.29, 0.29, 0.32), 0, 0.12, -0.25),
      solid(lengthwise(0.21, 0.12, 0.24), 0, 0.055, -0.50),
    ], skin));
    head.add(mergeShapes([-1, 1].map((side) => beam(
      new THREE.Vector3(side * 0.16, 0.22, -0.22),
      new THREE.Vector3(side * 0.26, 0.48, 0.04), 0.057, 0,
    )), horn));
    dragon.add(head);
    const pupilShade = new THREE.MeshBasicMaterial({ color: 0x163c42 });
    const browShade = makeMaterial(0x21685a);
    const white = new THREE.MeshBasicMaterial({ color: 0xfff3c8 });
    const eyes = [-1, 1].map((sign) => {
      const group = new THREE.Group();
      group.name = sign < 0 ? "dragon-eye-left" : "dragon-eye-right";
      group.position.set(sign * 0.196, 0.205, -0.412);
      group.rotation.y = -sign * 0.45;
      const shell = new THREE.Mesh(lengthwise(0.115, 0.125, 0.06), white);
      const pupil = new THREE.Mesh(lengthwise(0.051, 0.071, 0.032), pupilShade);
      pupil.position.set(0, -0.01, -0.058);
      group.add(shell, pupil);
      const brow = new THREE.Mesh(lengthwise(0.097, 0.023, 0.036), browShade);
      brow.position.set(sign * 0.21, 0.351, -0.421);
      brow.rotation.y = group.rotation.y;
      head.add(group, brow);
      return { group, pupil, brow, sign };
    });
    const jaw = new THREE.Group();
    jaw.name = "dragon-jaw";
    jaw.position.set(0, -0.032, -0.33);
    const mouth = new THREE.Mesh(lengthwise(0.163, 0.048, 0.152), new THREE.MeshBasicMaterial({ color: 0x633e51 }));
    mouth.position.set(0, -0.005, -0.20);
    const lower = new THREE.Mesh(lengthwise(0.19, 0.052, 0.189), makeMaterial(0x65b99a));
    lower.position.set(0, -0.03, -0.20);
    jaw.add(lower);
    head.add(jaw, mouth);
    face = { head, jaw, mouth, eyes };
  }

  for (const side of [-1, 1]) {
    const joint = new THREE.Group();
    joint.name = side < 0 ? "dragon-wing-left" : "dragon-wing-right";
    joint.position.set(side * 0.14, 0.09, -0.12);
    joint.scale.x = side;
    const root = new THREE.Vector3(0, 0, 0.30);
    const elbow = new THREE.Vector3(0.65, 0.12, -0.25);
    const edges = [
      new THREE.Vector3(1.70, -0.10, 0.04), new THREE.Vector3(1.28, 0.03, 0.30),
      new THREE.Vector3(1.47, -0.04, 0.76), new THREE.Vector3(0.93, 0.03, 0.58),
      new THREE.Vector3(1.02, -0.02, 0.97), new THREE.Vector3(0.57, 0.01, 0.70),
      new THREE.Vector3(0.48, -0.08, 0.94), root,
    ];
    const triangles = edges.slice(1).flatMap((edge, index) => [...elbow.toArray(), ...edges[index].toArray(), ...edge.toArray()]);
    triangles.push(0, 0, 0, ...elbow.toArray(), ...root.toArray());
    const membrane = new THREE.BufferGeometry();
    membrane.setAttribute("position", new THREE.Float32BufferAttribute(triangles, 3));
    membrane.computeVertexNormals();
    joint.add(new THREE.Mesh(membrane, wing));
    joint.add(mergeShapes([
      beam(new THREE.Vector3(), elbow, 0.073, 0.045),
      ...[0, 2, 4, 6].map((index) => beam(elbow, edges[index], 0.037, 0.011)),
    ], skin));
    dragon.add(joint);
  }
  return { group: dragon, face };
}

function wingPair(dragon: THREE.Group) {
  return [dragon.getObjectByName("dragon-wing-left")!, dragon.getObjectByName("dragon-wing-right")!] as const;
}

function expressDragon(face: DragonFace, gaze: number, smile: number, surprise: number, blink: number) {
  face.head.rotation.y = -gaze * 0.29;
  face.head.rotation.x = -0.14 * smile + 0.20 * surprise;
  face.jaw.rotation.x = -0.045 - 0.15 * smile - 0.41 * surprise;
  face.mouth.scale.y = 0.5 + 0.53 * smile + surprise * 1.08;
  for (const { group, brow, pupil, sign } of face.eyes) {
    group.scale.y = Math.max(0.12, (1 - blink * 0.9) * (1 + surprise * 0.19 - smile * 0.27));
    pupil.position.x = gaze * 0.029;
    pupil.position.y = 0.003 + smile * 0.017 + surprise * 0.006;
    brow.position.y = 0.348 + 0.063 * surprise + 0.018 * smile;
    brow.rotation.z = -sign * (0.09 + smile * 0.24 - surprise * 0.22);
  }
}

function cloudOcean(scene: THREE.Scene, low: boolean) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(75, 12, 8), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      stratosphere: { value: new THREE.Color(0x2765b5) }, mist: { value: new THREE.Color(0xc9eef4) },
      sunset: { value: new THREE.Color(0xffe2b8) },
      clearing: { value: 0 }, storm: { value: 0 }, dawnX: { value: 0.06 }, aspect: { value: 1 },
    },
    vertexShader: `varying vec3 vSky; varying vec4 clip;
      void main() { vSky = position; clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = clip; }`,
    fragmentShader: `varying vec3 vSky; varying vec4 clip; uniform vec3 stratosphere; uniform vec3 mist; uniform vec3 sunset;
      uniform float clearing; uniform float storm; uniform float dawnX; uniform float aspect;
      void main() {
        vec3 p = normalize(vSky);
        vec3 lightDir = normalize(vec3(-0.48, 0.12, -1.0));
        float sun = max(0.0, dot(p, lightDir));
        vec3 color = mix(sunset, mist, smoothstep(-0.38, 0.0, p.y));
        color = mix(color, stratosphere, smoothstep(-0.05, 0.48, p.y));
        color += vec3(0.4, 0.24, 0.09) * pow(sun, 18.0);
        color += vec3(0.9, 0.72, 0.45) * smoothstep(0.9981, 0.9986, sun) * max(0.0, 1.0 - 2.0 * clearing);
        vec2 screen = clip.xy / clip.w;
        color = mix(color, mix(vec3(0.12, 0.15, 0.30), vec3(0.37, 0.36, 0.55), 0.5 + screen.y * 0.3), storm * 0.66);
        vec2 fromSun = (screen - vec2(dawnX, 0.52)) * vec2(aspect, 1.0);
        float radius = length(fromSun);
        float glow = exp(-2.9 * radius);
        vec3 dawn = mix(vec3(0.98, 0.39, 0.17), vec3(0.15, 0.41, 0.62), smoothstep(-0.58, 0.90, screen.y));
        dawn = mix(dawn, vec3(1.0, 0.85, 0.55), glow);
        float angle = atan(fromSun.y, fromSun.x + 0.0001);
        float shafts = pow(0.5 + 0.5 * sin(angle * 9.0 + 0.72 * sin(angle * 3.0)), 5.0);
        dawn += vec3(0.20, 0.14, 0.06) * shafts * glow;
        dawn = mix(dawn, vec3(1.0, 0.96, 0.79), 1.0 - smoothstep(0.075, 0.081, radius));
        color = mix(color, dawn, clearing);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);

  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, low ? 0 : 1), makeMaterial(0xfff9ed, 0xf5e5e0, 0.19), low ? 33 : 69);
  const object = new THREE.Object3D();
  for (let index = 0; index < clouds.count; index += 1) {
    const layer = Math.floor(index / 3);
    const band = layer % 4;
    const offset = index % 3;
    const x = Math.sin(layer * 23.2) * 34;
    object.position.set(x + (offset - 1) * 2.25, -5.6 - band * 1.3 + Math.cos(layer * 3.2) * 0.7, -12 - layer * 2.72);
    object.scale.set(5 + offset * 0.4, 1.08 + Math.abs(Math.sin(index * 2.2)), 2.6 + (index % 5) * 0.4);
    object.rotation.set(layer * 0.15, offset * 1.2, layer * 0.08);
    object.updateMatrix();
    clouds.setMatrixAt(index, object.matrix);
    clouds.setColorAt(index, new THREE.Color(index % 3 === 0 ? 0xf8d9bc : 0xdcefff));
  }
  scene.add(clouds);
  return { clouds, sky };
}

function islandScape(scene: THREE.Scene, low: boolean) {
  const landscape = new THREE.Group();
  scene.add(landscape);
  const stone = makeMaterial(0x987677);
  const slope = makeMaterial(0xbe997f);
  const meadow = makeMaterial(0xb7c17b);
  const ridge = makeMaterial(0x829956);
  const marble = makeMaterial(0xcab394);
  const islands = [
    [-8.7, -2.8, -5.5, 2.8], [8.2, -3.2, -5.7, 3.3], [-7.4, -1.4, -17.6, 4.3], [7.7, -0.9, -17.1, 3.9],
    [-12.2, -0.2, -23.3, 5.5], [12.3, -1.6, -25.4, 3.55], [0.8, -0.6, -32.3, 7.1],
    [-6.6, 2.3, -39, 2.2], [8.9, 2.6, -48, 2.65], [-20.1, 0.5, -43, 5.4], [19.1, 2.1, -54, 4.2],
  ];
  islands.slice(0, low ? 8 : islands.length).forEach(([x, y, z, radius], index) => {
    const ground = new THREE.Group();
    ground.position.set(x, y, z);
    ground.rotation.y = index * 1.35;
    const rings = [[0.76, 0.30], [1, 0.05], [0.8, -0.31], [0.42, -1.14], [0, -1.42]];
    const points = 8;
    const edge = (row: number, point: number) => {
      const [scale, height] = rings[row];
      const angle = Math.PI * 2 * point / points;
      const variation = 1 + Math.sin(point * 11.19 + index) * 0.17;
      return [Math.cos(angle) * radius * scale * variation, height * radius * 0.90, Math.sin(angle) * radius * scale * variation * 0.68];
    };
    const vertices: number[] = [];
    for (let point = 0; point < points; point += 1) vertices.push(0, radius * 0.30, 0, ...edge(0, (point + 1) % points), ...edge(0, point));
    for (let row = 0; row < rings.length - 1; row += 1) {
      for (let point = 0; point < points; point += 1) {
        const next = (point + 1) % points;
        vertices.push(...edge(row, point), ...edge(row, next), ...edge(row + 1, point));
        vertices.push(...edge(row, next), ...edge(row + 1, next), ...edge(row + 1, point));
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    mesh.computeVertexNormals();
    mesh.addGroup(0, points * 9, 0);
    mesh.addGroup(points * 9, points * 6, 1);
    mesh.addGroup(points * 15, points * 12, 2);
    ground.add(new THREE.Mesh(mesh, [meadow, slope, stone]));
    const h = radius * 0.27;
    const treeCount = low ? 3 : 6;
    ground.add(mergeShapes(Array.from({ length: treeCount }, (_, tree) => {
      const height = 0.48 + (tree % 3) * 0.23;
      return solid(new THREE.ConeGeometry(0.24 + height * 0.17, height, 5), Math.sin(tree * 2.25) * radius * 0.51, h + height * 0.33, Math.cos(tree * 2.25) * radius * 0.40);
    }), ridge));
    if (index === 2 || index === 3 || index === 6) {
      ground.add(mergeShapes([
        solid(new THREE.BoxGeometry(1.8, 0.19, 0.74), 0, h, 0),
        ...[-0.67, 0, 0.67].map((p, column) => solid(new THREE.BoxGeometry(0.25, 0.86 + column * 0.17, 0.32), p, h + 0.45, 0)),
        solid(new THREE.BoxGeometry(1.57, 0.23, 0.48), 0, h + 1.02, 0),
      ], marble));
    }
    landscape.add(ground);
  });
  return landscape;
}

function portal(low: boolean) {
  const group = new THREE.Group();
  const marble = makeMaterial(0xe4b77e);
  const gold = makeMaterial(0xf6c36a, 0x8f532c, 0.14);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.14, low ? 6 : 8, low ? 20 : 28), gold);
  ring.name = "portal-ring";
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.39, 0.046, 5, 24), marble);
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(1.15, low ? 22 : 32), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { time: { value: 0 }, accent: { value: 0 }, closed: { value: 0 } },
    vertexShader: `varying vec2 coords; void main() {
      coords = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
    fragmentShader: `varying vec2 coords; uniform float time; uniform float accent; uniform float closed; void main() {
      float radius = length(coords); float angle = atan(coords.y, coords.x);
      float ribbon = 0.5 + 0.5 * sin(angle * 3.0 - sqrt(radius) * 28.0 + time * 1.8);
      float core = pow(max(0.0, 1.0 - radius), 4.0);
      vec3 color = mix(vec3(0.018, 0.34, 0.47), vec3(0.28, 0.96, 0.80), ribbon * 0.7 + core * 0.3);
      color += vec3(0.78, 0.95, 0.72) * (core * 0.75 + accent * 0.15);
      color = mix(color, vec3(0.13, 0.20, 0.27) + core * 0.16, closed);
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  swirl.position.z = -0.045;
  const crystals = [-1, 1].map((side) => solid(new THREE.OctahedronGeometry(0.23).scale(1, 1.65, 0.7), side * 1.39, 0, 0.01));
  crystals.push(solid(new THREE.OctahedronGeometry(0.26).scale(1, 1.5, 0.75), 0, 1.38, 0.08));
  group.add(ring, rim, swirl, mergeShapes(crystals, makeMaterial(0x78ffdf, 0x2ed9ba, 0.72)));
  group.add(mergeShapes([-1, 1].flatMap((side) => [
    solid(new THREE.BoxGeometry(0.18, 0.76, 0.25), side * 0.92, -1.18, 0),
    solid(new THREE.BoxGeometry(0.51, 0.14, 0.47), side * 0.92, -1.5, 0),
  ]), marble));
  const anchor = new THREE.Object3D();
  anchor.position.set(0, -1.43, 0.05);
  group.add(anchor);
  return { group, swirl, ring, anchor };
}

const build = ({ low, motion }: Parameters<WorldFactory<DragonPresentation>>[0], loadHero = loadDragonHero): ReturnType<WorldFactory<DragonPresentation>> => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc2e3eb, 0.024);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 110);
  camera.position.set(0, 3.25, 10.8);
  camera.lookAt(0, 0.62, -7);
  scene.add(new THREE.HemisphereLight(0xe3f6ff, 0x8a7193, 2.4));
  const sunlight = new THREE.DirectionalLight(0xffe4bd, 3.0);
  sunlight.position.set(-5, 9, -2);
  scene.add(sunlight);
  const { clouds, sky } = cloudOcean(scene, low);
  const landscape = islandScape(scene, low);

  const portals = [portal(low), portal(low)];
  portals.forEach(({ group }, index) => {
    group.name = index === 0 ? "dragon-portal-left" : "dragon-portal-right";
    scene.add(group);
  });
  const winds = new THREE.Group();
  const ribbon = new THREE.BoxGeometry(1, 0.032, 1);
  const streams = laneColor.map((color) => new THREE.InstancedMesh(ribbon,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, depthWrite: false }), low ? 7 : 14,
  ));
  const windShape = new THREE.Object3D();
  streams.forEach((stream) => { stream.frustumCulled = false; winds.add(stream); });
  scene.add(winds);

  const { group: proceduralHero, face } = dragonModel(makeMaterial(0x379f8b), new THREE.MeshStandardMaterial({ color: 0xa7d875, side: THREE.DoubleSide, roughness: 0.81, flatShading: true }), makeMaterial(0xf3d594), low, true);
  const hero = new THREE.Group();
  hero.name = "dragon-lead";
  proceduralHero.name = "dragon-hero-procedural";
  hero.add(proceduralHero);
  const heroRequest = new AbortController();
  let importedHero: { model: THREE.Group; rig: NonNullable<ReturnType<typeof bindDragonHero>> } | undefined;
  void loadHero(heroRequest.signal).then((model) => {
    if (!model) return;
    try {
      if (heroRequest.signal.aborted) return;
      const rig = bindDragonHero(model, wingSpan);
      if (!rig) return;
      hero.add(model);
      proceduralHero.visible = false;
      importedHero = { model, rig };
    } finally {
      if (importedHero?.model !== model) disposeDragonHero(model);
    }
  }).catch(() => {
    // Continue with the procedural avatar if the GLB cannot be loaded.
  });
  const { group: young } = dragonModel(makeMaterial(0xd87372), new THREE.MeshStandardMaterial({ color: 0xffb479, side: THREE.DoubleSide, roughness: 0.85, flatShading: true }), makeMaterial(0xffd393), low);
  const hatchlings = batchHatchlings(young, 10);
  const companions = hatchlings.models;
  const dragons = [hero, ...companions];
  const wings = [proceduralHero, ...companions].map(wingPair);
  const flock = new THREE.Group();
  flock.name = "dragon-flock";
  flock.add(...dragons, hatchlings.display);
  scene.add(flock);
  const recruit = young;
  recruit.name = "dragon-recruit";
  const recruitWings = wingPair(recruit);
  const { group: wyvern } = dragonModel(makeMaterial(0x8d4770), new THREE.MeshStandardMaterial({ color: 0xda8287, side: THREE.DoubleSide, roughness: 0.73, flatShading: true }), makeMaterial(0xf2b979), low);
  const stormWings = wingPair(wyvern);
  scene.add(wyvern, recruit);
  wyvern.rotation.y = Math.PI;
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, low ? 16 : 24, low ? 12 : 16), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { age: { value: 0 }, charge: { value: 0 }, opacity: { value: 1 } },
    vertexShader: `varying vec3 local; varying vec3 eye; varying vec3 normalView;
      void main() { local = position; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        eye = -mv.xyz; normalView = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 local; varying vec3 eye; varying vec3 normalView;
      uniform float age; uniform float charge; uniform float opacity;
      void main() {
        float rim = pow(1.0 - max(dot(normalize(normalView), normalize(eye)), 0.0), 1.5);
        float bands = local.y * 3.0 + 0.45 * local.x + 0.24 * sin(3.0 * local.x - age);
        float silk = 1.0 - smoothstep(0.015, 0.085, abs(fract(bands) - 0.5));
        vec3 color = mix(vec3(0.35, 0.28, 0.54), vec3(0.83, 0.77, 0.99), rim + silk * 0.35);
        color = mix(color, vec3(1.0, 0.87, 0.55), charge * (0.32 + 0.48 * rim));
        gl_FragColor = vec4(color, (0.14 + rim * 0.63 + silk * 0.24) * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  shield.scale.set(3.78, 2.0, 0.91);
  scene.add(shield);
  const partingClouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xc5bee8, transparent: true, opacity: 0.52, depthWrite: false }), low ? 5 : 8);
  partingClouds.name = "dragon-storm-clouds";
  partingClouds.frustumCulled = false;
  const pulse = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.043, 4, low ? 18 : 30),
    new THREE.MeshBasicMaterial({ color: 0xffdf85, transparent: true, opacity: 0, depthWrite: false }));
  pulse.name = "dragon-gate-pulse";
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xffde83, transparent: true, opacity: 0.72, depthWrite: false }), low ? 6 : 12);
  sparks.name = "dragon-outcome-sparks";
  sparks.frustumCulled = false;
  const wake = wingtipWake(low);
  scene.add(partingClouds, pulse, sparks, wake.mesh);
  const home = new THREE.Vector3();
  const bossHome = new THREE.Vector3();
  const bypass = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const oppositeEdge = new THREE.Vector3();
  const landing = new THREE.Vector3();
  const cloudPlacement = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const entryPosition = new THREE.Vector3();
  const entryDirection = new THREE.Vector3();
  const trailPosition = new THREE.Vector3();
  const trailDirection = new THREE.Vector3();
  const trailOffset = new THREE.Vector3();
  const heading = new THREE.Matrix4();
  const origin = new THREE.Vector3();
  const axialRoll = new THREE.Quaternion();
  const trailHeading = new THREE.Quaternion();
  const inverseHeading = new THREE.Quaternion();
  const rollAxis = new THREE.Vector3(0, 0, 1);
  const particle = new THREE.Object3D();
  const portraitSlots = companions.map(() => new THREE.Vector3());
  let heroViewWidth = 1;
  let heroBaseScale = 1;
  let bossBaseScale = 1;
  let paths: ReturnType<typeof dragonFlightPaths>;

  function positionAt(target: THREE.Vector3, x: number, y: number, depth: number) {
    ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position);
    return target.copy(camera.position).addScaledVector(ray, (depth - camera.position.z) / ray.z);
  }

  const viewWidthAt = (y: number, depth: number) => positionAt(edge, 0, y, depth)
    .distanceTo(positionAt(oppositeEdge, 1, y, depth));

  // Keep the two gates above the left and right controls even when the full stage aspect changes.
  const resize = (width: number, height: number) => {
    const aspect = width / Math.max(1, height);
    const portrait = aspect < 1;
    sky.material.uniforms.aspect.value = aspect;
    camera.aspect = aspect;
    camera.fov = portrait ? 50 : 46;
    camera.lookAt(0, portrait ? -0.95 : 0.62, -7);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const gateY = portrait ? 0.51 : 0.46;
    const gateWidth = viewWidthAt(gateY, gateDepth);
    const gateScale = (gateWidth / portalDiameter) * Math.min(portrait ? 0.31 : 0.24, 0.44 / aspect);
    portals.forEach(({ group }, index) => {
      positionAt(group.position, index === 0 ? 0.25 : 0.75, gateY, gateDepth);
      group.scale.setScalar(gateScale);
    });

    const heroY = portrait ? 0.73 : 0.7;
    positionAt(home, 0.5, heroY, heroDepth);
    heroViewWidth = viewWidthAt(heroY, heroDepth);
    heroBaseScale = (heroViewWidth / wingSpan) * Math.min(portrait ? 0.49 : 0.35, 0.61 / aspect);
    positionAt(bypass, 0.5, gateY - 0.09, gateDepth);

    const bossY = portrait ? 0.45 : 0.42;
    positionAt(bossHome, 0.5, bossY, bossDepth);
    bossBaseScale = (viewWidthAt(bossY, bossDepth) / wingSpan) * Math.min(portrait ? 0.79 : 0.55, 0.77 / aspect);
    // Stagger pairs in a fan above the lead's wings. The end frame can show
    // all ten hatchlings, including on the short Solo viewport.
    portraitSlots.forEach((slot, i) => {
      const row = Math.floor(i / 2);
      const span = [0.25, 0.36, 0.19, 0.30, 0.10][row];
      const height = [0.505, 0.44, 0.405, 0.34, 0.305][row];
      positionAt(slot, 0.5 + (i % 2 ? 1 : -1) * span, height, home.z - 1.05 - row * 0.65);
    });
    paths = dragonFlightPaths(positionAt, home, [portals[0].group.position, portals[1].group.position], bypass, bossHome, heroViewWidth, portrait);
  };
  resize(1, 1);

  return {
    scene, camera, resize, anchors: { "portal-left": portals[0].anchor, "portal-right": portals[1].anchor },
    dispose() {
      heroRequest.abort();
      if (!importedHero) return;
      importedHero.rig.releaseAnimation();
      disposeDragonHero(importedHero.model);
      importedHero = undefined;
    },
    update(state, { time }) {
      const swing = motion ? time : 0;
      const boss = state.phase === "boss";
      const flying = state.phase === "flight";
      const correct = flying && state.outcome === "correct";
      const wrong = flying && state.outcome === "incorrect";
      const beat = sampleDragonMotion(state, motion);
      const { aim, side, flightMs, outroMs, cover, gust } = beat;
      const clearing = beat.aperture;
      const destination = state.chosenSide !== null ? portals[state.chosenSide].group.position : bypass;
      const returningToWait = flying ? THREE.MathUtils.smoothstep(flightMs, flightBeats.cover, GATE_FLIGHT_MS) : Number(!boss);
      let bank = -aim * 0.30;
      if (flying) {
        paths.answer(state.chosenSide, state.outcome, beat, motion, flock.position, direction);
        bank = answerBank(beat);
      } else if (boss) {
        const poseAge = motion ? outroMs : beat.resolved ? DRAGON_OUTRO_MS : 0;
        paths.finale(poseAge, state.bossOpened, beat, flock.position, direction);
        bank = state.bossOpened
          ? -Math.sin(Math.PI * beat.show) * 0.50 + beat.salute * 0.26
          : Math.sin(Math.PI * beat.detour) * 0.26;
        if (motion && state.entryFlight && outroMs < 190) {
          const entry: DragonPresentation = { ...state, ...state.entryFlight, phase: "flight" };
          const entering = sampleDragonMotion(entry);
          paths.answer(entry.chosenSide, entry.outcome, entering, true, entryPosition, entryDirection);
          const blend = 1 - THREE.MathUtils.smoothstep(outroMs, 0, 190);
          flock.position.lerp(entryPosition, blend);
          direction.lerp(entryDirection, blend).normalize();
          bank = THREE.MathUtils.lerp(bank, answerBank(entering), blend);
        }
      } else {
        flock.position.copy(home);
        flock.position.x += aim * heroViewWidth * 0.11;
        direction.set(aim * 0.075, 0, -1);
      }
      flock.visible = !motion || cover < 0.86;
      flock.position.y += Math.sin(swing * 2.3) * 0.045 * returningToWait;
      flock.quaternion.setFromRotationMatrix(heading.lookAt(origin, direction, up));
      if (motion || beat.resolved) flock.quaternion.multiply(axialRoll.setFromAxisAngle(rollAxis, bank));
      hero.scale.setScalar(heroBaseScale);
      const wingPose = dragonWingPose(state, beat, swing, motion);
      const animated = importedHero?.rig.animate(wingPose.primary, wingPose.secondary, wingPose.weight);
      if (!animated) {
        const leftLift = blendedDeflection(wingPose, false);
        const rightLift = blendedDeflection(wingPose, true);
        if (importedHero) importedHero.rig.flap(leftLift, -rightLift);
        else {
          wings[0][0].rotation.z = -rightLift;
          wings[0][1].rotation.z = leftLift;
        }
      }
      if (importedHero || face) {
        const blinkBeat = swing % 3.2;
        const blink = motion && !flying && !boss && blinkBeat > 3.02 ? Math.sin((blinkBeat - 3.02) / 0.18 * Math.PI) : 0;
        const gaze = aim || side * (1 - beat.approach) * 0.92 || beat.salute * 0.4;
        const reveal = beat.crossing ? motion ? THREE.MathUtils.smoothstep(flightMs, flightBeats.contact, 510) * (1 - beat.returning) : 1 : 0;
        const smile = correct ? reveal : beat.resolved ? state.bossOpened ? beat.salute : beat.detour * 0.42 : 0;
        const surprise = wrong ? motion ? gust : 0.75 : 0;
        if (importedHero) importedHero.rig.pose(gaze, smile, surprise, blink);
        else if (face) expressDragon(face, gaze, smile, surprise, blink);
      }
      const recruitSlot = Math.min(state.flock, dragons.length) - 1;
      const joining = correct && state.joined && state.chosenSide !== null && recruitSlot > 0;
      const following = boss && motion ? THREE.MathUtils.smoothstep(outroMs, 1_150, 1_475) : 0;
      const spread = boss && beat.resolved ? motion ? THREE.MathUtils.smoothstep(outroMs, flightBeats.wheel, flightBeats.hold) : 1 : 0;
      inverseHeading.copy(flock.quaternion).invert();
      dragons.forEach((model, index) => {
        model.visible = index < state.flock && !(joining && state.flock <= dragons.length && index === recruitSlot && beat.join < 1);
        if (index === 0) return;
        const lane = index % 2 === 0 ? 1 : -1;
        const row = Math.floor((index - 1) / 2);
        const formation = 1 - beat.gather * 0.26;
        model.scale.setScalar(heroBaseScale * (0.49 - 0.037 * row));
        model.position.set(lane * (1.44 + row * 0.25) * formation, 0.15 + row * 0.29, 0.93 - row * 0.60).multiplyScalar(heroBaseScale);
        model.rotation.set(0, 0, -bank * 0.22);
        if (following > 0 && model.visible) {
          const trailingAge = outroMs - (70 + row * 38);
          const delayed = sampleDragonMotion({ ...state, outroElapsedMs: trailingAge });
          paths.finale(trailingAge, state.bossOpened, delayed, trailPosition, trailDirection);
          trailHeading.setFromRotationMatrix(heading.lookAt(origin, trailDirection, up));
          trailOffset.set(model.position.x * 0.53, model.position.y, 0.18).applyQuaternion(trailHeading);
          trailPosition.add(trailOffset).sub(flock.position).applyQuaternion(inverseHeading);
          model.position.lerp(trailPosition, following);
          model.quaternion.slerp(trailHeading.premultiply(inverseHeading), following);
        }
        if (spread > 0 && model.visible) {
          trailPosition.copy(portraitSlots[index - 1]).sub(flock.position).applyQuaternion(inverseHeading);
          model.position.lerp(trailPosition, spread);
          model.quaternion.slerp(axialRoll.setFromAxisAngle(rollAxis, -lane * 0.13), spread);
        }
        const pushAge = outroMs - flightBeats.gather - (index - 1) * 54;
        const flap = !motion ? 0 : boss && pushAge >= 0 && pushAge < 410
          ? fallbackDeflection({ clip: "Launch", progress: flightRatio(pushAge, 0, 410) }, false)
          : Math.sin((boss ? outroMs * 0.001 : swing) * 5.25 - index * 0.64) * 0.27;
        wings[index][0].rotation.z = -flap;
        wings[index][1].rotation.z = flap;
      });
      hatchlings.update();
      recruit.visible = motion && joining && beat.crossing && beat.join < 1;
      if (recruit.visible) {
        const [skin, membrane] = hatchlingColors(recruitSlot - 1);
        ((recruit.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex(skin);
        ((recruitWings[0].children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex(membrane);
        flock.localToWorld(landing.copy(dragons[recruitSlot].position));
        const flutter = Math.sin(beat.join * Math.PI);
        recruit.position.copy(destination).lerp(landing, beat.join);
        recruit.position.x -= side * heroViewWidth * 0.13 * (1 - beat.join);
        recruit.position.y += (0.22 * (1 - beat.join) + flutter * 0.92) * heroBaseScale;
        recruit.position.z += (1 - beat.join) * 0.88;
        recruit.scale.setScalar(heroBaseScale * (0.45 + beat.join * 0.08));
        recruit.quaternion.copy(flock.quaternion).multiply(axialRoll.setFromAxisAngle(rollAxis, -side * 0.31 * flutter));
        const flap = Math.sin(swing * 10) * 0.39;
        recruitWings[0].rotation.z = -flap;
        recruitWings[1].rotation.z = flap;
      }
      const ascent = beat.dawn;
      landscape.position.set(-ascent * 1.1, -ascent * 6.6, ascent * 1.3);
      clouds.position.x = Math.sin(swing * 0.11) * 1.5 + ascent * 1.25;
      clouds.position.y = -ascent * 2.45;
      sky.material.uniforms.clearing.value = beat.dawn;
      sky.material.uniforms.storm.value = boss ? (motion ? beat.gather : 1) * (1 - beat.dawn) : 0;
      sky.material.uniforms.dawnX.value = state.bossOpened ? 0.34 : -0.46;
      sunlight.position.set(-5 + ascent * 1.5, 9 - ascent * 3.2, -2 + ascent * 12);
      sunlight.intensity = 3.0 + beat.dawn * 0.68;

      wake.mesh.visible = beat.wake > 0.01;
      if (wake.mesh.visible) {
        wake.mesh.material.opacity = beat.wake * 0.95;
        wake.trace(boss ? outroMs : flightMs, boss ? 320 : 125, heroBaseScale, (at, center, tangent) => {
          if (boss) {
            const past = sampleDragonMotion({ ...state, outroElapsedMs: at });
            paths.finale(at, state.bossOpened, past, center, tangent);
            return state.bossOpened ? -Math.sin(Math.PI * past.show) * 0.5 : Math.sin(Math.PI * past.detour) * 0.26;
          }
          const past = sampleDragonMotion({ ...state, flightProgress: at / GATE_FLIGHT_MS });
          paths.answer(state.chosenSide, state.outcome, past, true, center, tangent);
          return answerBank(past);
        });
      }

      portals.forEach(({ group, swirl, ring }, index) => {
        group.visible = !boss;
        swirl.material.uniforms.time.value = beat.gatesClosed ? 0 : swing;
        swirl.material.uniforms.closed.value = Number(beat.gatesClosed);
        const aimed = state.phase === "gate" && state.previewSide === index;
        const selected = flying && state.chosenSide === index;
        const accent = beat.gatesClosed ? 0 : selected || state.tutorialGate === index ? 1 : aimed ? 0.35 + 0.65 * state.previewStrength : 0;
        swirl.material.uniforms.accent.value = accent;
        ring.scale.setScalar(motion ? 1 + 0.04 * accent + Number(correct && selected) * beat.pulse * 0.095 : 1);
        ring.material.emissive.setHex(wrong && selected ? 0xc18fdf : 0x8df4bf);
        ring.material.emissiveIntensity = beat.gatesClosed ? 0.05 : 0.22 + 1.08 * accent;
      });

      const wave = boss && motion ? flightRatio(outroMs, 687, flightBeats.resolve) : 0;
      pulse.visible = wave > 0 && wave < 1 || beat.pulse > 0.006;
      if (pulse.visible && boss) {
        pulse.position.copy(flock.position).lerp(bossHome, wave);
        pulse.position.z += 0.66 * wave;
        pulse.scale.setScalar(bossBaseScale * (0.4 + wave * 1.4));
        pulse.material.color.setHex(0xe4f7ff);
        pulse.material.opacity = Math.sin(wave * Math.PI) * 0.75;
      } else if (pulse.visible && state.chosenSide !== null) {
        const gate = portals[state.chosenSide].group;
        pulse.position.copy(gate.position);
        pulse.position.z += 0.06;
        pulse.scale.setScalar(gate.scale.x * (1.02 + beat.aftermath * 0.66));
        pulse.material.color.setHex(0xffdf85);
        pulse.material.opacity = beat.pulse * 0.84;
      }

      const slipSpark = Math.sin(Math.PI * flightRatio(outroMs, 1_420, flightBeats.wheel));
      const saluteSpark = Math.sin(Math.PI * flightRatio(outroMs, flightBeats.show, DRAGON_OUTRO_MS));
      sparks.visible = motion && boss && state.bossOpened && Math.max(slipSpark, saluteSpark) > 0.025;
      if (sparks.visible) {
        sparks.material.opacity = Math.max(slipSpark, saluteSpark) * 0.82;
        const wing = slipSpark > saluteSpark ? -1 : 1;
        for (let index = 0; index < sparks.count; index += 1) {
          const trail = (index + 1) / sparks.count;
          particle.position.set(wing * (1.36 + trail * 0.23), 0.24 + Math.sin(index * 3) * trail * 0.56, 0.17 + trail * 2.30);
          particle.position.multiplyScalar(heroBaseScale).applyQuaternion(flock.quaternion).add(flock.position);
          particle.rotation.set(outroMs * 0.0017, trail * 12, index * 0.6);
          particle.scale.setScalar(heroBaseScale * (0.08 + (index % 3) * 0.028) * (1 - trail * 0.56));
          particle.updateMatrix();
          sparks.setMatrixAt(index, particle.matrix);
        }
        sparks.instanceMatrix.needsUpdate = true;
      }

      winds.visible = wrong && motion && gust > 0.03;
      if (winds.visible) streams.forEach((stream, lane) => {
        stream.position.set(flock.position.x + (lane - 1) * heroViewWidth * 0.17, flock.position.y - 0.13, flock.position.z);
        stream.material.opacity = gust * 0.48;
        for (let index = 0; index < stream.count; index += 1) {
          const spread = (index % 6) / 5;
          windShape.position.set((spread - 0.5 - side * beat.aftermath * 0.49) * 2.9, Math.sin(index * 1.34) * 0.28, -0.44 + (index % 3) * 0.2);
          windShape.rotation.y = side * 1.12 + Math.sin(index * 1.7) * 0.18;
          windShape.scale.set(0.034 + index % 3 * 0.012, 1, 0.68 + index % 4 * 0.19);
          windShape.updateMatrix();
          stream.setMatrixAt(index, windShape.matrix);
        }
        stream.instanceMatrix.needsUpdate = true;
      });

      wyvern.visible = boss && clearing < 0.999;
      shield.visible = boss && clearing < 0.98;
      wyvern.position.copy(bossHome);
      wyvern.position.y += Math.sin(swing * 3.3) * 0.15 + clearing * 0.76;
      wyvern.position.x -= clearing * bossBaseScale * 5.5;
      wyvern.position.z -= clearing * 2.15;
      wyvern.scale.setScalar(bossBaseScale * (1 - clearing * 0.33));
      wyvern.rotation.set(clearing * 0.18, Math.PI - clearing * 0.73, clearing * 0.23);
      stormWings[0].rotation.z = Math.sin(swing * 5.2) * 0.44;
      stormWings[1].rotation.z = -Math.sin(swing * 5.2) * 0.44;
      shield.position.copy(bossHome);
      shield.position.z += 0.85;
      shield.scale.set(2.25, 1.19, 0.54).multiplyScalar(bossBaseScale);
      shield.material.uniforms.age.value = motion ? outroMs * 0.002 : 0;
      shield.material.uniforms.charge.value = beat.push;
      shield.material.uniforms.opacity.value = 1 - clearing;
      partingClouds.visible = boss ? clearing < 0.99 : cover > 0.02;
      if (partingClouds.visible) {
        partingClouds.material.color.setHex(boss ? 0xb2a9cd : 0xe1f3f2);
        const count = partingClouds.count;
        for (let index = 0; index < count; index += 1) {
          const trail = index / (count - 1);
          if (boss) {
            const cloudSide = trail < 0.5 ? -1 : 1;
            particle.position.copy(bossHome);
            particle.position.x += ((trail - 0.5) * 5.2 + cloudSide * clearing * 3.1) * bossBaseScale;
            particle.position.y += (-0.62 + Math.sin(trail * Math.PI) * 0.34 + clearing * (0.55 + 0.38 * (index % 2))) * bossBaseScale;
            particle.position.z += 0.84;
            particle.scale.set(1.18, 0.49 + (index % 2) * 0.22, 0.49).multiplyScalar(bossBaseScale);
          } else {
            positionAt(cloudPlacement, 0.20 + trail * 0.60, 0.625 + Math.sin(trail * Math.PI) * 0.04, heroDepth + 1.22);
            particle.position.copy(cloudPlacement);
            particle.scale.set(0.87, 0.51 + (index % 2) * 0.12, 0.31).multiplyScalar(heroBaseScale);
          }
          particle.rotation.set(0, trail * 9, 0);
          particle.updateMatrix();
          partingClouds.setMatrixAt(index, particle.matrix);
        }
        partingClouds.material.opacity = boss ? 0.67 * (1 - clearing) : cover * 0.81;
        partingClouds.instanceMatrix.needsUpdate = true;
      }
    },
  };
};

export default build;
