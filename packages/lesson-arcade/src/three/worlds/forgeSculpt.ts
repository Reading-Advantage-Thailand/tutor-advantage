import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Vec3 = readonly [number, number, number];

export type SculptMaterialKind = "smooth" | "metal" | "crystal" | "unlit";

export interface SculptMaterialOptions {
  roughness?: number;
  metalness?: number;
  flatShading?: boolean;
  emissive?: number;
  emissiveIntensity?: number;
  side?: THREE.Side;
}

/**
 * Smooth-shaded vertex-colored geometry batcher for Rune Forge Chamber.
 * Preserves per-vertex smooth normals across merges so organic forms, hair,
 * clothes, wood, and curved stonework never look flat-faceted or blocky.
 */
export class SculptBatch {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly ink = new THREE.Color();
  private readonly tintBottom = new THREE.Color();
  private readonly tintTop = new THREE.Color();
  private readonly tmp = new THREE.Color();

  /** Add any BufferGeometry with solid vertex color, preserving smooth normals. */
  piece(source: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const geo = this.prepare(source, x, y, z);
    const count = geo.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    this.ink.setHex(color);
    for (let i = 0; i < count; i++) {
      this.ink.toArray(colors, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(geo);
    return this;
  }

  /**
   * Add geometry with a smooth vertical Y color gradient (in local pre-translated space).
   * Gives painted storybook warmth & ambient occlusion without extra textures.
   */
  gradient(
    source: THREE.BufferGeometry,
    bottomColor: number,
    topColor: number,
    yMin: number,
    yMax: number,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const geo = this.prepare(source, x, y, z);
    const pos = geo.getAttribute("position");
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    this.tintBottom.setHex(bottomColor);
    this.tintTop.setHex(topColor);
    const span = Math.max(0.0001, yMax - yMin);
    for (let i = 0; i < count; i++) {
      const ly = pos.getY(i) - y;
      const t = THREE.MathUtils.clamp((ly - yMin) / span, 0, 1);
      this.tmp.copy(this.tintBottom).lerp(this.tintTop, t);
      this.tmp.toArray(colors, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(geo);
    return this;
  }

  private prepare(source: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
    // Compute smooth vertex normals while still indexed, before toNonIndexed()
    if (!source.getAttribute("normal")) {
      source.computeVertexNormals();
    }
    const geo = source.index ? source.toNonIndexed() : source;
    if (geo !== source) source.dispose();
    if (geo.getAttribute("uv")) geo.deleteAttribute("uv");
    if (x !== 0 || y !== 0 || z !== 0) {
      geo.translate(x, y, z);
    }
    return geo;
  }

  /** Smooth ellipsoid (no hard corners). */
  ellipsoid(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    color: number,
    seg = 16,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
  ) {
    const geo = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.75)));
    geo.scale(rx, ry, rz);
    if (rotX) geo.rotateX(rotX);
    if (rotY) geo.rotateY(rotY);
    if (rotZ) geo.rotateZ(rotZ);
    return this.piece(geo, color, x, y, z);
  }

  /** Smooth rounded capsule between two 3D points (organic arms, legs, handles). */
  capsuleBetween(from: Vec3, to: Vec3, radius: number, color: number, radialSeg = 10, capSeg = 5) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const len = dir.length();
    const cylLen = Math.max(0.001, len - radius * 2);
    const geo = new THREE.CapsuleGeometry(radius, cylLen, capSeg, radialSeg);
    if (len > 0.0001) {
      geo.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
      );
    }
    const mid = a.add(b).multiplyScalar(0.5);
    return this.piece(geo, color, mid.x, mid.y, mid.z);
  }

  /** Smooth tapered cylinder limb between two points with optional rounded end caps. */
  taperedLimb(
    from: Vec3,
    to: Vec3,
    rFrom: number,
    rTo: number,
    color: number,
    radialSeg = 10,
    caps = true,
  ) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const len = Math.max(0.001, dir.length());
    const geo = new THREE.CylinderGeometry(rTo, rFrom, len, radialSeg);
    geo.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
    );
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.piece(geo, color, mid.x, mid.y, mid.z);
    if (caps) {
      const capSeg = Math.max(6, Math.round(radialSeg * 0.8));
      this.piece(new THREE.SphereGeometry(rFrom * 0.98, capSeg, Math.max(5, capSeg - 2)), color, from[0], from[1], from[2]);
      this.piece(new THREE.SphereGeometry(rTo * 0.98, capSeg, Math.max(5, capSeg - 2)), color, to[0], to[1], to[2]);
    }
    return this;
  }

  /** Smooth beveled rounded box (for stonework, timbers, anvil details — never raw sharp blocks). */
  roundedSlab(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bevel: number,
    color: number,
    rotZ = 0,
    bevelSeg = 2,
  ) {
    const b = Math.min(bevel, w * 0.28, h * 0.28, d * 0.28);
    const iw = Math.max(0.002, w - b * 2);
    const ih = Math.max(0.002, h - b * 2);
    const id = Math.max(0.002, d - b * 2);
    const s = roundedRectShape(iw, ih, Math.min(b * 0.85, iw * 0.4, ih * 0.4));
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: id,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: bevelSeg,
      curveSegments: 6,
    });
    geo.translate(0, 0, -id / 2);
    if (rotZ) geo.rotateZ(rotZ);
    return this.piece(geo, color, x, y, z);
  }

  /** Smooth curved tapered organic lock/strand along a 3D spline (anime hair locks, flame curls, wing spars). */
  taperedCurve(
    points: readonly Vec3[],
    radii: readonly number[],
    color: number,
    tubularSeg = 10,
    radialSeg = 7,
    scaleZ = 1,
    tipColor?: number,
  ) {
    const curve = new THREE.CatmullRomCurve3(points.map(([px, py, pz]) => new THREE.Vector3(px, py, pz)));
    const frames = curve.computeFrenetFrames(tubularSeg, false);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const cRoot = new THREE.Color(color);
    const cTip = new THREE.Color(tipColor ?? color);
    const cCur = new THREE.Color();
    const pt = new THREE.Vector3();
    const nVec = new THREE.Vector3();

    const sampleRadius = (u: number) => {
      const scaled = u * (radii.length - 1);
      const i0 = Math.floor(scaled);
      const i1 = Math.min(radii.length - 1, i0 + 1);
      return THREE.MathUtils.lerp(radii[i0], radii[i1], scaled - i0);
    };

    for (let i = 0; i <= tubularSeg; i++) {
      const u = i / tubularSeg;
      curve.getPointAt(u, pt);
      const r = sampleRadius(u);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      cCur.copy(cRoot).lerp(cTip, u);

      for (let j = 0; j <= radialSeg; j++) {
        const theta = (j / radialSeg) * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta) * scaleZ;
        nVec.set(
          cos * N.x + sin * B.x,
          cos * N.y + sin * B.y,
          cos * N.z + sin * B.z,
        );
        positions.push(pt.x + r * nVec.x, pt.y + r * nVec.y, pt.z + r * nVec.z);
        nVec.normalize();
        normals.push(nVec.x, nVec.y, nVec.z);
        colors.push(cCur.r, cCur.g, cCur.b);
      }
    }

    const stride = radialSeg + 1;
    for (let i = 0; i < tubularSeg; i++) {
      for (let j = 0; j < radialSeg; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    indexed.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    indexed.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    indexed.setIndex(indices);
    const geo = indexed.toNonIndexed();
    indexed.dispose();
    this.parts.push(geo);
    return this;
  }

  /** Smooth lofted elliptical rings (for sculpted tunics, aprons, boots, chubby limbs). */
  loft(
    rings: readonly (readonly [y: number, rx: number, rz: number, cx?: number, cz?: number])[],
    radialSeg: number,
    color: number,
    bottomColor?: number,
    capBottom = true,
    capTop = true,
  ) {
    const positions: number[] = [];
    const indices: number[] = [];
    const colors: number[] = [];
    const cTop = new THREE.Color(color);
    const cBot = new THREE.Color(bottomColor ?? color);
    const cCur = new THREE.Color();

    const stride = radialSeg + 1;
    for (let r = 0; r < rings.length; r++) {
      const [y, rx, rz, cx = 0, cz = 0] = rings[r];
      const u = rings.length > 1 ? r / (rings.length - 1) : 1;
      cCur.copy(cBot).lerp(cTop, u);
      for (let j = 0; j <= radialSeg; j++) {
        const a = (j / radialSeg) * Math.PI * 2;
        positions.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz);
        colors.push(cCur.r, cCur.g, cCur.b);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < radialSeg; j++) {
        const a = r * stride + j;
        const b = r * stride + j + 1;
        const c = (r + 1) * stride + j + 1;
        const d = (r + 1) * stride + j;
        indices.push(a, b, d, b, c, d);
      }
    }
    if (capBottom && rings.length > 0) {
      const [y, , , cx = 0, cz = 0] = rings[0];
      const centerIdx = positions.length / 3;
      positions.push(cx, y, cz);
      colors.push(cBot.r, cBot.g, cBot.b);
      for (let j = 0; j < radialSeg; j++) {
        indices.push(centerIdx, j + 1, j);
      }
    }
    if (capTop && rings.length > 0) {
      const [y, , , cx = 0, cz = 0] = rings[rings.length - 1];
      const topStart = (rings.length - 1) * stride;
      const centerIdx = positions.length / 3;
      positions.push(cx, y, cz);
      colors.push(cTop.r, cTop.g, cTop.b);
      for (let j = 0; j < radialSeg; j++) {
        indices.push(centerIdx, topStart + j, topStart + j + 1);
      }
    }

    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    indexed.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    indexed.setIndex(indices);
    indexed.computeVertexNormals();
    const geo = indexed.toNonIndexed();
    indexed.dispose();
    this.parts.push(geo);
    return this;
  }

  finish(kind: SculptMaterialKind = "smooth", overrides: SculptMaterialOptions = {}): THREE.Mesh {
    const geometry = mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;

    let material: THREE.Material;
    if (kind === "unlit") {
      material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: overrides.side ?? THREE.FrontSide,
      });
    } else if (kind === "metal") {
      material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: overrides.flatShading ?? false,
        roughness: overrides.roughness ?? 0.34,
        metalness: overrides.metalness ?? 0.56,
        emissive: overrides.emissive ?? 0x000000,
        emissiveIntensity: overrides.emissiveIntensity ?? 0,
        side: overrides.side ?? THREE.FrontSide,
      });
    } else if (kind === "crystal") {
      material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: overrides.flatShading ?? true,
        roughness: overrides.roughness ?? 0.16,
        metalness: overrides.metalness ?? 0.18,
        emissive: overrides.emissive ?? 0x2fd6a8,
        emissiveIntensity: overrides.emissiveIntensity ?? 0.42,
        side: overrides.side ?? THREE.FrontSide,
      });
    } else {
      material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: overrides.flatShading ?? false,
        roughness: overrides.roughness ?? 0.68,
        metalness: overrides.metalness ?? 0.04,
        emissive: overrides.emissive ?? 0x000000,
        emissiveIntensity: overrides.emissiveIntensity ?? 0,
        side: overrides.side ?? THREE.FrontSide,
      });
    }
    return new THREE.Mesh(geometry, material);
  }
}

export function sculptBatch() {
  return new SculptBatch();
}

export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/** Smooth LatheGeometry from [radius, y] profile, with optional gentle organic sway bend. */
export function organicLathe(
  points: readonly (readonly [number, number])[],
  segments: number,
  bendX = 0,
  bendZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)),
    segments,
  );
  if (bendX !== 0 || bendZ !== 0) {
    const pos = geo.getAttribute("position");
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const span = Math.max(0.001, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - minY) / span;
      const sway = t * t * Math.sin(t * Math.PI * 0.92);
      pos.setX(i, pos.getX(i) + bendX * sway);
      pos.setZ(i, pos.getZ(i) + bendZ * sway);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Project a 2D Shape smoothly onto an ellipsoidal face surface so eyes, brows,
 * rosy cheeks, and smiles hug curved cheeks cleanly with zero z-fighting.
 */
export function paintEllipsoidFeature(
  batch: SculptBatch,
  draw: (shape: THREE.Shape) => void,
  color: number,
  center: Vec3,
  radii: Vec3,
  lift = 0.004,
  side: 1 | -1 = 1,
  curveSegments = 8,
) {
  const shape = new THREE.Shape();
  draw(shape);
  const geo = new THREE.ShapeGeometry(shape, curveSegments);
  const pos = geo.getAttribute("position");
  const [cx, cy, cz] = center;
  const [rx, ry, rz] = radii;
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i) * side;
    const sy = pos.getY(i);
    const nx = sx / rx;
    const ny = sy / ry;
    const nz2 = Math.max(0.04, 1 - nx * nx - ny * ny);
    const nz = Math.sqrt(nz2);
    pos.setXYZ(i, cx + sx, cy + sy, cz + nz * rz + lift);
  }
  // Flip triangle winding when mirrored onto left side
  if (side < 0 && geo.index) {
    const arr = geo.index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
  }
  geo.computeVertexNormals();
  batch.piece(geo, color, 0, 0, 0);
}

/** Soft additive radial glow disc (storybook lamp/fire/magic bloom with zero texture allocations). */
export function makeSoftGlowDisc(
  radius: number,
  color: number,
  centerAlpha: number,
  segments = 24,
  additive = true,
): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const c = new THREE.Color(color);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const b = ((i + 1) / segments) * Math.PI * 2;
    positions.push(0, 0, 0, Math.cos(a) * radius, Math.sin(a) * radius, 0, Math.cos(b) * radius, Math.sin(b) * radius, 0);
    colors.push(c.r, c.g, c.b, centerAlpha, c.r, c.g, c.b, 0, c.r, c.g, c.b, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  return new THREE.Mesh(geo, mat);
}

/** Soft horizontal contact shadow disc grounding props & characters onto stone floors/dais. */
export function makeContactShadow(rx: number, rz: number, alpha = 0.42, segments = 20): THREE.Mesh {
  const disc = makeSoftGlowDisc(1, 0x160f10, alpha, segments, false);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(rx, rz, 1);
  return disc;
}
