import * as THREE from "three";

type Point = [number, number, number];
type Ring = [y: number, width: number, depth: number, centerX?: number, centerZ?: number];
type Paint = keyof typeof inks;
const inks = {
  skin: 0xffd2a7,
  warmSkin: 0xda997d,
  hair: 0xd97e43,
  hairLight: 0xffbb68,
  hairShade: 0xa94f46,
  cloth: 0x307c76,
  hem: 0x214c57,
  linen: 0xffdfaa,
  stripe: 0xf7b448,
  dark: 0x433348,
  boots: 0x624549,
  sole: 0x3b3342,
  metal: 0xf8b85a,
  leaf: 0x9bc765,
  leafDark: 0x477865,
  horn: 0x8c5549,
  tip: 0xf9d798,
  white: 0xfff3db,
  iris: 0x976338,
  glint: 0xfffbde,
  lashes: 0x492f37,
  blush: 0xf1a48e,
  mouth: 0xad5658,
};
const palettes: Record<Paint, number>[] = [
  inks,
  {
    ...inks,
    skin: 0xe3b298,
    warmSkin: 0xb4776c,
    blush: 0xd18c80,
    hair: 0x65577c,
    hairShade: 0x453f61,
    hairLight: 0xa294a8,
    cloth: 0xad5367,
    hem: 0x673e56,
    stripe: 0xe9a977,
    iris: 0x668785,
  },
  {
    ...inks,
    skin: 0xc58e71,
    warmSkin: 0x9e675c,
    blush: 0xb7786d,
    hair: 0x53413f,
    hairShade: 0x3e343c,
    hairLight: 0x916653,
    cloth: 0x566e9a,
    hem: 0x333f63,
    stripe: 0xc6cc94,
    iris: 0x966943,
  },
];
const keys = Object.keys(inks) as Paint[];
const lookup = new Map(keys.map((name, index) => [name, index]));
const paletteColors = palettes.map((palette) =>
  keys.map((role) => {
    const base = new THREE.Color(palette[role]);
    const shadow = new THREE.Color(0x744b67);
    return [
      base,
      base.clone().multiplyScalar(0.86).lerp(shadow, 0.07),
      base.clone().multiplyScalar(0.69).lerp(shadow, 0.1),
    ];
  }),
);

/** Author the silhouette and the painted shadow shapes into one draw per articulated part. */
class PaintBatch {
  constructor(readonly low: boolean) {}
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly keyAndShade: number[] = [];
  private readonly edge = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private geometry?: THREE.BufferGeometry;

  triangle(a: Point, b: Point, c: Point, paint: Paint, flat = false) {
    this.edge.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    this.normal
      .set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
      .cross(this.edge)
      .negate()
      .normalize();
    const facing = -0.42 * this.normal.x + 0.68 * this.normal.y + 0.57 * this.normal.z;
    const shade = flat || facing > 0.24 ? 0 : facing > -0.34 ? 1 : 2;
    const key = lookup.get(paint)!;
    const tint = paletteColors[0][key][shade];
    this.positions.push(...a, ...b, ...c);
    this.keyAndShade.push(key * 3 + shade);
    for (let i = 0; i < 3; i++) this.colors.push(tint.r, tint.g, tint.b);
  }

  surface(rings: Ring[], count: number, paint: Paint, phase = 0) {
    if (this.low) count = Math.max(6, Math.round(count * 0.75));
    const section = ([y, width, depth, x = 0, z = 0]: Ring, i: number): Point => {
      const angle = ((i + phase) * Math.PI * 2) / count;
      return [x + Math.sin(angle) * width, y, z + Math.cos(angle) * depth];
    };
    for (let r = 0; r < rings.length; r++) {
      const current = rings[r];
      for (let i = 0; i < count; i++) {
        const a = section(current, i),
          b = section(current, i + 1);
        if (r === 0) this.triangle([current[3] ?? 0, current[0], current[4] ?? 0], b, a, paint);
        if (r === rings.length - 1) this.triangle([current[3] ?? 0, current[0], current[4] ?? 0], a, b, paint);
        else {
          const c = section(rings[r + 1], i + 1),
            d = section(rings[r + 1], i);
          this.triangle(a, b, d, paint);
          this.triangle(b, c, d, paint);
        }
      }
    }
  }

  limb(from: Point, to: Point, base: number, end: number, paint: Paint) {
    const start = new THREE.Vector3(...from),
      finish = new THREE.Vector3(...to);
    const direction = finish.clone().sub(start).normalize();
    const right = direction
      .clone()
      .cross(new THREE.Vector3(0, 0, 1))
      .normalize();
    const front = direction.clone().cross(right);
    const sides = this.low ? 5 : 6;
    function vertex(origin: THREE.Vector3, i: number, size: number): Point {
      const angle = (i * Math.PI * 2) / sides;
      return origin
        .clone()
        .addScaledVector(right, size * Math.cos(angle))
        .addScaledVector(front, size * Math.sin(angle))
        .toArray();
    }
    for (let i = 0; i < sides; i++) {
      const a = vertex(start, i, base),
        b = vertex(start, i + 1, base);
      const c = vertex(finish, i + 1, end),
        d = vertex(finish, i, end);
      this.triangle(a, b, d, paint);
      this.triangle(b, c, d, paint);
      this.triangle(from, b, a, paint);
      this.triangle(to, d, c, paint);
    }
  }

  // A faceted lock of hair or a leaf, with a raised central ridge.
  blade(root: Point, mid: Point, tip: Point, halfWidth: number, front: number, paint: Paint, shadow: Paint) {
    const x = tip[0] - root[0],
      y = tip[1] - root[1],
      length = Math.hypot(x, y) || 1;
    const dx = (-y / length) * halfWidth,
      dy = (x / length) * halfWidth;
    const l: Point = [mid[0] - dx, mid[1] - dy, mid[2]];
    const r: Point = [mid[0] + dx, mid[1] + dy, mid[2]];
    const ridge: Point = [mid[0], mid[1], mid[2] + front];
    this.triangle(root, l, ridge, shadow, true);
    this.triangle(l, tip, ridge, shadow, true);
    this.triangle(root, ridge, r, paint, true);
    this.triangle(ridge, tip, r, paint, true);
  }

  mount(parent: THREE.Object3D, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    this.geometry = geometry;
    this.positions.length = 0;
    this.colors.length = 0;
    parent.add(new THREE.Mesh(geometry, material));
  }

  recolor(index: number) {
    const attr = this.geometry!.getAttribute("color");
    const palette = paletteColors[index];
    this.keyAndShade.forEach((value, face) => {
      const color = palette[Math.floor(value / 3)][value % 3];
      for (let j = 0; j < 3; j++) attr.setXYZ(face * 3 + j, color.r, color.g, color.b);
    });
    attr.needsUpdate = true;
  }
}

function at(parent: THREE.Group, name: string, x = 0, y = 0, z = 0) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

// The face is a shallow, six-plane mask. Paint follows the same cheek planes at each vertex.
const cheek = (x: number) => 0.179 - Math.abs(x) * 0.18;
type Stroke = (path: THREE.Shape) => void;
function paintFace(batch: PaintBatch, draw: Stroke, role: Paint, side = 1, lift = 0.004) {
  const path = new THREE.Shape();
  draw(path);
  const geometry = new THREE.ShapeGeometry(path, batch.low ? 3 : 4);
  const vertices = geometry.getAttribute("position");
  const idx = geometry.index!;
  const point = (i: number): Point => {
    const x = side * vertices.getX(i),
      y = vertices.getY(i);
    return [x, y, cheek(x) + lift];
  };
  for (let i = 0; i < idx.count; i += 3)
    batch.triangle(point(idx.getX(i)), point(idx.getX(i + 1)), point(idx.getX(i + 2)), role, true);
  geometry.dispose();
}

function iris(
  batch: PaintBatch,
  x: number,
  y: number,
  width: number,
  height: number,
  side: number,
  color: Paint,
  lift: number,
) {
  paintFace(batch, (p) => p.absellipse(x, y, width, height, 0, Math.PI * 2, false, 0), color, side, lift);
}

function expression(batch: PaintBatch, expression: "open" | "blink" | "smile") {
  for (const side of [-1, 1]) {
    paintFace(
      batch,
      (p) => {
        p.moveTo(0.041, 0.252);
        p.quadraticCurveTo(0.103, 0.282, 0.169, 0.252);
        p.quadraticCurveTo(0.115, 0.27, 0.047, 0.241);
        p.closePath();
      },
      "hairShade",
      side,
      0.008,
    );
    iris(batch, 0.155, 0.123, 0.035, 0.011, side, "blush", 0.009);
    if (expression === "open") {
      // Angled outer canthus, warm iris with an amber lower crescent and a single large catchlight.
      paintFace(
        batch,
        (p) => {
          p.moveTo(0.035, 0.193);
          p.quadraticCurveTo(0.091, 0.259, 0.165, 0.217);
          p.lineTo(0.186, 0.223);
          p.lineTo(0.165, 0.199);
          p.quadraticCurveTo(0.163, 0.137, 0.104, 0.136);
          p.quadraticCurveTo(0.056, 0.133, 0.035, 0.181);
          p.closePath();
        },
        "lashes",
        side,
        0.012,
      );
      paintFace(
        batch,
        (p) => {
          p.moveTo(0.044, 0.187);
          p.quadraticCurveTo(0.098, 0.232, 0.157, 0.205);
          p.quadraticCurveTo(0.157, 0.15, 0.108, 0.146);
          p.quadraticCurveTo(0.068, 0.139, 0.044, 0.179);
          p.closePath();
        },
        "white",
        side,
        0.014,
      );
      iris(batch, 0.103, 0.183, 0.035, 0.037, side, "iris", 0.016);
      iris(batch, 0.104, 0.19, 0.018, 0.026, side, "lashes", 0.018);
      iris(batch, 0.093, 0.201, 0.012, 0.011, side, "glint", 0.021);
      iris(batch, 0.116, 0.163, 0.008, 0.004, side, "tip", 0.021);
    } else {
      paintFace(
        batch,
        (p) => {
          const middle = expression === "smile" ? 0.224 : 0.173;
          p.moveTo(0.039, 0.177);
          p.quadraticCurveTo(0.095, middle, 0.159, 0.183);
          p.lineTo(0.176, 0.197);
          p.lineTo(0.157, 0.195);
          p.quadraticCurveTo(0.094, middle + 0.017, 0.039, 0.182);
          p.closePath();
        },
        "lashes",
        side,
        0.013,
      );
    }
  }
  paintFace(
    batch,
    (p) => {
      p.moveTo(-0.035, 0.092);
      if (expression === "smile") {
        p.quadraticCurveTo(0, 0.076, 0.038, 0.093);
        p.quadraticCurveTo(0.009, 0.031, -0.035, 0.092);
      } else {
        p.quadraticCurveTo(0.004, 0.074, 0.032, 0.095);
        p.quadraticCurveTo(0.005, 0.086, -0.035, 0.097);
      }
      p.closePath();
    },
    "mouth",
    1,
    0.009,
  );
}

export type PotionCustomerPose = { customer: number; time: number; motion: boolean; arrival: number; serve: number };
export function createPotionCustomer(low: boolean) {
  const group = new THREE.Group();
  group.name = "potion-customer";
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const parts: PaintBatch[] = [];
  function part(parent: THREE.Group, draw: (batch: PaintBatch) => void) {
    const b = new PaintBatch(low);
    draw(b);
    b.mount(parent, material);
    parts.push(b);
  }
  const body = at(group, "customer-body");
  const head = at(body, "customer-head", 0, 1.26);
  const headwear = [0, 1, 2].map((i) => at(head, "customer-headwear-" + i));
  const faces = (["open", "blink", "smile"] as const).map((mood) => {
    const face = at(head, "customer-face-" + mood);
    part(face, (b) => expression(b, mood));
    return face;
  });
  const arms = [-1, 1].map((side) => {
    const arm = at(body, side === 1 ? "customer-receiving-arm" : "customer-rest-arm", side * 0.215, 1.17);
    const elbow = at(arm, "customer-elbow", side * 0.027, -0.205, 0.006);
    part(arm, (b) => {
      b.surface(
        [
          [-0.225, 0.072, 0.073, side * 0.025, 0.005],
          [-0.17, 0.079, 0.083, side * 0.028],
          [-0.08, 0.079, 0.083],
          [0.025, 0.064, 0.07],
        ],
        7,
        "cloth",
      );
      b.surface(
        [
          [-0.224, 0.073, 0.073, side * 0.025, 0.006],
          [-0.186, 0.079, 0.078, side * 0.028, 0.005],
        ],
        7,
        "hem",
      );
    });
    part(elbow, (b) => {
      b.limb([0, 0.005, 0], [side * 0.018, -0.188, 0.008], 0.053, 0.037, "skin");
      b.surface(
        [
          [-0.193, 0.043, 0.039, side * 0.018, 0.008],
          [-0.154, 0.042, 0.04, side * 0.017, 0.008],
        ],
        7,
        "stripe",
      );
      b.surface(
        [
          [-0.255, 0.025, 0.025, side * 0.024, 0.019],
          [-0.228, 0.045, 0.033, side * 0.025, 0.017],
          [-0.183, 0.042, 0.033, side * 0.017, 0.009],
        ],
        7,
        "skin",
      );
      b.limb([-side * 0.023, -0.198, 0.018], [-side * 0.048, -0.229, 0.034], 0.018, 0.011, "skin");
    });
    return { shoulder: arm, elbow, palm: at(elbow, "customer-palm", side * 0.023, -0.224, 0.028) };
  });
  part(body, (b) => {
    for (const side of [-1, 1]) {
      const hip = side * 0.104;
      const x = hip + (side < 0 ? -0.028 : 0.004);
      b.surface(
        [
          [0.1, 0.044, 0.056, x],
          [0.27, 0.055, 0.067, x],
          [0.41, 0.067, 0.078, (x + hip) / 2],
          [0.65, 0.084, 0.087, hip],
        ],
        8,
        "skin",
      );
      b.surface(
        [
          [0.098, 0.05, 0.063, x],
          [0.275, 0.061, 0.074, x],
          [0.34, 0.07, 0.081, x + (hip - x) * 0.25],
        ],
        8,
        "linen",
      );
      b.surface(
        [
          [0.3, 0.067, 0.079, x + (hip - x) * 0.1],
          [0.323, 0.071, 0.083, x + (hip - x) * 0.2],
          [0.34, 0.073, 0.085, x + (hip - x) * 0.25],
        ],
        8,
        "hem",
      );
      b.surface(
        [
          [0.009, 0.078, 0.115, x, 0.037],
          [0.025, 0.081, 0.117, x, 0.04],
          [0.057, 0.079, 0.112, x, 0.035],
        ],
        8,
        "sole",
      );
      b.surface(
        [
          [0.047, 0.081, 0.115, x, 0.037],
          [0.083, 0.077, 0.101, x, 0.029],
          [0.119, 0.057, 0.072, x],
          [0.158, 0.053, 0.062, x],
        ],
        8,
        "boots",
      );
      b.surface(
        [
          [0.106, 0.059, 0.073, x],
          [0.14, 0.056, 0.068, x],
        ],
        8,
        "stripe",
      );
      b.triangle([x - 0.039, 0.083, 0.101], [x + 0.04, 0.083, 0.101], [x - 0.033, 0.113, 0.069], "linen", true);
      b.triangle([x + 0.04, 0.083, 0.101], [x + 0.035, 0.115, 0.069], [x - 0.033, 0.113, 0.069], "linen", true);
      b.limb([x - 0.032, 0.093, 0.104], [x + 0.03, 0.099, 0.097], 0.006, 0.006, "boots");
    }
    b.surface(
      [
        [0.55, 0.214, 0.154],
        [0.57, 0.225, 0.161],
        [0.78, 0.156, 0.137],
        [0.84, 0.153, 0.13],
      ],
      10,
      "dark",
    );
    b.surface(
      [
        [0.595, 0.196, 0.158, -0.001, 0.004],
        [0.619, 0.205, 0.158],
        [0.842, 0.154, 0.135],
        [0.87, 0.15, 0.13],
      ],
      10,
      "hem",
    );
    b.surface(
      [
        [0.8, 0.151, 0.14],
        [0.85, 0.168, 0.148],
        [1.02, 0.167, 0.136],
        [1.16, 0.212, 0.135],
        [1.202, 0.155, 0.1],
        [1.22, 0.084, 0.073],
      ],
      10,
      "cloth",
    );
    b.surface(
      [
        [1.17, 0.066, 0.069],
        [1.29, 0.071, 0.075],
      ],
      9,
      "skin",
    );
    b.surface(
      [
        [1.155, 0.108, 0.105],
        [1.209, 0.116, 0.104],
        [1.24, 0.086, 0.082],
      ],
      9,
      "linen",
    );
    b.surface(
      [
        [0.823, 0.165, 0.144],
        [0.853, 0.169, 0.149],
      ],
      10,
      "boots",
    );
    // Follow the curve of the chest so the courier strap reads as a continuous ribbon.
    const strap: Point[] = [
      [-0.162, 1.177, 0.111],
      [-0.111, 1.113, 0.144],
      [-0.039, 1.039, 0.153],
      [0.025, 0.975, 0.153],
      [0.098, 0.91, 0.141],
      [0.161, 0.854, 0.104],
    ];
    for (let i = 1; i < strap.length; i++) {
      const [x, y, z] = strap[i - 1],
        [nx, ny, nz] = strap[i];
      b.triangle([x - 0.013, y - 0.012, z], [x + 0.013, y + 0.012, z], [nx - 0.013, ny - 0.012, nz], "stripe", true);
      b.triangle([x + 0.013, y + 0.012, z], [nx + 0.013, ny + 0.012, nz], [nx - 0.013, ny - 0.012, nz], "stripe", true);
    }
    // Three front planes stand clear of the flared skirt from belt to hem.
    const left: Point = [-0.102, 0.84, 0.138],
      center: Point = [0, 0.84, 0.166],
      right: Point = [0.102, 0.84, 0.138];
    const hemLeft: Point = [-0.146, 0.612, 0.137],
      hemFold: Point = [0.04, 0.595, 0.18],
      hemRight: Point = [0.132, 0.641, 0.144];
    b.triangle(left, center, hemLeft, "linen", true);
    b.triangle(center, hemFold, hemLeft, "linen", true);
    b.triangle(center, right, hemFold, "linen", true);
    b.triangle(right, hemRight, hemFold, "tip", true);
    b.triangle(hemFold, hemRight, [0.091, 0.596, 0.155], "stripe", true);
    b.triangle([-0.066, 0.794, 0.167], [0.005, 0.794, 0.177], [-0.062, 0.733, 0.171], "hem", true);
    b.triangle([0.005, 0.794, 0.177], [-0.016, 0.719, 0.175], [-0.062, 0.733, 0.171], "hem", true);
    b.blade([-0.005, 1.17, 0.143], [-0.08, 1.147, 0.151], [-0.142, 1.097, 0.128], 0.039, 0.012, "linen", "tip");
    b.blade([0.001, 1.17, 0.143], [0.05, 1.141, 0.15], [0.092, 1.101, 0.145], 0.028, 0.009, "linen", "tip");
    b.surface(
      [
        [0.747, 0.032, 0.027, 0.17, 0.089],
        [0.766, 0.046, 0.04, 0.17, 0.093],
        [0.812, 0.045, 0.039, 0.17, 0.09],
        [0.832, 0.023, 0.023, 0.17, 0.092],
        [0.855, 0.019, 0.021, 0.17, 0.092],
      ],
      8,
      "leaf",
    );
    b.surface(
      [
        [0.85, 0.023, 0.024, 0.17, 0.092],
        [0.873, 0.021, 0.022, 0.17, 0.092],
      ],
      8,
      "metal",
    );
  });
  part(head, (b) => {
    const rings: [number, number, number][] = [
      [0.009, 0.042, 0.094],
      [0.044, 0.121, 0.141],
      [0.108, 0.186, 0.163],
      [0.19, 0.221, 0.179],
      [0.272, 0.228, 0.182],
      [0.35, 0.206, 0.159],
      [0.411, 0.102, 0.077],
    ];
    // Custom chin and cheek planes leave a convex, legible canvas for the inked features.
    const cross = (y: number, w: number, d: number): Point[] => [
      [0, y, d],
      [w * 0.78, y, d - w * 0.14],
      [w, y, d * 0.46],
      [w * 0.99, y, -d * 0.47],
      [w * 0.54, y, -d * 0.96],
      [-w * 0.54, y, -d * 0.96],
      [-w * 0.99, y, -d * 0.47],
      [-w, y, d * 0.46],
      [-w * 0.78, y, d - w * 0.14],
    ];
    for (let i = 0; i < rings.length - 1; i++) {
      const row = cross(...rings[i]),
        next = cross(...rings[i + 1]);
      for (let j = 0; j < row.length; j++) {
        const k = (j + 1) % row.length;
        b.triangle(row[j], row[k], next[j], "skin");
        b.triangle(row[k], next[k], next[j], "skin");
      }
    }
    b.triangle([-0.019, 0.14, 0.177], [0.002, 0.164, 0.181], [0.012, 0.128, 0.198], "skin", true);
    b.triangle([-0.019, 0.14, 0.177], [0.012, 0.128, 0.198], [0.018, 0.128, 0.18], "warmSkin", true);
    for (const side of [-1, 1]) {
      b.blade(
        [side * 0.185, 0.201, 0.006],
        [side * 0.254, 0.198, -0.004],
        [side * 0.325, 0.265, -0.035],
        0.047,
        0.044,
        "skin",
        "warmSkin",
      );
      b.blade(
        [side * 0.214, 0.182, 0.047],
        [side * 0.253, 0.2, 0.03],
        [side * 0.293, 0.237, -0.004],
        0.018,
        0.005,
        "blush",
        "warmSkin",
      );
    }
    // Angular back mass, with its longest contour below the jaw on the far side.
    b.surface(
      [
        [-0.048, 0.16, 0.124, 0.019, -0.091],
        [0.013, 0.235, 0.16, 0.012, -0.088],
        [0.16, 0.253, 0.207, 0, -0.068],
        [0.32, 0.25, 0.21, 0, -0.031],
        [0.422, 0.182, 0.15, -0.014, -0.018],
        [0.461, 0.072, 0.082, -0.033, -0.018],
      ],
      12,
      "hairShade",
    );
    // A separate crown allows the fringe to come forward while leaving the face unobstructed.
    b.surface(
      [
        [0.291, 0.244, 0.187, 0, 0.003],
        [0.348, 0.236, 0.205, -0.001, 0.005],
        [0.424, 0.17, 0.16, -0.014],
        [0.463, 0.066, 0.068, -0.035],
      ],
      12,
      "hair",
    );
    b.blade([-0.097, 0.435, 0.102], [-0.024, 0.36, 0.205], [0.06, 0.251, 0.196], 0.105, 0.021, "hair", "hairShade");
    b.blade([-0.138, 0.417, 0.091], [-0.148, 0.33, 0.17], [-0.178, 0.227, 0.159], 0.067, 0.032, "hair", "hairShade");
    b.blade([0.015, 0.421, 0.142], [0.109, 0.347, 0.197], [0.163, 0.235, 0.161], 0.079, 0.019, "hairLight", "hair");
    b.blade([0.081, 0.401, 0.13], [0.176, 0.31, 0.152], [0.232, 0.22, 0.107], 0.062, 0.023, "hair", "hairShade");
    b.blade([-0.168, 0.37, 0.102], [-0.219, 0.207, 0.115], [-0.18, -0.073, 0.108], 0.061, 0.034, "hair", "hairShade");
    b.blade([0.186, 0.348, 0.087], [0.222, 0.159, 0.097], [0.253, 0.027, 0.068], 0.05, 0.031, "hair", "hairShade");
    b.blade([0.15, 0.37, -0.065], [0.232, 0.16, -0.051], [0.327, 0.062, -0.045], 0.052, 0.028, "hair", "hairShade");
    b.blade(
      [-0.163, 0.34, -0.112],
      [-0.205, 0.132, -0.083],
      [-0.285, 0.047, -0.102],
      0.057,
      0.022,
      "hair",
      "hairShade",
    );
    b.blade([-0.03, 0.435, 0.128], [-0.092, 0.446, 0.038], [-0.157, 0.498, 0.035], 0.019, 0.011, "hairLight", "hair");
    // Hair slide shaped like a seed with two cream stitches.
    b.limb([0.142, 0.302, 0.185], [0.198, 0.336, 0.151], 0.009, 0.009, "metal");
    b.limb([0.156, 0.283, 0.173], [0.205, 0.311, 0.149], 0.006, 0.006, "metal");
  });

  // Three silhouettes share the articulated body: forked twig crown, folded cap, leafy ear ribbon.
  part(headwear[0], (b) => {
    for (const side of [-1, 1]) {
      const a: Point = [side * 0.145, 0.395, -0.038],
        fork: Point = [side * 0.189, 0.548, -0.065],
        tip: Point = [side * 0.278, 0.683, -0.056];
      b.limb(a, fork, 0.033, 0.024, "horn");
      b.limb(fork, tip, 0.025, 0.011, "horn");
      b.limb([side * 0.247, 0.63, -0.06], tip, 0.015, 0.008, "tip");
      b.limb([side * 0.197, 0.568, -0.064], [side * 0.159, 0.643, -0.043], 0.018, 0.008, "horn");
      b.blade(
        [side * 0.205, 0.573, -0.059],
        [side * 0.256, 0.579, -0.04],
        [side * 0.29, 0.607, -0.033],
        0.018,
        0.005,
        "leaf",
        "leafDark",
      );
    }
  });
  part(headwear[1], (b) => {
    b.surface(
      [
        [0.363, 0.235, 0.184, -0.012, -0.021],
        [0.402, 0.26, 0.222, -0.014, -0.02],
        [0.474, 0.194, 0.17, -0.076, -0.025],
        [0.503, 0.099, 0.082, -0.1, -0.03],
      ],
      9,
      "cloth",
    );
    b.surface(
      [
        [0.359, 0.237, 0.184, -0.014, -0.02],
        [0.386, 0.244, 0.197, -0.014, -0.02],
      ],
      9,
      "hem",
    );
    b.blade([0.12, 0.393, 0.123], [0.161, 0.444, 0.116], [0.173, 0.504, 0.077], 0.02, 0.008, "tip", "stripe");
  });
  part(headwear[2], (b) => {
    b.blade([-0.172, 0.323, 0.112], [-0.222, 0.438, 0.097], [-0.26, 0.541, 0.047], 0.044, 0.012, "leaf", "leafDark");
    b.blade([-0.169, 0.322, 0.111], [-0.232, 0.355, 0.09], [-0.302, 0.403, 0.061], 0.042, 0.012, "tip", "stripe");
    b.blade(
      [-0.183, 0.284, -0.041],
      [-0.301, 0.203, -0.094],
      [-0.365, 0.095, -0.102],
      0.078,
      0.044,
      "hair",
      "hairShade",
    );
    b.blade([0.184, 0.287, -0.061], [0.297, 0.248, -0.105], [0.346, 0.139, -0.12], 0.066, 0.04, "hair", "hairShade");
  });
  const handoff = arms[1].palm;
  let palette = -1;
  function pose(frame: PotionCustomerPose) {
    const index = Math.abs(frame.customer) % headwear.length;
    if (palette !== index) {
      palette = index;
      for (const batch of parts) batch.recolor(index);
      headwear.forEach((node, i) => {
        node.visible = i === index;
      });
    }
    const serve = THREE.MathUtils.clamp(frame.serve, 0, 1);
    const walk = frame.motion ? Math.sin(Math.PI * frame.arrival * 3) * (1 - frame.arrival) : 0;
    const idle = frame.motion ? Math.sin(frame.time * 2.4 + index) : 0;
    body.position.y = walk * 0.021 + idle * 0.005;
    body.rotation.z = walk * 0.038 + idle * 0.008;
    head.rotation.set(-0.018 + 0.085 * serve, 0.065 + 0.17 * (1 - serve) + idle * 0.014, -0.048 + 0.13 * serve);
    arms[0].shoulder.rotation.set(-0.12 + idle * 0.026 - serve * 0.28, 0, -0.49 + 0.15 * serve);
    arms[0].elbow.rotation.set(-0.54 - serve * 0.25, -0.12, 0.96 - 0.28 * serve);
    arms[1].shoulder.rotation.set(-0.15 - serve * 0.72, serve * 0.16, 0.13 + serve * 0.2);
    arms[1].elbow.rotation.set(-0.58 - serve * 0.28, 0, -0.18);
    const blinkAt = (frame.time + index * 1.7) % 4.3;
    const mood = serve > 0.48 ? 2 : frame.motion && blinkAt > 4.15 ? 1 : 0;
    faces.forEach((face, i) => {
      face.visible = i === mood;
    });
  }
  pose({ customer: 0, time: 0, motion: !low, arrival: 1, serve: 0 });
  return { group, handoff, pose };
}
