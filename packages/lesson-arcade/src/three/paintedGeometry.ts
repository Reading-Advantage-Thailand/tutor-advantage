import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Bake the painted pieces into one mesh per moving assembly.
export function paintedGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const ink = new THREE.Color();
  function piece(source: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
    const geo = source.index ? source.toNonIndexed() : source;
    if (geo !== source) source.dispose();
    geo.deleteAttribute("uv");
    geo.translate(x, y, z);
    const count = geo.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    ink.setHex(color);
    for (let i = 0; i < count; i++) ink.toArray(colors, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, tilt = 0) {
    piece(new THREE.BoxGeometry(w, h, d).rotateZ(tilt), color, x, y, z);
  }
  function beam(from: number[], to: number[], radius: number, color: number, tip = radius, faces = 7) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const geo = new THREE.CylinderGeometry(tip, radius, dir.length(), faces);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const p = a.lerp(b, 0.5);
    piece(geo, color, p.x, p.y, p.z);
  }
  function finish(unlit = false) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    return new THREE.Mesh(
      geometry,
      unlit
        ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }),
    );
  }
  return { piece, box, beam, finish };
}
