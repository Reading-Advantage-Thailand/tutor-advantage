import * as THREE from "three";
import { castleEnemyProgress, LANES, type CastleState } from "../../castle-defense/model";
import { paintedGeometry } from "../paintedGeometry";
import type { WorldFactory } from "../types";
import { makeRaider, makeShot, makeTower, MUZZLE_HEIGHT, MUZZLE_REACH } from "./castleActors";
import { ellipse, facet, makeLandscape, roads } from "./castleLandscape";
import { CASTLE_DEPOT, CASTLE_VIEW, castleRoadPoint, castleTowerPoint } from "./castleRoute";

export type CastleVisualState = Pick<CastleState, "elapsed" | "enemies" | "shots" | "wear" | "towers" | "phase"> & {
  bricks: number;
  siegeNotice?: CastleState["siegeNotice"];
};

const buildCastle: WorldFactory<CastleVisualState> = ({ low, motion }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x719f9e);
  const camera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 65);
  const board = new THREE.Group();
  board.rotation.y = Math.PI / 4;
  board.name = "castle-board";
  scene.add(board);
  const target = new THREE.Vector3(0, CASTLE_VIEW.targetY, CASTLE_VIEW.targetZ).applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    board.rotation.y,
  );
  camera.position.copy(target).add(new THREE.Vector3(10, Math.SQRT2 * 10 * Math.tan(CASTLE_VIEW.pitch), 10));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const sun = new THREE.DirectionalLight(0xffe5bb, 2.04);
  sun.position.set(-2, 8, 5);
  const fill = new THREE.HemisphereLight(0xfff5e5, 0xa0b7be, 1.9);
  scene.add(sun, fill);

  const landscape = makeLandscape(low);
  board.add(landscape.group);
  const surface = new THREE.PlaneGeometry(90, 90, 1, 48).rotateX(-Math.PI / 2);
  const position = surface.getAttribute("position");
  const horizon = new THREE.Color(0xacccc0),
    lagoon = new THREE.Color(0x609f9e),
    waterColor = new THREE.Color();
  const tint: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const depth = THREE.MathUtils.smoothstep(position.getZ(i), -11, 6);
    waterColor.lerpColors(horizon, lagoon, depth);
    tint.push(waterColor.r, waterColor.g, waterColor.b);
  }
  surface.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  const water = new THREE.Mesh(surface, new THREE.MeshBasicMaterial({ vertexColors: true }));
  water.position.y = -0.5;
  board.add(water);
  const towers = { west: makeTower("west"), east: makeTower("east") };
  for (const lane of LANES) board.add(towers[lane].group);
  const work = paintedGeometry();
  ellipse(work, 0.045, 0.017, 0.01, 0.48, 0.33, 0x809d73);
  for (const x of [-0.21, 0.21]) work.box(x, 0.059, 0, 0.1, 0.09, 0.56, 0xa17250);
  for (let i = 0; i < 4; i++) work.box(0, 0.104, -0.2 + i * 0.13, 0.69, 0.063, 0.115, 0xcd9c64);
  const depot = work.finish();
  depot.position.set(CASTLE_DEPOT.x, 0, CASTLE_DEPOT.z);
  board.add(depot);
  const brick = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.206, 0.12, 0.15),
    new THREE.MeshStandardMaterial({ color: 0xdb8e5d, roughness: 1 }),
    18,
  );
  brick.name = "castle-bricks";
  brick.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 18; i++) {
    matrix.makeTranslation(
      ((i % 3) - 1) * 0.214,
      0.196 + Math.floor(i / 6) * 0.127,
      ((Math.floor(i / 3) % 2) - 0.5) * 0.16,
    );
    brick.setMatrixAt(i, matrix);
  }
  brick.count = 0;
  brick.position.copy(depot.position);
  board.add(brick);
  const damage = paintedGeometry();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    facet(
      damage,
      Math.cos(angle) * 0.2,
      0.17 + 0.13 * (i % 3),
      Math.sin(angle) * 0.21,
      0.1,
      0.095,
      0.1,
      i % 2 ? 0xf9c87b : 0xb98363,
    );
  }
  const debris = damage.finish();
  board.add(debris);
  const raiders: ReturnType<typeof makeRaider>[] = [],
    effects: ReturnType<typeof makeShot>[] = [];
  const muzzle = new THREE.Vector3(),
    impact = new THREE.Vector3(),
    direction = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);
  let lastModelTime = -1,
    frameAtTick = 0;

  return {
    scene,
    camera,
    anchors: { "gate-west": towers.west.anchor, "gate-east": towers.east.anchor },
    resize(width, height) {
      const aspect = width / Math.max(1, height),
        span = Math.max(CASTLE_VIEW.minHeight, CASTLE_VIEW.minWidth / aspect);
      camera.top = span / 2;
      camera.bottom = -span / 2;
      camera.right = (span * aspect) / 2;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    },
    update(state, { time }) {
      if (state.elapsed !== lastModelTime) {
        frameAtTick = time;
        lastModelTime = state.elapsed;
      }
      // Interpolate locomotion between snapshots; only model-confirmed shots and collisions may appear.
      const lead = motion && state.phase !== "ended" ? THREE.MathUtils.clamp((time - frameAtTick) * 1000, 0, 99) : 0;
      const at = state.elapsed + lead;
      brick.count = Math.min(brick.instanceMatrix.count, state.bricks);
      for (const lane of LANES) {
        const tower = towers[lane],
          { level, fortified } = state.towers[lane];
        tower.levelTwo.visible = level >= 2;
        tower.levelThree.visible = level >= 3;
        tower.ward.visible = fortified;
        tower.focus.visible = state.phase === "build";
        landscape.cracks[lane].visible = state.wear[lane] > 0;
        const shot = state.shots.find((s) => s.lane === lane && state.elapsed < s.impactAt);
        const scout = state.enemies.find((e) => e.lane === lane);
        // Hold aim on the moving target of a live bolt until it lands.
        const p = roads[lane].getPointAt(shot?.targetProgress ?? (scout ? castleEnemyProgress(scout, at) : 0.29));
        tower.swivel.rotation.y = Math.atan2(p.x - tower.group.position.x, p.z - tower.group.position.z);
        const recoil = motion && shot ? Math.max(0, 1 - (at - shot.firedAt) / 180) : 0;
        tower.barrel.position.z = -recoil * 0.095;
      }
      while (raiders.length < state.enemies.length) {
        const raider = makeRaider();
        raider.group.name = "raider-" + raiders.length;
        board.add(raider.group);
        raiders.push(raider);
      }
      raiders.forEach(({ group, pivot, feet }, i) => {
        const enemy = state.enemies[i];
        group.visible = !!enemy;
        if (!enemy) return;
        const progress = castleEnemyProgress(enemy, at),
          road = roads[enemy.lane];
        const p = road.getPointAt(progress),
          tangent = road.getTangentAt(progress);
        group.position.set(p.x, progress < 0.115 ? 0.112 : 0.045, p.z);
        group.rotation.y = Math.atan2(tangent.x, tangent.z);
        const step = motion ? Math.sin((at - enemy.spawnAt) * 0.016 + enemy.id) : 0;
        pivot.position.y = Math.abs(step) * 0.044;
        pivot.rotation.z = step * 0.071;
        feet.forEach((foot, index) => {
          const stride = index ? step : -step;
          foot.position.z = stride * 0.075;
          foot.position.y = Math.max(0, stride) * 0.048;
        });
        const hit = state.shots.find((s) => s.enemyId === enemy.id && state.elapsed >= s.impactAt);
        const recoil = hit && motion ? Math.max(0, 1 - (at - hit.impactAt) / 270) : 0;
        pivot.rotation.x = -recoil * 0.38;
      });
      while (effects.length < state.shots.length) {
        const effect = makeShot();
        effect.bolt.name = "castle-bolt-" + effects.length;
        effect.burst.name = "castle-impact-" + effects.length;
        board.add(effect.bolt, effect.burst);
        effects.push(effect);
      }
      effects.forEach(({ bolt, burst }, i) => {
        const shot = state.shots[i];
        bolt.visible = !!shot && state.elapsed < shot.impactAt;
        burst.visible = !!shot && !bolt.visible;
        if (!shot) return;
        const point = roads[shot.lane].getPointAt(shot.targetProgress);
        impact.set(point.x, 0.427, point.z);
        if (bolt.visible) {
          const tower = castleTowerPoint(shot.lane);
          muzzle.set(tower.x, MUZZLE_HEIGHT + 0.012, tower.z);
          direction.set(impact.x - muzzle.x, 0, impact.z - muzzle.z).normalize();
          muzzle.addScaledVector(direction, MUZZLE_REACH);
          const f = THREE.MathUtils.clamp((at - shot.firedAt) / (shot.impactAt - shot.firedAt), 0, 0.99);
          bolt.position.lerpVectors(muzzle, impact, f);
          bolt.position.y += Math.sin(f * Math.PI) * 0.2;
          direction.subVectors(impact, muzzle);
          direction.y += Math.cos(f * Math.PI) * 0.2 * Math.PI;
          bolt.quaternion.setFromUnitVectors(forward, direction.normalize());
        } else {
          const f = THREE.MathUtils.clamp((at - shot.impactAt) / 350, 0, 1);
          burst.position.copy(impact);
          burst.rotation.y = shot.id * 0.51;
          burst.scale.setScalar(motion ? Math.sin(Math.PI * (0.16 + 0.82 * f)) * 1.34 : 1.05);
        }
      });
      const siege = state.siegeNotice,
        breach = siege?.kind === "breach" && siege.lane && at - siege.at < 430;
      debris.visible = !!breach;
      if (breach && siege.lane) {
        const f = (at - siege.at) / 430;
        const contact = castleRoadPoint(siege.lane, 0.98);
        debris.position.set(contact.x, 0.04 + (motion ? Math.sin(f * Math.PI) * 0.23 : 0), contact.z);
        debris.scale.setScalar(motion ? 0.55 + f : 1);
      }
    },
  };
};

export default buildCastle;
