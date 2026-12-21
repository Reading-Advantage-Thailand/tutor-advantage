import * as THREE from "three";

/** Joined strips sampled from the actual past route, including on the first
 * frame after changing graphics. Each wing leaves its own tapered ribbon. */
export function wingtipWake(low: boolean) {
  const steps = low ? 10 : 18;
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.Float32BufferAttribute(new Float32Array(steps * 4 * 3), 3);
  points.setUsage(THREE.DynamicDrawUsage);
  const colors: number[] = [];
  const faces: number[] = [];
  for (let side = 0; side < 2; side++) {
    const gold = new THREE.Color(side ? 0xffcb70 : 0xffe9a2);
    for (let i = 0; i < steps; i++) {
      const fade = 1 - i / (steps - 1);
      for (let edge = 0; edge < 2; edge++) colors.push(gold.r, gold.g, gold.b, fade * (edge ? 0.98 : 0.4));
      if (i === steps - 1) continue;
      const start = side * steps * 2 + i * 2;
      faces.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
    }
  }
  geometry.setAttribute("position", points);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(faces);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "dragon-wingtip-wake";
  mesh.frustumCulled = false;
  mesh.visible = false;
  const position = new THREE.Vector3(), direction = new THREE.Vector3(), across = new THREE.Vector3(), vertex = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    trace(age: number, historyMs: number, scale: number, sample: (at: number, position: THREE.Vector3, tangent: THREE.Vector3) => number) {
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const roll = sample(Math.max(0, age - historyMs * t), position, direction);
        across.crossVectors(direction, up).normalize().applyAxisAngle(direction, -roll);
        for (let side = 0; side < 2; side++) {
          const sign = side * 2 - 1;
          for (let edge = 0; edge < 2; edge++) {
            const span = 1.52 + (edge * 2 - 1) * (0.079 - t * 0.066);
            vertex.copy(position).addScaledVector(across, sign * scale * span);
            points.setXYZ(side * steps * 2 + i * 2 + edge, vertex.x, vertex.y, vertex.z);
          }
        }
      }
      points.needsUpdate = true;
    },
  };
}
