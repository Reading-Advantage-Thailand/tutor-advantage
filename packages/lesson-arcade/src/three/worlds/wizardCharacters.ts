import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Point = [number, number, number];
type Section = [height: number, radiusX: number, radiusZ: number, offsetX?: number, offsetZ?: number];
type WizardAction = "idle" | "run" | "cast" | "charged" | "wrong" | "caught" | "escape" | "celebrate";
type ZombieAction = "idle" | "advance" | "recoil" | "dispel";
export type WizardFigureFrame = {
  time: number;
  motion: boolean;
  action: WizardAction;
  progress: number;
  aimAt?: THREE.Vector3;
};
export type ZombieFigureFrame = {
  time: number;
  motion: boolean;
  action: ZombieAction;
  progress: number;
  charged?: boolean;
};

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);
const accent = (t: number, start: number, peak: number, end: number) =>
  smooth(t, start, peak) * (1 - smooth(t, peak, end));

function joint(parent: THREE.Group, at: Point, name: string) {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(...at);
  parent.add(pivot);
  return pivot;
}

/** Each moving part draws once. Baked vertex colours carry clothing, face and trim. */
function figureKit(low: boolean) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const part = new Map<THREE.Group, THREE.BufferGeometry[]>();
  const sides = low ? 10 : 16;
  function piece(
    parent: THREE.Group,
    geometry: THREE.BufferGeometry,
    tint: number,
    at: Point,
    rotation: Point = [0, 0, 0],
  ) {
    geometry.deleteAttribute("uv");
    if (!geometry.index)
      geometry.setIndex(Array.from({ length: geometry.getAttribute("position").count }, (_, i) => i));
    geometry.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
    geometry.translate(...at);
    const color = new THREE.Color(tint);
    const rgb = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    const batch = part.get(parent) ?? [];
    batch.push(geometry);
    part.set(parent, batch);
  }
  function oval(parent: THREE.Group, color: number, at: Point, size: Point, rotation?: Point) {
    const smallDetail = Math.max(...size) < 0.091;
    const width = smallDetail ? (low ? 7 : 10) : sides;
    const height = smallDetail ? (low ? 4 : 6) : (low ? 6 : 10);
    piece(parent, new THREE.SphereGeometry(1, width, height).scale(...size), color, at, rotation);
  }
  function rod(parent: THREE.Group, color: number, from: Point, to: Point, base: number, tip: number) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    const tube = new THREE.CylinderGeometry(tip, base, direction.length(), low ? 7 : 10);
    tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
    const p = a.lerp(b, 0.5);
    piece(parent, tube, color, [p.x, p.y, p.z]);
  }
  // An offset at each ring gives the floppy felt hat, coat and mossy faces
  // their own profile even when the mobile renderer uses only ten sides.
  function profile(parent: THREE.Group, color: number, sections: Section[], at: Point = [0, 0, 0], rotation?: Point) {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const [y, rx, rz, x = 0, z = 0] of sections) {
      for (let i = 0; i < sides; i++) {
        const theta = (i * Math.PI * 2) / sides;
        positions.push(x + rx * Math.cos(theta), y, z + rz * Math.sin(theta));
      }
    }
    for (let ring = 0; ring < sections.length - 1; ring++) {
      for (let i = 0; i < sides; i++) {
        const a = ring * sides + i,
          b = ring * sides + ((i + 1) % sides);
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    for (let i = 1; i < sides - 1; i++) {
      const top = (sections.length - 1) * sides;
      indices.push(0, i, i + 1, top, top + i + 1, top + i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    piece(parent, geometry, color, at, rotation);
  }
  function finish() {
    for (const [parent, parts] of part) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      parent.add(mesh);
      for (const geo of parts) geo.dispose();
    }
  }
  return { oval, rod, profile, piece, finish };
}

export const WIZARD_STRIDE_HZ = 1.75;
const SUPPORT = 0.43;
const TAU = Math.PI * 2;
const THIGH = 0.195;
const SHIN = 0.183;
const ANKLE_HEIGHT = 0.052;
const mix = THREE.MathUtils.lerp;

// Work in the runner's sagittal plane. Solving both links lets the sole travel
// with the masonry during contact while the knee folds on the returning leg.
function setLeg(
  hip: THREE.Object3D,
  knee: THREE.Object3D,
  foot: THREE.Object3D,
  ankleY: number,
  ankleZ: number,
  bootPitch: number,
  thighLength = THIGH,
  shinLength = SHIN,
) {
  const down = hip.position.y - ankleY;
  const reach = Math.min(thighLength + shinLength - 0.0001, Math.hypot(down, ankleZ));
  const direction = Math.atan2(ankleZ, down);
  const upper =
    direction +
    Math.acos(
      THREE.MathUtils.clamp(
        (thighLength * thighLength + reach * reach - shinLength * shinLength) / (2 * thighLength * reach),
        -1,
        1,
      ),
    );
  const lower =
    direction -
    Math.acos(
      THREE.MathUtils.clamp(
        (shinLength * shinLength + reach * reach - thighLength * thighLength) / (2 * shinLength * reach),
        -1,
        1,
      ),
    );
  hip.rotation.x = -upper;
  knee.rotation.x = upper - lower;
  foot.rotation.x = lower + bootPitch;
}

export function createWizardFigure(low: boolean) {
  const group = new THREE.Group();
  const { oval, rod, profile, piece, finish } = figureKit(low);
  const plum = 0x483178,
    violet = 0x8053c1,
    velvet = 0x613c98,
    trim = 0xffcf71;
  const leather = 0x553b49,
    sole = 0x332d47,
    scarf = 0x33bbb6,
    lining = 0x17677e;
  const hair = 0x65373c,
    skin = 0xf2b788;
  const body = joint(group, [0, 0.386, 0], "wizard-coat");
  const legs = [-1, 1].map((sign) => {
    const hip = joint(group, [sign * 0.088, 0.326, 0], "wizard-leg");
    const knee = joint(hip, [0, -THIGH, 0], "wizard-knee");
    const foot = joint(knee, [0, -SHIN, 0], "wizard-boot");
    oval(hip, 0x4e446e, [0, -0.097, 0], [0.069, 0.123, 0.07]);
    profile(knee, leather, [
      [-SHIN, 0.053, 0.053],
      [-0.092, 0.061, 0.058],
      [-0.025, 0.071, 0.068],
      [0, 0.062, 0.066],
    ]);
    profile(knee, 0xb77748, [
      [-0.064, 0.066, 0.065],
      [-0.052, 0.069, 0.066],
    ]);
    profile(foot, sole, [
      [-ANKLE_HEIGHT, 0.066, 0.095, 0, 0.027],
      [-0.035, 0.073, 0.106, 0, 0.036],
    ]);
    profile(foot, leather, [
      [-0.038, 0.073, 0.106, 0, 0.036],
      [-0.018, 0.074, 0.106, 0, 0.038],
      [0.015, 0.061, 0.082, 0, 0.016],
      [0.035, 0.049, 0.053],
    ]);
    const contact = joint(foot, [0, -ANKLE_HEIGHT, 0.027], "wizard-sole");
    return { hip, knee, foot, contact };
  });
  const soles = legs.map((leg) => leg.contact);

  profile(body, plum, [
    [-0.146, 0.157, 0.128, 0, -0.027],
    [-0.136, 0.194, 0.149, 0, -0.023],
    [-0.074, 0.188, 0.144, 0, -0.014],
    [0.028, 0.135, 0.111],
    [0.111, 0.163, 0.128],
    [0.164, 0.164, 0.118],
    [0.207, 0.08, 0.078],
  ]);
  profile(body, violet, [
    [-0.134, 0.194, 0.149, 0, -0.023],
    [-0.108, 0.194, 0.15, 0, -0.021],
  ]);
  profile(body, 0xc59465, [
    [-0.11, 0.193, 0.15, 0, -0.021],
    [-0.103, 0.191, 0.149, 0, -0.019],
  ]);
  profile(body, leather, [
    [-0.009, 0.154, 0.125],
    [0.024, 0.141, 0.118],
  ]);
  oval(body, trim, [0, 0.012, 0.123], [0.027, 0.025, 0.011]);
  profile(
    body,
    scarf,
    [
      [0.148, 0.17, 0.123],
      [0.163, 0.183, 0.13],
      [0.195, 0.164, 0.118],
      [0.206, 0.111, 0.088],
    ],
    [0, 0, 0.013],
  );
  oval(body, trim, [0, 0.151, 0.143], [0.034, 0.034, 0.016]);
  oval(body, 0x2f9c9f, [0, 0.155, 0.158], [0.015, 0.018, 0.007]);
  const cape = joint(body, [0, 0.17, -0.095], "wizard-travelling-cape");
  // The short mantle streams behind the runner. Offsetting the lower rings
  // keeps the lining visible from the side, clear of the moving legs.
  profile(cape, lining, [
    [-0.202, 0.11, 0.029, 0.035, -0.22],
    [-0.149, 0.151, 0.037, 0.023, -0.175],
    [-0.058, 0.165, 0.063, 0, -0.066],
    [0.003, 0.134, 0.056],
  ]);
  profile(cape, scarf, [
    [-0.201, 0.115, 0.014, 0.033, -0.238],
    [-0.145, 0.151, 0.026, 0.022, -0.193],
    [-0.057, 0.171, 0.045, 0, -0.086],
    [0.017, 0.129, 0.048, 0, -0.014],
  ]);
  rod(cape, trim, [-0.073, -0.192, -0.229], [0.14, -0.2, -0.23], 0.006, 0.006);

  const head = joint(body, [0, 0.331, 0.027], "wizard-face");
  oval(head, hair, [0, 0.018, -0.031], [0.193, 0.178, 0.166]);
  profile(head, skin, [
    [-0.148, 0.062, 0.085, 0, 0.025],
    [-0.117, 0.135, 0.125, 0, 0.03],
    [-0.044, 0.178, 0.155, 0, 0.025],
    [0.059, 0.186, 0.155, 0, 0.017],
    [0.115, 0.159, 0.139],
    [0.151, 0.098, 0.109],
  ]);
  oval(head, skin, [0, -0.024, 0.177], [0.037, 0.033, 0.039]);
  for (const sign of [-1, 1]) {
    oval(head, skin, [sign * 0.176, -0.012, 0.003], [0.048, 0.056, 0.038]);
    oval(head, 0xd38977, [sign * 0.21, -0.011, 0.014], [0.014, 0.029, 0.021]);
    oval(head, hair, [sign * 0.16, 0.043, 0.077], [0.039, 0.082, 0.073], [0.3, 0, -sign * 0.23]);
    oval(head, 0xdc8b79, [sign * 0.11, -0.043, 0.146], [0.035, 0.016, 0.016], [0, sign * 0.48, 0]);
    rod(head, hair, [sign * 0.042, 0.075, 0.167], [sign * 0.117, 0.071, 0.139], 0.012, 0.009);
  }
  oval(head, 0x845039, [-0.063, 0.108, 0.125], [0.104, 0.054, 0.045], [0.12, 0.06, -0.3]);
  oval(head, hair, [0.066, 0.112, 0.111], [0.089, 0.046, 0.048], [0.12, -0.06, 0.42]);
  const attentive = joint(head, [0, 0, 0], "wizard-focused-expression");
  const happy = joint(head, [0, 0, 0], "wizard-joyful-expression");
  for (const sign of [-1, 1]) {
    oval(attentive, 0x342939, [sign * 0.078, 0.02, 0.162], [0.039, 0.047, 0.019], [0, sign * 0.35, -sign * 0.03]);
    oval(attentive, 0xffefd7, [sign * 0.078, 0.018, 0.169], [0.033, 0.039, 0.017], [0, sign * 0.35, 0]);
    oval(attentive, 0x28515b, [sign * 0.08, 0.018, 0.182], [0.022, 0.031, 0.012], [0, sign * 0.35, 0]);
    oval(attentive, 0x24263a, [sign * 0.08, 0.023, 0.19], [0.014, 0.021, 0.008]);
    oval(attentive, 0xfff7d7, [sign * 0.078 - 0.005, 0.033, 0.196], [0.0075, 0.008, 0.005]);
    rod(happy, 0x44303e, [sign * 0.044, 0.012, 0.18], [sign * 0.072, 0.036, 0.18], 0.01, 0.012);
    rod(happy, 0x44303e, [sign * 0.072, 0.036, 0.18], [sign * 0.112, 0.012, 0.157], 0.012, 0.009);
  }
  rod(attentive, 0x995448, [-0.033, -0.073, 0.158], [0.003, -0.079, 0.164], 0.007, 0.007);
  rod(attentive, 0x995448, [0.003, -0.079, 0.164], [0.042, -0.064, 0.16], 0.007, 0.008);
  oval(happy, 0x87454b, [0, -0.072, 0.159], [0.052, 0.035, 0.014], [0.16, 0, 0.035]);
  oval(happy, 0xfff1d8, [0, -0.057, 0.17], [0.042, 0.012, 0.006]);
  const hat = joint(head, [0, 0.131, -0.026], "wizard-felt-hat");
  profile(hat, plum, [
    [-0.019, 0.251, 0.208, 0, -0.024],
    [-0.011, 0.3, 0.232, 0, -0.027],
    [0.004, 0.309, 0.239, 0, -0.028],
    [0.027, 0.259, 0.212],
    [0.044, 0.182, 0.158],
  ]);
  profile(hat, violet, [
    [0.027, 0.187, 0.157],
    [0.103, 0.164, 0.14, -0.008, -0.007],
    [0.189, 0.136, 0.112, -0.017, -0.028],
    [0.265, 0.096, 0.083, -0.033, -0.077],
    [0.314, 0.072, 0.065, -0.049, -0.156],
    [0.324, 0.045, 0.043, -0.071, -0.225],
    [0.307, 0.022, 0.021, -0.089, -0.283],
    [0.276, 0.006, 0.007, -0.094, -0.303],
  ]);
  profile(hat, velvet, [
    [0.042, 0.187, 0.158],
    [0.086, 0.174, 0.152, -0.006, -0.005],
  ]);
  profile(hat, trim, [
    [0.048, 0.187, 0.159],
    [0.058, 0.184, 0.158, -0.003, -0.002],
  ]);
  // A gilt crescent clasp breaks up the brim even in a profile shot.
  rod(hat, trim, [-0.118, 0.07, 0.115], [-0.156, 0.093, 0.084], 0.012, 0.01);
  piece(hat, new THREE.OctahedronGeometry(0.029).scale(0.8, 1.32, 0.53), 0x8befe1, [-0.117, 0.081, 0.126]);

  const arms = [-1, 1].map((sign) => {
    const arm = joint(body, [sign * 0.14, 0.145, 0], sign === -1 ? "wizard-casting-arm" : "wizard-free-arm");
    const elbow = joint(arm, [sign * 0.034, -0.137, 0.014], "wizard-elbow");
    rod(arm, violet, [0, -0.004, 0], [sign * 0.033, -0.127, 0.013], 0.074, 0.062);
    oval(arm, velvet, [0, -0.018, -0.002], [0.076, 0.067, 0.069]);
    rod(elbow, violet, [0, 0.005, 0], [sign * 0.016, -0.101, 0.022], 0.064, 0.075);
    rod(elbow, trim, [sign * 0.015, -0.087, 0.02], [sign * 0.017, -0.104, 0.022], 0.074, 0.074);
    const hand: Point = [sign * 0.02, -0.124, 0.03];
    oval(elbow, skin, hand, [0.054, 0.061, 0.054]);
    oval(elbow, skin, [sign * 0.043, -0.111, 0.06], [0.023, 0.034, 0.026]);
    return { arm, elbow, hand };
  });
  const casting = arms[0];
  const wrist = joint(casting.elbow, casting.hand, "wizard-grip");
  const gem: Point = [-0.032, 0.496, 0.03];
  rod(wrist, 0x654441, [0.018, -0.217, -0.014], [-0.018, 0.337, 0.018], 0.021, 0.027);
  rod(wrist, 0xa1744d, [0.018, -0.217, -0.014], [0.014, -0.165, -0.011], 0.022, 0.025);
  for (const y of [-0.065, 0.073, 0.277]) {
    rod(
      wrist,
      trim,
      [0.002 - y * 0.065, y, 0.003 + y * 0.05],
      [0.001 - y * 0.065, y + 0.019, 0.004 + y * 0.05],
      0.029,
      0.031,
    );
  }
  rod(wrist, trim, [-0.018, 0.323, 0.018], [-0.073, 0.401, 0.024], 0.029, 0.024);
  rod(wrist, trim, [-0.073, 0.401, 0.024], [-0.063, 0.469, 0.03], 0.024, 0.009);
  rod(wrist, 0xe8ae60, [-0.018, 0.323, 0.018], [0.025, 0.399, 0.018], 0.028, 0.02);
  rod(wrist, trim, [0.025, 0.399, 0.018], [0.009, 0.437, 0.026], 0.02, 0.011);
  piece(wrist, new THREE.OctahedronGeometry(0.069).scale(0.83, 1.46, 0.83), 0x7bf1e1, gem, [0, 0.38, 0.08]);
  const wandTip = joint(wrist, gem, "wizard-wand-tip");
  const neutralAim = new THREE.Vector3(...gem).normalize();
  const localAim = new THREE.Vector3(),
    gripRotation = new THREE.Quaternion();
  finish();

  function pose({ action, progress, time, motion, aimAt }: WizardFigureFrame) {
    const cast = action === "cast" || action === "charged";
    const windup = cast && motion ? accent(progress, 0, 0.18, 0.42) : 0;
    const release = cast ? (motion ? accent(progress, 0.13, 0.39, 0.96) : 0.68) : 0;
    const flinch = action === "caught" ? 0.92 : action === "wrong" ? (motion ? accent(progress, 0, 0.32, 1) : 0.64) : 0;
    const cheering = action === "celebrate" || action === "escape";
    const joy = cheering ? (motion ? smooth(progress, 0, 0.65) : 1) : 0;
    const landing = cheering && motion ? accent(progress, 0.56, 0.72, 0.91) : 0;
    const running = action === "run" || action === "cast";
    const cycle = running && motion ? (time * WIZARD_STRIDE_HZ) % 1 : 0.16;
    const swing = running ? Math.cos(TAU * cycle) : 0;
    const rise = running && motion ? (0.024 * (1 - Math.cos(TAU * (cycle - 0.1) * 2))) / 2 : 0;
    const hipY = 0.318 + rise - 0.039 * flinch - 0.02 * windup - 0.018 * landing;
    for (let i = 0; i < legs.length; i++) {
      const { hip, knee, foot } = legs[i];
      const p = (cycle + i * 0.5) % 1;
      let z = i === 0 ? 0.048 : -0.044;
      let y = ANKLE_HEIGHT,
        pitch = 0;
      if (running) {
        // 1.75 world units/second at scale 1.15 and a 1.17-radian heading.
        // Contact length = local ground speed × support time per stride.
        const halfContact = 0.203;
        if (p < SUPPORT) {
          z = mix(halfContact, -halfContact, p / SUPPORT);
        } else {
          const u = (p - SUPPORT) / (1 - SUPPORT);
          const lift = Math.sin(Math.PI * u);
          z = mix(-halfContact, halfContact, smooth(u, 0, 1)) - 0.04 * Math.sin(TAU * u);
          y += 0.121 * lift * (1.16 - 0.45 * u);
          pitch = 0.52 * lift * (1 - u) - 0.17 * lift * u;
        }
      }
      hip.position.y = hipY;
      setLeg(hip, knee, foot, y, z, pitch);
    }
    body.position.set(0, hipY + 0.078, 0);
    body.rotation.set(
      0.12 * Number(running) - 0.18 * windup + 0.12 * release - 0.25 * flinch - 0.055 * joy,
      0.103 * swing - 0.18 * release,
      -0.028 * swing + 0.05 * joy,
    );
    head.rotation.set(
      -0.1 - 0.047 * Number(running) - (0.05 * rise) / 0.024 + 0.24 * flinch - 0.075 * joy,
      -0.17 + 0.08 * swing,
      -0.044 + 0.11 * flinch + 0.055 * joy,
    );
    hat.rotation.set(
      -0.085 + 0.055 * Number(running) * Math.sin(TAU * cycle - 0.7) - 0.07 * release,
      0,
      0.07 + 0.05 * windup,
    );
    cape.rotation.set(
      0.055 + 0.19 * Number(running) + 0.085 * Number(running) * Math.sin(TAU * cycle - 0.8) + 0.21 * release,
      0.13 * swing,
      -0.06,
    );
    attentive.visible = joy < 0.38;
    happy.visible = !attentive.visible;
    for (let i = 0; i < arms.length; i++) {
      const { arm, elbow } = arms[i];
      const sign = i === 0 ? -1 : 1;
      const pump = swing * (i === 0 ? 1 : -1);
      // The free elbow pumps across the cycle. Carry the staff in front of the
      // near shoulder so the crystal stays beyond the nose in profile.
      const shoulderPitch = i === 0 ? -0.45 + 0.31 * pump : 0.07 + 0.65 * pump;
      arm.rotation.set(shoulderPitch + 0.1 * flinch, sign * 0.04, sign * 0.14);
      elbow.rotation.set(-0.87 + 0.17 * pump, 0, sign * 0.035);
      if (cast && i === 0) {
        arm.rotation.x += 0.48 * windup - 1.13 * release;
        elbow.rotation.x += -0.41 * windup + 0.55 * release;
      }
      if (cheering) {
        arm.rotation.x = mix(arm.rotation.x, -0.29, joy);
        arm.rotation.z = mix(arm.rotation.z, sign * (i === 0 ? 2.61 : 1.79), joy);
        elbow.rotation.x = mix(elbow.rotation.x, i === 0 ? -0.28 : -1.53, joy);
        elbow.rotation.z = sign * 0.12 * joy;
      } else if (flinch > 0) {
        arm.rotation.x -= 0.75 * flinch;
        arm.rotation.z += sign * 0.38 * flinch;
      }
    }
    // Set the staff direction in hero coordinates after both arm links move.
    // This keeps the crystal out in silhouette during the run and up when cheering.
    group.localToWorld(localAim.set(-0.35, 0.99 + 0.62 * joy, mix(1.04 + 0.05 * swing, 0.18, joy)));
    if (cast && aimAt) localAim.lerp(aimAt, release);
    casting.elbow.worldToLocal(localAim).sub(wrist.position).normalize();
    wrist.quaternion.copy(gripRotation.setFromUnitVectors(neutralAim, localAim));
  }
  pose({ action: "idle", progress: 0, time: 0, motion: false });
  return { group, wandTip, soles, pose };
}
export function createZombieFigure(low: boolean, index: number) {
  const group = new THREE.Group();
  const { oval, rod, profile, finish } = figureKit(low);
  const gardener = index % 2 === 0;
  const skin = gardener ? 0x91c878 : 0x6ebcaf,
    nose = gardener ? 0x72a269 : 0x4c9088;
  const jacket = gardener ? 0xb6594a : 0x587392,
    cuff = gardener ? 0xeea762 : 0xebc278;
  const ink = 0x302c45,
    eye = 0xffe5a4;
  const body = joint(group, [0, 0.294, 0], "zombie-coat");
  profile(body, jacket, [
    [-0.075, 0.162, 0.116],
    [-0.023, 0.19, 0.138],
    [0.114, 0.188, 0.128],
    [0.167, 0.127, 0.104],
  ]);
  oval(body, cuff, [0.009, 0.103, 0.126], [0.038, 0.043, 0.015]);
  if (gardener) {
    rod(body, 0x714347, [-0.135, 0.141, 0.076], [0.122, -0.042, 0.108], 0.023, 0.032);
    oval(body, cuff, [0.118, -0.04, 0.111], [0.063, 0.047, 0.035], [0, 0, -0.12]);
    profile(body, 0x79594e, [
      [-0.072, 0.17, 0.118],
      [-0.052, 0.182, 0.132],
    ]);
    rod(body, 0x965643, [-0.097, 0.151, 0.094], [-0.051, 0.082, 0.12], 0.018, 0.012);
  } else {
    rod(body, 0xcda467, [-0.131, 0.137, 0.068], [0.123, -0.043, 0.103], 0.017, 0.021);
    profile(
      body,
      0x986654,
      [
        [-0.07, 0.058, 0.048],
        [-0.04, 0.083, 0.058],
        [0.032, 0.088, 0.057],
        [0.05, 0.066, 0.05],
      ],
      [-0.139, -0.028, -0.087],
      [0, 0.14, -0.19],
    );
    oval(body, cuff, [-0.171, -0.017, -0.129], [0.022, 0.016, 0.011]);
  }
  const head = joint(body, [0.012, 0.301, 0.051], "zombie-face");
  profile(head, skin, [
    [-0.156, 0.107, 0.102],
    [-0.118, 0.166, 0.149],
    [-0.042, 0.208, 0.167],
    [0.082, 0.213, 0.171],
    [0.148, 0.167, 0.129],
    [0.164, 0.097, 0.081],
  ]);
  for (const sign of [-1, 1]) {
    oval(head, skin, [sign * 0.203, -0.021, -0.003], [0.045, 0.052, 0.035], [0, 0, -sign * 0.38]);
    oval(head, ink, [sign * 0.075, 0.017, 0.147], [0.055, 0.059, 0.029]);
    oval(head, eye, [sign * 0.075, 0.015, 0.164], [0.043, 0.045, 0.025]);
    oval(head, ink, [sign * 0.075 + 0.008, 0.013, 0.186], [0.019, 0.025, 0.012]);
    oval(head, 0xfff6db, [sign * 0.075 + 0.004, 0.024, 0.195], [0.008, 0.009, 0.005]);
    oval(head, nose, [sign * 0.192, -0.046, 0.033], [0.017, 0.027, 0.042], [-0.16, 0, 0]);
  }
  oval(head, nose, [0, -0.026, 0.17], [0.045, 0.032, 0.027]);
  rod(head, nose, [-0.125, 0.062, 0.135], [-0.033, 0.036, 0.166], 0.015, 0.019);
  rod(head, nose, [0.037, 0.065, 0.159], [0.114, 0.083, 0.137], 0.014, 0.018);
  oval(head, ink, [0.001, -0.075, 0.152], [0.07, 0.027, 0.019], [0, 0, 0.11]);
  oval(head, eye, [0.03, -0.064, 0.167], [0.017, 0.017, 0.008]);
  if (gardener) {
    oval(head, 0x627945, [-0.032, 0.145, -0.014], [0.162, 0.045, 0.128]);
    rod(head, 0x506047, [-0.036, 0.162, -0.022], [-0.047, 0.246, -0.033], 0.014, 0.01);
    oval(head, 0xb9d76b, [-0.108, 0.243, -0.034], [0.086, 0.037, 0.034], [0, 0, -0.37]);
    oval(head, 0x7ba65c, [0.001, 0.266, -0.04], [0.069, 0.032, 0.033], [0, 0, 0.55]);
  } else {
    const cap = joint(head, [0, 0, 0], "zombie-courier-cap");
    profile(cap, 0x42435f, [
      [0.114, 0.19, 0.15],
      [0.155, 0.206, 0.164],
      [0.19, 0.158, 0.136, 0.036, -0.023],
      [0.203, 0.082, 0.073, 0.061, -0.026],
    ]);
    oval(cap, cuff, [0.036, 0.142, 0.128], [0.185, 0.025, 0.078], [0, -0.07, -0.09]);
  }
  for (const sign of [-1, 1]) {
    const arm = joint(body, [sign * 0.161, 0.108, -0.003], "zombie-arm");
    rod(arm, jacket, [0, 0, 0], [sign * 0.069, -0.062, 0.102], 0.067, 0.075);
    rod(arm, cuff, [sign * 0.066, -0.06, 0.1], [sign * 0.083, -0.059, 0.132], 0.073, 0.067);
    oval(arm, skin, [sign * 0.086, -0.047, 0.185], [0.057, 0.048, 0.094], [-0.1, 0, 0]);
    rod(arm, skin, [sign * 0.061, -0.047, 0.217], [sign * 0.042, -0.023, 0.269], 0.021, 0.014);
    rod(arm, skin, [sign * 0.099, -0.041, 0.232], [sign * 0.104, -0.035, 0.28], 0.023, 0.013);
  }
  for (const sign of [-1, 1]) {
    const leg = joint(group, [sign * 0.088, 0.246, 0], "zombie-leg");
    const knee = joint(leg, [0, -0.155, 0], "zombie-knee");
    const boot = joint(knee, [0, -0.148, 0], "zombie-boot");
    profile(leg, 0x4e495c, [
      [-0.15, 0.063, 0.068],
      [-0.115, 0.071, 0.073],
      [0, 0.072, 0.084],
    ]);
    profile(knee, 0x555069, [
      [-0.151, 0.051, 0.05],
      [-0.055, 0.061, 0.059],
      [0.006, 0.061, 0.066],
    ]);
    profile(knee, 0x88716b, [
      [-0.06, 0.063, 0.061],
      [-0.04, 0.064, 0.061],
    ]);
    profile(boot, 0x473d46, [
      [-0.042, 0.065, 0.095, 0, 0.035],
      [-0.025, 0.072, 0.103, 0, 0.034],
      [0.003, 0.066, 0.092, 0, 0.022],
      [0.039, 0.049, 0.056],
    ]);
  }
  finish();
  return bindZombieFigure(group, index);
}

/** Pooled copies have independent limb transforms and share geometry and materials. */
export function bindZombieFigure(group: THREE.Group, index: number) {
  const gardener = index % 2 === 0;
  const body = group.getObjectByName("zombie-coat")!;
  const head = group.getObjectByName("zombie-face")!;
  const legs = group.getObjectsByProperty("name", "zombie-leg");
  const knees = group.getObjectsByProperty("name", "zombie-knee");
  const boots = group.getObjectsByProperty("name", "zombie-boot");
  const arms = group.getObjectsByProperty("name", "zombie-arm");
  function pose({ action, progress, time, motion, charged = false }: ZombieFigureFrame) {
    const sway = motion ? Math.sin(time * 2.7 + index * 1.9) : 0;
    const walking = action === "advance";
    const cycle = walking && motion ? progress : 0.11;
    const step = walking ? Math.cos(cycle * TAU) : 0;
    const knock =
      action === "recoil" || action === "dispel"
        ? motion
          ? accent(progress, 0, 0.28, 1) * (charged ? 1.22 : 1)
          : 0.43
        : 0;
    const vanish = action === "dispel" && motion ? smooth(progress, 0.15, 1) : 0;
    body.rotation.set(
      0.12 + (walking ? 0.12 : 0) - knock * 0.55,
      knock * (gardener ? -0.19 : 0.19),
      -sway * 0.043 + step * 0.11,
    );
    const limp = walking ? Math.sin(cycle * TAU - 0.4) : 0;
    body.position.y = 0.291 + 0.011 * sway + 0.011 * limp;
    head.rotation.set(
      -0.21 - sway * 0.03 - knock * 0.21,
      (gardener ? -0.15 : -0.09) + step * 0.063,
      (gardener ? -0.13 : 0.09) + 0.055 * limp,
    );
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      arms[i].rotation.set(
        -0.53 + side * (gardener ? 0.25 : -0.19) + step * side * 0.45 + sway * side * 0.075 - knock * 0.65,
        -side * knock * 0.2,
        side * (0.1 + knock * 0.85 + vanish * 0.53),
      );
      const p = (cycle + i * 0.5) % 1;
      let y = 0.042;
      let z = i === 0 ? 0.046 : -0.052;
      let pitch = 0;
      if (walking) {
        const support = i === index % 2 ? 0.52 : 0.46;
        const halfStride = i === index % 2 ? 0.2 : 0.185;
        if (p < support) z = mix(halfStride, -halfStride, p / support);
        else {
          const u = (p - support) / (1 - support);
          z = mix(-halfStride, halfStride, smooth(u, 0, 1));
          y += Math.sin(Math.PI * u) * (i === index % 2 ? 0.04 : 0.091);
          pitch = 0.36 * Math.sin(Math.PI * u);
        }
      }
      legs[i].position.y = 0.24 + 0.009 * limp;
      setLeg(legs[i], knees[i], boots[i], y + knock * 0.055, z, pitch, 0.155, 0.148);
    }
  }
  pose({ action: "idle", progress: 0, time: 0, motion: false });
  return { group, pose };
}
