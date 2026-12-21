import * as THREE from "three";

const HERO_ASSET_PATH = "/games/v3/dragon-flight/";
const SHAPES = ["Smile", "Surprise", "Blink"] as const;
const CLIPS = ["Cruise", "Launch", "Glide", "GustRecover", "WingShow"] as const;

export type HeroPose = { clip: (typeof CLIPS)[number]; progress: number };

export async function loadDragonHero(signal: AbortSignal): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return null;
  const [response, { GLTFLoader }] = await Promise.all([
    fetch(`${HERO_ASSET_PATH}hero-animated.glb`, { signal }),
    import("three/addons/loaders/GLTFLoader.js"),
  ]);
  if (!response.ok) throw new Error(`Dragon Flight hero asset returned ${response.status}`);
  const data = await response.arrayBuffer();
  if (signal.aborted) return null;
  const { scene, animations } = await new GLTFLoader().parseAsync(data, HERO_ASSET_PATH);
  scene.animations = animations;
  return scene;
}

/** Releases the imported avatar whether or not it made it into the active world. */
export function disposeDragonHero(model: THREE.Object3D) {
  model.removeFromParent();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const skeletons = new Set<THREE.Skeleton>();
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
    if (node instanceof THREE.SkinnedMesh) skeletons.add(node.skeleton);
  });
  const textures = new Set<THREE.Texture>();
  const bitmaps = new Set<ImageBitmap>();
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.source.data instanceof ImageBitmap) bitmaps.add(texture.source.data);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export function bindDragonHero(model: THREE.Group, targetWingSpan: number) {
  const left = model.getObjectByName("Wing_L");
  const right = model.getObjectByName("Wing_R");
  const head = model.getObjectByName("Head");
  if (!left?.parent || !right?.parent || !head?.parent) return null;

  const shapes: Record<(typeof SHAPES)[number], { weights: number[]; index: number }[]> = { Smile: [], Surprise: [], Blink: [] };
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.morphTargetDictionary || !node.morphTargetInfluences) return;
    for (const name of SHAPES) {
      const index = node.morphTargetDictionary[name];
      if (index !== undefined) shapes[name].push({ weights: node.morphTargetInfluences, index });
    }
  });
  if (SHAPES.some((name) => shapes[name].length === 0)) return null;

  const span = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).x;
  if (!Number.isFinite(span) || span <= 0) return null;
  model.scale.multiplyScalar(targetWingSpan / span);
  model.name = "dragon-hero-gltf";
  const modelRotation = model.getWorldQuaternion(new THREE.Quaternion());
  function bindJoint(node: THREE.Object3D) {
    const toParent = node.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(modelRotation);
    return { rest: node.quaternion.clone(), toParent };
  }
  // A skin bone's local +Y axis can follow its rest pose at any angle. Work in
  // the avatar's coordinate system, then add the offset to the authored pose.
  const headJoint = bindJoint(head);
  const leftJoint = bindJoint(left);
  const rightJoint = bindJoint(right);
  const headX = new THREE.Vector3(1, 0, 0).applyQuaternion(headJoint.toParent);
  const headY = new THREE.Vector3(0, 1, 0).applyQuaternion(headJoint.toParent);
  const leftZ = new THREE.Vector3(0, 0, 1).applyQuaternion(leftJoint.toParent);
  const rightZ = new THREE.Vector3(0, 0, 1).applyQuaternion(rightJoint.toParent);
  const pitch = new THREE.Quaternion();
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<HeroPose["clip"], THREE.AnimationAction>();
  for (const clip of model.animations) {
    const name = CLIPS.find((candidate) => candidate === clip.name);
    if (!name || !Number.isFinite(clip.duration) || clip.duration <= 0) continue;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.paused = true;
    actions.set(name, action);
  }

  function weightPose(action: THREE.AnimationAction, pose: HeroPose, weight: number) {
    action.time = THREE.MathUtils.clamp(pose.progress, 0, 1) * action.getClip().duration;
    action.setEffectiveWeight(weight);
  }

  return {
    animate(primary: HeroPose, secondary?: HeroPose, blend = 0) {
      const main = actions.get(primary.clip);
      const next = secondary && actions.get(secondary.clip);
      if (!main || (secondary && !next)) return false;
      for (const action of actions.values()) action.setEffectiveWeight(0);
      if (secondary && next && next !== main) {
        weightPose(main, primary, 1 - blend);
        weightPose(next, secondary, blend);
      } else {
        weightPose(main, primary, 1);
      }
      // A renderer can be rebuilt in any phase. Evaluate model time directly.
      mixer.update(0);
      return true;
    },
    releaseAnimation() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
    pose(gaze: number, smile: number, surprise: number, blink: number) {
      head.quaternion.setFromAxisAngle(headY, -gaze * 0.29)
        .multiply(pitch.setFromAxisAngle(headX, -0.14 * smile + 0.20 * surprise)).multiply(headJoint.rest);
      for (const { weights, index } of shapes.Smile) weights[index] = THREE.MathUtils.clamp(smile, 0, 1);
      for (const { weights, index } of shapes.Surprise) weights[index] = THREE.MathUtils.clamp(surprise, 0, 1);
      for (const { weights, index } of shapes.Blink) weights[index] = THREE.MathUtils.clamp(blink, 0, 1);
    },
    flap(leftAngle: number, rightAngle: number) {
      left.quaternion.setFromAxisAngle(leftZ, leftAngle).multiply(leftJoint.rest);
      right.quaternion.setFromAxisAngle(rightZ, rightAngle).multiply(rightJoint.rest);
    },
  };
}
