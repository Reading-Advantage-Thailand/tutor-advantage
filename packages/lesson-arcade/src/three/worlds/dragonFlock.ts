import * as THREE from "three";

const hatchlings = [
  [0xed836e, 0xffbd82], [0x65aea5, 0xc2eaa1], [0xe6a653, 0xffdb88],
  [0xa594d0, 0xf2b2b3], [0x67a4ca, 0xaadfd7],
];

export function hatchlingColors(index: number) {
  return hatchlings[index % hatchlings.length];
}

// InstancedMesh expects positive determinants. Bake the left wing's mirror
// into the vertices once so both wings can share the same per-bird pose logic.
function leftGeometry(source: THREE.BufferGeometry) {
  const geometry = source.clone().scale(-1, 1, 1);
  const sourceIndex = source.index;
  const count = sourceIndex?.count ?? source.getAttribute("position").count;
  const indices: number[] = [];
  for (let index = 0; index < count; index += 3) {
    for (const vertex of [index, index + 2, index + 1]) indices.push(sourceIndex?.getX(vertex) ?? vertex);
  }
  geometry.setIndex(indices);
  return geometry;
}

/** Ten independent wing poses, six draw calls even with a full flock. */
export function batchHatchlings(template: THREE.Group, capacity: number) {
  const wingRoots = template.children.filter((child): child is THREE.Group => child instanceof THREE.Group);
  const models = Array.from({ length: capacity }, () => {
    const model = new THREE.Group();
    for (const source of wingRoots) {
      const joint = new THREE.Group();
      joint.name = source.name;
      joint.position.copy(source.position);
      model.add(joint);
    }
    return model;
  });
  const display = new THREE.Group();
  display.name = "dragon-hatchlings";
  const batches: { mesh: THREE.InstancedMesh; wing: number }[] = [];
  const color = new THREE.Color();
  function add(source: THREE.Mesh, wing: number, palette: "skin" | "wing" | "horn") {
    const mirrored = wing >= 0 && wingRoots[wing].scale.x < 0;
    const material = (source.material as THREE.MeshStandardMaterial).clone();
    material.color.setHex(0xffffff);
    const mesh = new THREE.InstancedMesh(mirrored ? leftGeometry(source.geometry) : source.geometry, material, capacity);
    for (let index = 0; index < capacity; index++) {
      const [skin, membrane] = hatchlingColors(index);
      mesh.setColorAt(index, color.setHex(palette === "horn" ? 0xffdb97 : palette === "skin" ? skin : membrane));
    }
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    display.add(mesh);
    batches.push({ mesh, wing });
  }
  template.children.forEach((part, index) => {
    if (part instanceof THREE.Mesh) add(part, -1, index === 0 ? "skin" : "horn");
  });
  wingRoots.forEach((wing, index) => {
    wing.children.forEach((part, partIndex) => add(part as THREE.Mesh, index, partIndex === 0 ? "wing" : "skin"));
  });
  const transform = new THREE.Matrix4();
  return {
    models,
    display,
    update() {
      let count = 0;
      for (const model of models) {
        if (!model.visible) continue;
        model.updateMatrix();
        model.children.forEach((child) => child.updateMatrix());
        for (const { mesh, wing } of batches) {
          const matrix = wing < 0 ? model.matrix : transform.multiplyMatrices(model.matrix, model.children[wing].matrix);
          mesh.setMatrixAt(count, matrix);
        }
        count++;
      }
      for (const { mesh } of batches) {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.needsUpdate = count > 0;
      }
    },
  };
}
