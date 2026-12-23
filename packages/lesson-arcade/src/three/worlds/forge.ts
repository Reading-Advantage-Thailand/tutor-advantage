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
import { makeSoftGlowDisc } from "./forgeSculpt";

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

const CAM_FOV = 38;
const HALF_FOV_TAN = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2));

const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
const ease = THREE.MathUtils.smoothstep;

const buildForgeWorld: WorldFactory<ForgeVisualState> = ({ low, motion }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a1e1b);
  scene.fog = new THREE.FogExp2(0x2a1e1b, 0.024);

  // PerspectiveCamera fills 100% of portrait & landscape canvases edge-to-edge with cozy vaulted depth
  const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 60);
  camera.position.set(0, 1.98, 6.2);
  camera.lookAt(0, 1.18, -0.18);
  camera.updateMatrixWorld();

  // Warm candlelit storybook lighting: golden hemisphere fill + key + hearth point light (+ subtle rim & jade bounce in High)
  const fill = new THREE.HemisphereLight(0xffe9c8, 0x4b3536, 1.48);
  const key = new THREE.DirectionalLight(0xffdfb0, 1.85);
  key.position.set(-2.8, 5.4, 5.8);
  const hearthLight = new THREE.PointLight(0xff8a2b, 2.2, 11.0, 1.4);
  hearthLight.position.set(0, 1.38, -1.35);
  scene.add(fill, key, hearthLight);

  let runeLight: THREE.PointLight | null = null;
  if (!low) {
    // Cool-gold rim light carves sculptural highlights on hair locks, goggles, and curved stonework
    const rim = new THREE.DirectionalLight(0xd9f5ff, 0.72);
    rim.position.set(3.8, 4.2, -2.5);
    scene.add(rim);

    runeLight = new THREE.PointLight(0x55f0be, 1.15, 6.2, 1.5);
    runeLight.position.set(0, 0.56, 0.35);
    scene.add(runeLight);
  }

  const chamber = makeForgeChamber(low);
  const anvil = makeAnvil(low);
  const apprentice = makeApprentice(low);
  const ember = makeEmberSpirit(low);
  const weapon = makeWeaponStages(low);
  const rack = makeTrophyRack(low);
  scene.add(chamber.root, anvil.group, apprentice.group, ember.group, weapon.group, rack.group);

  // Sleek glowing crystal word-rune shard + soft aura launched from forging tray to anvil on strike
  const runeArc = new THREE.Group();
  runeArc.name = "forge-rune-arc";
  const runeArcMat = new THREE.MeshStandardMaterial({
    color: 0xaaffea,
    emissive: 0x4df5c2,
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.15,
    flatShading: true,
  });
  const runeShard = new THREE.Mesh(new THREE.OctahedronGeometry(0.066).scale(0.68, 1.32, 0.68), runeArcMat);
  const runeShardGlow = makeSoftGlowDisc(0.22, 0x7effd8, 0.56, low ? 12 : 18, true);
  runeArc.add(runeShard, runeShardGlow);
  runeArc.visible = false;
  scene.add(runeArc);

  // Celebratory quench shockwave double halo ring + radiant burst glow (jade + gold)
  const quenchMat = new THREE.MeshBasicMaterial({
    color: 0x8dffdd,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const quenchRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.055, low ? 6 : 10, low ? 24 : 44).rotateX(Math.PI / 2),
    quenchMat,
  );
  quenchRing.name = "forge-quench-ring";
  quenchRing.position.set(0.06, 1.05, 0.25);
  quenchRing.visible = false;
  scene.add(quenchRing);

  const quenchInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffe482,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const quenchInnerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.036, low ? 6 : 10, low ? 20 : 36).rotateX(Math.PI / 2),
    quenchInnerMat,
  );
  quenchInnerRing.position.set(0.06, 1.12, 0.25);
  quenchInnerRing.visible = false;
  scene.add(quenchInnerRing);

  const quenchGlow = makeSoftGlowDisc(1.35, 0x7dfad2, 0.55, low ? 16 : 26, true);
  quenchGlow.position.set(0.06, 1.48, 0.16);
  quenchGlow.visible = false;
  scene.add(quenchGlow);

  // Soft rounded non-punitive cool-puff steam cloud on wrong tap (smooth SphereGeometry, NOT jagged!)
  const coolPuffMat = new THREE.MeshBasicMaterial({
    color: 0xb6cde0,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const coolPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, low ? 10 : 16, low ? 8 : 12), coolPuffMat);
  coolPuff.name = "forge-cool-puff";
  coolPuff.position.set(0.06, 1.2, 0.28);
  coolPuff.visible = false;
  scene.add(coolPuff);

  // Instanced luminous rising hearth embers & anvil strike/quench sparks (budgeted by low/high tier)
  const sparkCount = low ? 14 : 32;
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffdf82 });
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.048), sparkMat, sparkCount);
  sparks.name = "forge-sparks";
  sparks.frustumCulled = false;
  scene.add(sparks);

  // Reusable scratch objects (strict zero per-frame allocations inside update)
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
      camera.aspect = aspect;
      // Pull camera gracefully back on tall portrait phones so Apprentice, Anvil, Ember's full wings & Trophy Rack
      // stay spaciously framed while the cobblestone floor & vaulted ceiling fill 100% edge-to-edge!
      const widthDist = 2.18 / (HALF_FOV_TAN * Math.max(0.55, aspect));
      const camZ = THREE.MathUtils.clamp(Math.max(5.55, 0.36 + widthDist), 5.55, 9.6);
      const portraitT = clamp01((1.25 - aspect) / 0.55);
      const camY = THREE.MathUtils.lerp(1.94, 2.08, portraitT);
      const targetY = THREE.MathUtils.lerp(1.16, 1.2, portraitT);
      camera.position.set(0, camY, camZ);
      camera.lookAt(0, targetY, -0.18);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
    update(state, { time }) {
      if (disposed) return;

      const heatNorm = clamp01((state.heat - FORGE_HEAT_MIN) / (FORGE_HEAT_MAX - FORGE_HEAT_MIN));
      const stage: ForgeStage = forgeStage(state.position, state.wordCount, state.phase);

      const modelAgeSec = state.notice ? Math.max(0, (state.elapsed - state.notice.at) / 1000) : 10;

      if (state.notice && state.notice.seq !== seenSeq) {
        seenSeq = state.notice.seq;
        noticeKind = state.notice.kind;
        noticeSlot = state.notice.slot ?? 1;
        // Anchor notice timing to modelAgeSec so stale notices never replay after a Low/High graphics remount
        noticeFrameTime = modelAgeSec > 0.35 ? time - modelAgeSec : time;
      }

      const frameAgeSec = motion ? Math.max(0, time - noticeFrameTime) : modelAgeSec;
      const ageSec = Math.min(frameAgeSec, modelAgeSec + 0.45);

      const strikeOnlyActive = noticeKind === "strike" && ageSec < 0.48;
      const strikeActive = (noticeKind === "strike" || noticeKind === "quench") && ageSec < 0.48;
      const wrongActive = noticeKind === "wrong" && ageSec < 0.42;
      const quenchActive = state.phase === "quench";
      const quenchT = quenchActive
        ? clamp01(motion ? Math.max(state.quenchProgress, ageSec / (FORGE_QUENCH_MS / 1000)) : Math.max(0.5, state.quenchProgress))
        : 0;

      // 1. Layered smooth teardrop hearth flames & dynamic warm firelight
      const flicker = motion ? Math.sin(time * 8.8) * 0.075 + Math.cos(time * 13.7) * 0.045 : 0;
      const flameScale = 0.62 + heatNorm * 0.68 + (strikeActive ? 0.16 : 0) + (quenchActive ? 0.24 : 0) + flicker;
      chamber.outerFlame.scale.set(0.88 + heatNorm * 0.26, Math.max(0.38, flameScale), 0.88 + heatNorm * 0.26);
      chamber.outerFlame.rotation.z = motion ? Math.sin(time * 5.2) * 0.06 : 0;
      chamber.innerFlame.scale.set(0.84 + heatNorm * 0.22, Math.max(0.38, flameScale * 0.94), 0.84 + heatNorm * 0.22);
      chamber.innerFlame.rotation.z = motion ? Math.cos(time * 6.4) * 0.07 : 0;
      chamber.sideFlames.forEach((f, idx) => {
        const s = 0.68 + heatNorm * 0.52 + (motion ? Math.sin(time * 10.2 + idx * 2.2) * 0.09 : 0);
        f.scale.set(0.88, Math.max(0.34, s), 0.88);
      });
      chamber.hearthGlow.scale.setScalar(0.82 + heatNorm * 0.34 + flicker * 0.35 + (quenchActive ? 0.18 : 0));
      hearthLight.intensity = 1.35 + heatNorm * 2.3 + (quenchActive ? 0.85 : 0) + flicker * 0.6;
      chamber.coalMat.color.setHex(0xd94a16).lerp(accentColor.setHex(0xffd66e), heatNorm * 0.65);

      // 2. Rotating ornate jade rune circle & emerald floor aura
      const ringBoost = quenchActive ? 0.1 : strikeActive ? 0.05 : 0;
      chamber.runeRingGroup.rotation.y = motion ? time * (0.32 + heatNorm * 0.52) : 0;
      chamber.runeRingGroup.scale.setScalar(1 + ringBoost);
      chamber.runeMat.opacity = clamp01(0.5 + heatNorm * 0.34 + (quenchActive ? 0.18 : 0));
      chamber.runeMat.color.setHex(0x45d1a6).lerp(accentColor.setHex(0xc4ffe5), quenchActive ? 0.85 : heatNorm * 0.45);
      chamber.runeGlow.scale.setScalar(0.88 + heatNorm * 0.22 + (quenchActive ? 0.22 : 0));
      if (runeLight) {
        runeLight.intensity = 0.65 + heatNorm * 0.85 + (quenchActive ? 1.5 : strikeActive ? 0.65 : 0);
      }

      // 3. Sculpted Anvil glow & subtle gentle shake on wrong tap
      const shakeX = wrongActive && motion ? Math.sin(ageSec * 44) * 0.05 * (1 - ageSec / 0.42) : 0;
      anvil.group.position.set(shakeX, 0.14, 0.25);
      anvil.runeGlowMat.color.setHex(wrongActive ? 0x90aec2 : 0x62f5c4).lerp(
        accentColor.setHex(0xfff4ad),
        quenchActive ? 0.62 : strikeActive ? 0.42 : 0,
      );

      // 4. Sleek flying jade/gold crystal rune shard into anvil ONLY on active word strike (never on quench or stale remount)
      const arcDuration = 0.24;
      const arcVisible = motion && strikeOnlyActive && !quenchActive && ageSec < arcDuration;
      runeArc.visible = arcVisible;
      if (arcVisible) {
        const u = clamp01(ageSec / arcDuration);
        const startX = -0.95 + (noticeSlot % 4) * 0.64;
        runeArc.position.set(
          THREE.MathUtils.lerp(startX, 0.06, u),
          THREE.MathUtils.lerp(0.28, 1.18, u) + Math.sin(u * Math.PI) * 0.58,
          THREE.MathUtils.lerp(1.25, 0.25, u),
        );
        runeShard.rotation.set(u * 3.5, u * 6, u * 2);
        runeArc.scale.setScalar(0.7 + Math.sin(u * Math.PI) * 0.38);
      }

      // 5. Apprentice Blacksmith expressive breathing, hammer slam & joyful quench celebration (zero head/goggle clipping!)
      const breath = motion ? Math.sin(time * 2.5) * 0.016 : 0;
      apprentice.torso.position.y = breath;
      apprentice.torso.rotation.z = motion ? Math.sin(time * 1.4) * 0.022 : 0;
      if (quenchActive) {
        // Keep hammer lifted proudly OUTSIDE the hair & brass goggle silhouette while hopping joyfully!
        apprentice.hammerPivot.position.y = 1.03;
        apprentice.hammerPivot.rotation.z = 0.06 + (motion ? Math.sin(quenchT * Math.PI * 2) * 0.08 : 0);
        apprentice.group.position.y = 0.14 + (motion ? Math.sin(quenchT * Math.PI) * 0.15 : 0.06);
      } else if (strikeActive) {
        apprentice.hammerPivot.position.y = 0.98;
        const slam =
          ageSec < 0.12
            ? ease(ageSec, 0, 0.12) * 0.18
            : ageSec < 0.26
              ? THREE.MathUtils.lerp(0.18, -0.78, ease(ageSec, 0.12, 0.26))
              : THREE.MathUtils.lerp(-0.78, 0, ease(ageSec, 0.26, 0.48));
        apprentice.hammerPivot.rotation.z = motion ? slam : -0.42;
        apprentice.group.position.y = 0.14;
      } else if (wrongActive) {
        apprentice.hammerPivot.position.y = 0.98;
        apprentice.hammerPivot.rotation.z = -0.14;
        apprentice.group.position.y = 0.14;
      } else {
        apprentice.hammerPivot.position.y = 0.98;
        apprentice.hammerPivot.rotation.z = motion ? Math.sin(time * 2.5) * 0.07 : 0;
        apprentice.group.position.y = 0.14;
      }

      // 6. Cute Ember Bellows Spirit hover bob, joyful quench hop (stays facing viewer!), lively curved wing flap & flame puff
      const hoverY = 0.9 + heatNorm * 0.14 + (motion ? Math.sin(time * 3.6) * 0.065 : 0);
      const quenchHop = quenchActive ? (motion ? Math.sin(quenchT * Math.PI) * 0.26 : 0.14) : 0;
      const leanX = strikeOnlyActive ? -0.2 * Math.sin(clamp01(ageSec / 0.42) * Math.PI) : 0;
      ember.group.position.set(1.24 + leanX, hoverY + quenchHop, 0.32);
      ember.group.rotation.y = -0.26 + (quenchActive && motion ? Math.sin(quenchT * Math.PI * 2) * 0.16 : 0);
      ember.group.rotation.z = quenchActive && motion
        ? Math.sin(quenchT * Math.PI * 4) * 0.14
        : motion
          ? Math.sin(time * 2.8) * 0.055
          : 0;
      ember.group.scale.setScalar(wrongActive ? 0.88 : 0.94 + heatNorm * 0.16 + (quenchActive ? 0.1 : 0));
      const flapSpeed = quenchActive ? 22 : 10 + heatNorm * 6;
      const flap = motion ? Math.sin(time * flapSpeed) * (quenchActive ? 0.42 : 0.34) : 0.12;
      ember.wings[0].rotation.z = flap;
      ember.wings[1].rotation.z = -flap;
      ember.aura.scale.setScalar(0.88 + heatNorm * 0.28 + flicker * 0.3);

      ember.flamePuff.visible = strikeOnlyActive && ageSec < 0.34;
      if (ember.flamePuff.visible) {
        const pt = clamp01(ageSec / 0.34);
        ember.flamePuff.position.set(-0.28 - pt * 0.82, 0.06 + Math.sin(pt * Math.PI) * 0.14, 0.05);
        ember.flamePuff.scale.setScalar(0.6 + Math.sin(pt * Math.PI) * 0.85);
        ember.puffMat.opacity = (1 - pt) * 0.92;
      }

      // 7. Gentle rounded cool-puff mist on wrong tap
      coolPuff.visible = wrongActive;
      if (wrongActive) {
        const ct = clamp01(ageSec / 0.42);
        coolPuff.position.set(0.06, 1.18 + (motion ? ct * 0.48 : 0.18), 0.28);
        coolPuff.scale.set(
          (motion ? 0.65 + ct * 0.85 : 0.95) * 1.25,
          (motion ? 0.55 + ct * 0.7 : 0.85) * 0.85,
          motion ? 0.65 + ct * 0.85 : 0.95,
        );
        coolPuffMat.opacity = motion ? (1 - ct) * 0.62 : 0.48;
      }

      // 8. Evolving Weapon Stages (0 -> 1 -> 2 resting flush on anvil; 3 rising front-facing crystal masterwork!)
      weapon.stage0.visible = stage === 0;
      weapon.stage1.visible = stage === 1;
      weapon.stage2.visible = stage === 2;
      weapon.stage3.visible = stage === 3;

      for (const [kind, mesh] of Object.entries(weapon.relicMeshes)) {
        mesh.visible = kind === state.currentRelicKind;
      }

      if (stage === 3) {
        const lift = quenchActive ? ease(quenchT, 0, 0.85) * 0.44 : 0.24;
        weapon.group.position.set(0.06, 1.38 + lift, 0.28);
        // Heroic front-facing 3/4 showcase sway so full winged crossguard & crystal blade silhouette shine clearly!
        weapon.group.rotation.set(0, motion ? Math.sin(quenchT * Math.PI * 2) * 0.28 : 0.18, -0.18);
        weapon.group.scale.setScalar(1.04 + (quenchActive ? Math.sin(quenchT * Math.PI) * 0.14 : 0.06));
      } else {
        const bounce = strikeActive && motion ? Math.sin(clamp01((ageSec - 0.16) / 0.24) * Math.PI) * 0.055 : 0;
        weapon.group.position.set(0.08 + shakeX, 1.125 + bounce, 0.25);
        weapon.group.rotation.set(0, 0, 0);
        weapon.group.scale.setScalar(1);
      }

      // 9. Quench double jade-gold halo shockwave rings & radiant crystal glow
      quenchRing.visible = quenchActive;
      quenchInnerRing.visible = quenchActive;
      quenchGlow.visible = quenchActive;
      if (quenchActive) {
        const radiusScale = 0.45 + ease(quenchT, 0, 1) * 1.65;
        quenchRing.scale.setScalar(radiusScale);
        quenchRing.position.y = 1.05 + quenchT * 0.36;
        quenchMat.opacity = Math.max(0.14, (1 - quenchT * 0.85) * 0.94);
        quenchMat.color.setHex(0x6ff5c8).lerp(accentColor.setHex(0xffe478), quenchT * 0.55);

        const innerScale = 0.35 + ease(quenchT, 0, 0.9) * 1.35;
        quenchInnerRing.scale.setScalar(innerScale);
        quenchInnerRing.position.y = 1.14 + quenchT * 0.48;
        quenchInnerMat.opacity = Math.max(0.1, (1 - quenchT * 0.9) * 0.86);

        quenchGlow.scale.setScalar(0.75 + Math.sin(quenchT * Math.PI) * 0.72);
      }

      // 10. Trophy rack displays forged masterwork relics (up to 5 slots)
      const shownTrophies = Math.min(rack.trophies.length, state.forgedCount);
      rack.trophies.forEach((trophy, idx) => {
        trophy.visible = idx < shownTrophies;
        if (trophy.visible) {
          trophy.rotation.y = motion ? Math.sin(time * 1.8 + idx) * 0.25 : 0.14;
        }
      });

      // 11. Instanced luminous sparks (ambient rising hearth embers + strike/quench burst shower)
      baseColor.setHex(quenchActive ? 0x92ffe0 : 0xffe080);
      sparkMat.color.copy(baseColor);
      for (let i = 0; i < sparkCount; i++) {
        const burstParticle = i < Math.floor(sparkCount / 2) && (strikeActive || quenchActive);
        if (burstParticle) {
          const bt = quenchActive ? quenchT : clamp01((ageSec - 0.12) / 0.36);
          const angle = (i / Math.max(1, Math.floor(sparkCount / 2))) * Math.PI * 2 + seenSeq * 0.7;
          const dist = 0.18 + bt * (quenchActive ? 1.55 : 0.92);
          dummy.position.set(
            0.06 + Math.cos(angle) * dist,
            1.16 + Math.sin(bt * Math.PI) * (quenchActive ? 0.95 : 0.52) + bt * 0.38,
            0.25 + Math.sin(angle) * dist * 0.42,
          );
          const size = (1 - bt * 0.72) * (quenchActive ? 1.32 : 1.0);
          dummy.scale.setScalar(Math.max(0.001, size));
        } else {
          const phase = motion ? (time * (0.36 + (i % 5) * 0.075) + i * 0.23) % 1 : (i * 0.23) % 1;
          const spread = ((i % 7) - 3) * 0.24;
          dummy.position.set(
            spread + Math.sin(phase * 6 + i) * 0.14,
            0.96 + phase * (1.42 + heatNorm * 0.78),
            -1.58 + (i % 3) * 0.32,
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
