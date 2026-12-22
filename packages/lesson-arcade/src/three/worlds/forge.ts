import * as THREE from "three";
import {
  FORGE_HEAT_MAX,
  FORGE_HEAT_MIN,
  FORGE_QUENCH_MS,
  forgeStage,
  type ForgeNotice,
  type ForgePhase,
  type ForgeStage,
  type RelicKind,
} from "../../rune-forge-chamber/model";
import type { WorldFactory } from "../types";
import {
  makeAnvil,
  makeApprentice,
  makeEmberSpirit,
  makeForgeChamber,
  makeTrophyRack,
  makeWeaponStages,
} from "./forgeGeometry";

export type ForgeVisualState = {
  elapsed: number;
  phase: ForgePhase;
  position: number;
  wordCount: number;
  heat: number;
  streak: number;
  forgedCount: number;
  currentRelicKind: RelicKind;
  notice: ForgeNotice | null;
  quenchProgress: number;
};

const VIEW = {
  targetY: 1.24,
  minWidth: 5.5,
  minHeight: 3.45,
};

const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
const ease = THREE.MathUtils.smoothstep;

const buildForgeWorld: WorldFactory<ForgeVisualState> = ({ low, motion }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x281f20);

  const camera = new THREE.OrthographicCamera(-2.8, 2.8, 1.65, -1.65, 0.1, 45);
  camera.position.set(0, 2.38, 9.6);
  camera.lookAt(0, VIEW.targetY, 0);
  camera.updateMatrixWorld();

  // Warm torchlight + directional key + heat-driven hearth point light
  const fill = new THREE.HemisphereLight(0xffeed6, 0x3b2c36, 1.38);
  const key = new THREE.DirectionalLight(0xffe1b6, 1.75);
  key.position.set(-3.2, 6.2, 5.5);
  const hearthLight = new THREE.PointLight(0xff8c2b, 1.8, 9.5);
  hearthLight.position.set(0, 1.18, -1.42);
  scene.add(fill, key, hearthLight);

  let runeLight: THREE.PointLight | null = null;
  if (!low) {
    runeLight = new THREE.PointLight(0x55e8ba, 0.9, 5.2);
    runeLight.position.set(0, 0.45, 0.25);
    scene.add(runeLight);
  }

  const chamber = makeForgeChamber(low);
  const anvil = makeAnvil(low);
  const apprentice = makeApprentice(low);
  const ember = makeEmberSpirit(low);
  const weapon = makeWeaponStages();
  const rack = makeTrophyRack();
  scene.add(chamber.root, anvil.group, apprentice.group, ember.group, weapon.group, rack.group);

  // Flying word-rune arc mesh (jade/gold diamond launched from tray to anvil)
  const runeArcMat = new THREE.MeshBasicMaterial({ color: 0x7df5d7 });
  const runeArc = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), runeArcMat);
  runeArc.name = "forge-rune-arc";
  runeArc.visible = false;
  scene.add(runeArc);

  // Celebratory quench shockwave ring (jade + gold)
  const quenchMat = new THREE.MeshBasicMaterial({
    color: 0x8dffdd,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const quenchRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.065, 5, low ? 20 : 36).rotateX(Math.PI / 2),
    quenchMat,
  );
  quenchRing.name = "forge-quench-ring";
  quenchRing.position.set(0.02, 0.92, 0.15);
  quenchRing.visible = false;
  scene.add(quenchRing);

  // Non-punitive cool-puff mist on wrong tap
  const coolPuffMat = new THREE.MeshBasicMaterial({
    color: 0x9ab4c7,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const coolPuff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24), coolPuffMat);
  coolPuff.name = "forge-cool-puff";
  coolPuff.position.set(0.02, 1.12, 0.2);
  coolPuff.visible = false;
  scene.add(coolPuff);

  // Instanced rising hearth embers & anvil strike sparks (budgeted by low/high tier)
  const sparkCount = low ? 12 : 28;
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd778 });
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.045), sparkMat, sparkCount);
  sparks.name = "forge-sparks";
  sparks.frustumCulled = false;
  scene.add(sparks);

  // Reusable scratch objects (zero allocations inside update)
  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color();
  const accentColor = new THREE.Color();

  let seenSeq = 0;
  let noticeFrameTime = -10;
  let noticeKind: ForgeNotice["kind"] | null = null;
  let noticeSlot = 1;
  let disposed = false;

  return {
    scene,
    camera,
    anchors: {
      anvil: anvil.workSurface,
      apprentice: apprentice.anchor,
      ember: ember.anchor,
      trophyRack: rack.anchor,
    },
    resize(width, height) {
      const aspect = width / Math.max(1, height);
      const spanY = Math.max(VIEW.minHeight, VIEW.minWidth / Math.max(0.45, aspect));
      camera.top = spanY / 2;
      camera.bottom = -spanY / 2;
      camera.right = (spanY * aspect) / 2;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    },
    update(state, { time }) {
      if (disposed) return;

      const heatNorm = clamp01((state.heat - FORGE_HEAT_MIN) / (FORGE_HEAT_MAX - FORGE_HEAT_MIN));
      const stage: ForgeStage = forgeStage(state.position, state.wordCount, state.phase);

      // Track newest strike / wrong / quench event for time-based choreography
      if (state.notice && state.notice.seq !== seenSeq) {
        seenSeq = state.notice.seq;
        noticeKind = state.notice.kind;
        noticeSlot = state.notice.slot ?? 1;
        noticeFrameTime = time;
      }

      // Compute event age in seconds (fallback to model elapsed when motion is false)
      const modelAgeSec = state.notice ? Math.max(0, (state.elapsed - state.notice.at) / 1000) : 10;
      const frameAgeSec = motion ? Math.max(0, time - noticeFrameTime) : modelAgeSec;
      const ageSec = Math.min(frameAgeSec, modelAgeSec + 0.45);

      const strikeActive = (noticeKind === "strike" || noticeKind === "quench") && ageSec < 0.48;
      const wrongActive = noticeKind === "wrong" && ageSec < 0.42;
      const quenchActive = state.phase === "quench";
      const quenchT = quenchActive
        ? clamp01(motion ? Math.max(state.quenchProgress, ageSec / (FORGE_QUENCH_MS / 1000)) : Math.max(0.5, state.quenchProgress))
        : 0;

      // 1. Hearth flames & dynamic heat glow
      const flicker = motion ? Math.sin(time * 9.5) * 0.08 + Math.cos(time * 14.2) * 0.05 : 0;
      const flameScale = 0.58 + heatNorm * 0.72 + (strikeActive ? 0.16 : 0) + (quenchActive ? 0.28 : 0) + flicker;
      chamber.outerFlame.scale.set(0.85 + heatNorm * 0.3, Math.max(0.35, flameScale), 0.85 + heatNorm * 0.3);
      chamber.innerFlame.scale.set(0.8 + heatNorm * 0.25, Math.max(0.35, flameScale * 0.92), 0.8 + heatNorm * 0.25);
      chamber.sideFlames.forEach((f, idx) => {
        const s = 0.65 + heatNorm * 0.55 + (motion ? Math.sin(time * 11 + idx * 2.1) * 0.1 : 0);
        f.scale.set(0.85, Math.max(0.3, s), 0.85);
      });
      hearthLight.intensity = 1.0 + heatNorm * 2.1 + (quenchActive ? 0.9 : 0) + flicker * 0.6;
      chamber.coalMat.color.setHex(0xd94816).lerp(accentColor.setHex(0xffd066), heatNorm * 0.65);

      // 2. Rotating jade rune circle
      const ringBoost = quenchActive ? 0.12 : strikeActive ? 0.06 : 0;
      chamber.runeRingGroup.rotation.y = motion ? time * (0.35 + heatNorm * 0.55) : 0;
      chamber.runeRingGroup.scale.setScalar(1 + ringBoost);
      chamber.runeMat.opacity = clamp01(0.45 + heatNorm * 0.35 + (quenchActive ? 0.2 : 0));
      chamber.runeMat.color.setHex(0x45c8a2).lerp(accentColor.setHex(0xb8ffdf), quenchActive ? 0.85 : heatNorm * 0.45);
      if (runeLight) {
        runeLight.intensity = 0.45 + heatNorm * 0.8 + (quenchActive ? 1.4 : strikeActive ? 0.6 : 0);
      }

      // 3. Anvil glow & subtle non-punitive shake on wrong tap
      const shakeX = wrongActive && motion ? Math.sin(ageSec * 46) * 0.055 * (1 - ageSec / 0.42) : 0;
      anvil.group.position.set(shakeX, 0.13, 0.15);
      anvil.runeGlowMat.color.setHex(wrongActive ? 0x8ea7ba : 0x62f2c0).lerp(
        accentColor.setHex(0xfff1a8),
        quenchActive ? 0.6 : strikeActive ? 0.4 : 0,
      );

      // 4. Flying jade/gold rune arc into the anvil on correct strike
      const arcDuration = 0.24;
      const arcVisible = motion && strikeActive && ageSec < arcDuration;
      runeArc.visible = arcVisible;
      if (arcVisible) {
        const u = clamp01(ageSec / arcDuration);
        const startX = -1.25 + (noticeSlot % 4) * 0.84;
        runeArc.position.set(
          THREE.MathUtils.lerp(startX, 0.02, u),
          THREE.MathUtils.lerp(0.15, 1.08, u) + Math.sin(u * Math.PI) * 0.68,
          THREE.MathUtils.lerp(1.55, 0.15, u),
        );
        runeArc.rotation.set(u * 4, u * 6, 0);
        runeArc.scale.setScalar(0.85 + Math.sin(u * Math.PI) * 0.55);
      }

      // 5. Apprentice Blacksmith hammer swing & celebration pose
      const breath = motion ? Math.sin(time * 2.4) * 0.018 : 0;
      apprentice.torso.position.y = breath;
      if (quenchActive) {
        // Celebratory raised hammer!
        apprentice.hammerPivot.rotation.z = 0.58 + (motion ? Math.sin(quenchT * Math.PI * 2) * 0.12 : 0);
        apprentice.group.position.y = 0.13 + (motion ? Math.sin(quenchT * Math.PI) * 0.1 : 0.04);
      } else if (strikeActive) {
        // Crisp wind-up then slam onto anvil
        const slam = ageSec < 0.12
          ? ease(ageSec, 0, 0.12) * 0.52
          : ageSec < 0.26
            ? THREE.MathUtils.lerp(0.52, -0.82, ease(ageSec, 0.12, 0.26))
            : THREE.MathUtils.lerp(-0.82, 0, ease(ageSec, 0.26, 0.48));
        apprentice.hammerPivot.rotation.z = motion ? slam : -0.45;
        apprentice.group.position.y = 0.13;
      } else if (wrongActive) {
        apprentice.hammerPivot.rotation.z = -0.14;
        apprentice.group.position.y = 0.13;
      } else {
        apprentice.hammerPivot.rotation.z = motion ? Math.sin(time * 2.4) * 0.08 : 0;
        apprentice.group.position.y = 0.13;
      }

      // 6. Ember Bellows Spirit hover, wing flap & flame puff
      const hoverY = 0.78 + heatNorm * 0.14 + (motion ? Math.sin(time * 3.8) * 0.07 : 0);
      const leanX = strikeActive ? -0.18 * Math.sin(clamp01(ageSec / 0.42) * Math.PI) : 0;
      ember.group.position.set(1.22 + leanX, hoverY + (quenchActive ? 0.14 : 0), 0.18);
      ember.group.rotation.y = quenchActive && motion ? quenchT * Math.PI * 2 : -0.25;
      ember.group.scale.setScalar(wrongActive ? 0.86 : 0.92 + heatNorm * 0.2 + (quenchActive ? 0.12 : 0));
      const flap = motion ? Math.sin(time * (10 + heatNorm * 6)) * 0.32 : 0.1;
      ember.wings[0].rotation.z = flap;
      ember.wings[1].rotation.z = -flap;

      ember.flamePuff.visible = strikeActive && ageSec < 0.34;
      if (ember.flamePuff.visible) {
        const pt = clamp01(ageSec / 0.34);
        ember.flamePuff.position.set(-0.22 - pt * 0.78, 0.06 + Math.sin(pt * Math.PI) * 0.14, 0.04);
        ember.flamePuff.scale.setScalar(0.55 + Math.sin(pt * Math.PI) * 0.85);
        ember.puffMat.opacity = (1 - pt) * 0.9;
      }

      // 7. Non-punitive cool-puff mist on wrong tap
      coolPuff.visible = wrongActive;
      if (wrongActive) {
        const ct = clamp01(ageSec / 0.42);
        coolPuff.position.set(0.02, 1.08 + (motion ? ct * 0.45 : 0.16), 0.22);
        coolPuff.scale.setScalar(motion ? 0.55 + ct * 0.85 : 0.9);
        coolPuffMat.opacity = motion ? (1 - ct) * 0.65 : 0.5;
      }

      // 8. Dynamic weapon stage evolution (0 -> 1 -> 2 -> 3)
      weapon.stage0.visible = stage === 0;
      weapon.stage1.visible = stage === 1;
      weapon.stage2.visible = stage === 2;
      weapon.stage3.visible = stage === 3;

      for (const [kind, mesh] of Object.entries(weapon.relicMeshes)) {
        mesh.visible = kind === state.currentRelicKind;
      }

      if (stage === 3) {
        // Masterwork relic rises & turns proudly during quench finale
        const lift = quenchActive ? ease(quenchT, 0, 0.85) * 0.52 : 0.28;
        weapon.group.position.set(0.02, 1.2 + lift, 0.18);
        weapon.group.rotation.set(0, motion ? quenchT * Math.PI * 1.6 : 0.35, -0.18);
        weapon.group.scale.setScalar(1 + (quenchActive ? Math.sin(quenchT * Math.PI) * 0.18 : 0.08));
      } else {
        const bounce = strikeActive && motion ? Math.sin(clamp01((ageSec - 0.16) / 0.24) * Math.PI) * 0.06 : 0;
        weapon.group.position.set(0.02 + shakeX, 1.09 + bounce, 0.15);
        weapon.group.rotation.set(0, 0, 0);
        weapon.group.scale.setScalar(1);
      }

      // 9. Quench shockwave ring
      quenchRing.visible = quenchActive;
      if (quenchActive) {
        const radiusScale = 0.45 + ease(quenchT, 0, 1) * 1.75;
        quenchRing.scale.set(radiusScale, radiusScale, radiusScale);
        quenchRing.position.y = 0.92 + quenchT * 0.35;
        quenchMat.opacity = Math.max(0.15, (1 - quenchT * 0.85) * 0.95);
        quenchMat.color.setHex(0x6ff5c8).lerp(accentColor.setHex(0xffe478), quenchT * 0.55);
      }

      // 10. Trophy rack lights up forged relics (up to 5 displayed slots)
      const shownTrophies = Math.min(rack.trophies.length, state.forgedCount);
      rack.trophies.forEach((trophy, idx) => {
        trophy.visible = idx < shownTrophies;
        if (trophy.visible) {
          trophy.rotation.y = motion ? Math.sin(time * 1.8 + idx) * 0.25 : 0.12;
        }
      });

      // 11. Instanced sparks (ambient hearth + strike burst + quench shower)
      baseColor.setHex(quenchActive ? 0x8dffdd : 0xffd778);
      sparkMat.color.copy(baseColor);
      for (let i = 0; i < sparkCount; i++) {
        const burstParticle = i < Math.floor(sparkCount / 2) && (strikeActive || quenchActive);
        if (burstParticle) {
          const bt = quenchActive ? quenchT : clamp01((ageSec - 0.12) / 0.36);
          const angle = (i / Math.max(1, Math.floor(sparkCount / 2))) * Math.PI * 2 + seenSeq * 0.7;
          const dist = 0.18 + bt * (quenchActive ? 1.55 : 0.92);
          dummy.position.set(
            0.02 + Math.cos(angle) * dist,
            1.1 + Math.sin(bt * Math.PI) * (quenchActive ? 0.95 : 0.52) + bt * 0.35,
            0.15 + Math.sin(angle) * dist * 0.45,
          );
          const size = (1 - bt * 0.75) * (quenchActive ? 1.3 : 1.0);
          dummy.scale.setScalar(Math.max(0.001, size));
        } else {
          // Ambient rising hearth embers
          const phase = motion ? (time * (0.38 + (i % 5) * 0.08) + i * 0.23) % 1 : (i * 0.23) % 1;
          const spread = ((i % 7) - 3) * 0.22;
          dummy.position.set(
            spread + Math.sin(phase * 6 + i) * 0.12,
            0.85 + phase * (1.35 + heatNorm * 0.75),
            -1.45 + (i % 3) * 0.35,
          );
          const size = (0.45 + heatNorm * 0.65) * Math.sin(phase * Math.PI);
          dummy.scale.setScalar(Math.max(0.001, size));
        }
        dummy.rotation.set(i, i * 0.6, 0);
        dummy.updateMatrix();
        sparks.setMatrixAt(i, dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          geometries.add(object.geometry);
          const mats = Array.isArray(object.material) ? object.material : [object.material];
          for (const mat of mats) materials.add(mat);
        }
      });
      for (const mat of materials) mat.dispose();
      for (const geo of geometries) geo.dispose();
      scene.clear();
    },
  };
};

export default buildForgeWorld;
