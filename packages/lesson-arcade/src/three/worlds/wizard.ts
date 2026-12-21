import * as THREE from "three";
import {
  WIZARD_APPROACH_MS,
  WIZARD_FEEDBACK_MS,
  WIZARD_FINALE_MS,
  type WizardState,
} from "../../wizard-vs-zombie/model";
import type { WorldFactory } from "../types";
import { bindZombieFigure, createWizardFigure, createZombieFigure, WIZARD_STRIDE_HZ } from "./wizardCharacters";
import { createCrossings, createSpellBook, createZombieCap } from "./wizardCrossings";
import { createWizardMagic } from "./wizardMagic";
import { createRunnerStage } from "./wizardSanctuary";

const clamp = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const WALK_RIGHT = 1.17;
const GROUND_RATIO = 0.34;

function ink(color: number) {
  return new THREE.MeshBasicMaterial({ color });
}
function shadow(size: number, material: THREE.Material) {
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), material);
  shade.scale.set(size, 1, size * 0.62);
  return shade;
}

function makeGlyph(i: number) {
  const symbol = new THREE.Group();
  // Alternate the shapes so that even a two-word spell has two distinct glyphs.
  const outlines = [
    [
      [-0.6, -0.5],
      [0, 0.72],
      [0.6, -0.5],
      [-0.6, -0.5],
    ],
    [
      [0, 0.7],
      [0.55, 0],
      [0, -0.7],
      [-0.55, 0],
      [0, 0.7],
    ],
    [
      [-0.6, 0.34],
      [0.52, 0.34],
      [-0.49, -0.44],
      [0.55, -0.44],
    ],
  ];
  const shape = outlines[i % 3];
  const points = shape.map(([x, y]) => new THREE.Vector3(x, y, 0));
  const material = ink(i % 2 === 0 ? 0xffde82 : 0x9cffe9);
  const meshes = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.084, 0.084, 1, 5),
    material,
    points.length - 1,
  );
  const up = new THREE.Vector3(0, 1, 0);
  for (let j = 1; j < points.length; j++) {
    const d = points[j].clone().sub(points[j - 1]);
    const m = new THREE.Matrix4().compose(
      points[j].clone().lerp(points[j - 1], 0.5),
      new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()),
      new THREE.Vector3(1, d.length() + 0.06, 1),
    );
    meshes.setMatrixAt(j - 1, m);
  }
  symbol.add(meshes);
  return symbol;
}

const build: WorldFactory<WizardState> = ({ low, motion }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x63778f);
  const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 60);
  camera.position.set(0, 2.34, 13);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const daylight = new THREE.HemisphereLight(0xffeee3, 0xaaa4ac, 1.6);
  const sun = new THREE.DirectionalLight(0xffdfaf, 2.2);
  sun.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight(0xadcdff, 1.6);
  rim.position.set(3, 4, -3);
  const stage = createRunnerStage(low);
  const crossing = createCrossings(low);
  crossing.group.name = "wizard-obstacle";
  scene.add(daylight, sun, rim, stage.group, crossing.group);

  const wizard = createWizardFigure(low);
  const hero = wizard.group;
  hero.name = "wizard-hero";
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x483d55,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const heroShadow = shadow(0.3, shadowMaterial);
  scene.add(hero, heroShadow);
  const bases = [createZombieFigure(low, 0), createZombieFigure(low, 1)];
  const count = low ? 3 : 5;
  const walkers = Array.from({ length: count }, (_, i) => {
    const character = i === count - 1 ? 1 : i % 2;
    const actor = i < 2 ? bases[i] : bindZombieFigure(bases[character].group.clone(), character);
    actor.group.name = "wizard-zombie-" + i;
    const shade = shadow(0.245, shadowMaterial);
    scene.add(actor.group, shade);
    return {
      actor,
      shade,
      arms: actor.group.getObjectsByProperty("name", "zombie-arm"),
      cap: actor.group.getObjectByName("zombie-courier-cap"),
    };
  });

  const book = createSpellBook();
  book.group.name = "wizard-spell-book";
  const reward = makeGlyph(0);
  reward.name = "wizard-earned-rune";
  const glyphs = Array.from({ length: 10 }, (_, i) => makeGlyph(i));
  const cap = createZombieCap();
  cap.name = "wizard-last-hat";
  const magic = createWizardMagic(low);
  const blast = new THREE.Group();
  blast.name = "wizard-final-wave";
  const rings = [0xc2fff2, 0x50d9c9, 0xffda8a].map((color, i) => {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.032 - i * 0.005, 5, low ? 32 : 52), material);
    ring.rotation.y = -0.94;
    blast.add(ring);
    return ring;
  });
  const flecks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.048), ink(0xffedac), low ? 9 : 17);
  flecks.frustumCulled = false;
  scene.add(book.group, reward, cap, blast, flecks, magic.group, ...glyphs);

  const wandTarget = new THREE.Vector3();
  const crystal = new THREE.Vector3();
  const particleMatrix = new THREE.Matrix4();
  let spanX = 5.1,
    spanY = 4;
  function frameHero(closeUp: number, heroX: number) {
    const aspect = spanX / spanY;
    // Compose the actual stage above the score sheet. Both the tip and the
    // feet must fit a short teacher stage as well as the tall phone canvas.
    const portraitHeight = Math.max(2.04, 1.95 / aspect);
    const height = mix(spanY, portraitHeight, closeUp);
    const width = height * aspect;
    const center = (heroX + .085) * closeUp;
    const footRoom = mix(GROUND_RATIO, .136, closeUp);
    camera.left = center - width / 2;
    camera.right = center + width / 2;
    camera.top = (1 - footRoom) * height;
    camera.bottom = -footRoom * height;
    camera.updateProjectionMatrix();
  }
  function resize(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    // Preserve enough horizontal room to see all three protagonists of a question:
    // the leading zombie, the wizard and the obstacle. A wide display reveals scenery.
    spanX = Math.max(5.1, 3.3 * aspect);
    spanY = spanX / aspect;
    frameHero(0, 0);
    stage.resize(width, height, spanX, spanY, GROUND_RATIO);
  }

  function update(state: WizardState, frame: { time: number }) {
    const terminal = state.phase === "finished";
    const caught = terminal && state.endReason === "caught";
    const timeUp = terminal && state.endReason === "time";
    const final = state.phase === "finale" || (terminal && state.endReason === "complete" && !state.practice);
    const finaleProgress = final
      ? terminal
        ? 1
        : clamp((state.elapsedMs - state.startedAtMs) / WIZARD_FINALE_MS)
      : 0;
    const feedback = state.phase === "feedback" || caught;
    const feedbackProgress = feedback ? clamp((state.elapsedMs - state.startedAtMs) / WIZARD_FEEDBACK_MS) : 0;
    const correct = state.outcome === "correct";
    const celebration = motion ? smooth(finaleProgress, .77, .975) : Number(finaleProgress >= .85);
    const loss = terminal && !final && !state.practice;
    const cutToResult = state.endReason === "closed" || state.endReason === "empty";
    const lossPortrait = loss ? (cutToResult ? 1 : smooth(state.elapsedMs - state.startedAtMs, 270, 700)) : 0;
    const closeUp = final ? celebration : motion ? lossPortrait : Number(lossPortrait >= .8);
    const runDistance = state.worldDistance;
    const travelClock = runDistance + (final ? 0.42 * smooth(finaleProgress, 0, 0.23) : 0);
    const strideTime = motion ? travelClock : 0;
    const slide = motion ? smooth(finaleProgress, 0.1, 0.26) : Number(finaleProgress >= 0.21);
    const heroX = -spanX * 0.07 + slide * Math.min(0.63, spanX * 0.09);
    frameHero(closeUp, heroX);
    // Even an untimed practice answer keeps the wizard's boots on the bank.
    const choiceSpace = (distance: number) =>
      mix(0.236, Math.max(0.126, 0.93 / spanX), clamp((distance - 0.9) / 1.27));
    let obstacleX: number;
    if (state.phase === "approach") {
      const approach = clamp((state.elapsedMs - state.startedAtMs) / WIZARD_APPROACH_MS);
      obstacleX = heroX + spanX * mix(0.51, 0.236, approach);
    } else if (feedback) {
      const start = heroX + spanX * choiceSpace(state.distanceAtStart - state.encounterDistance);
      const end = heroX - spanX * 0.4;
      obstacleX = mix(start, end, smooth(feedbackProgress, 0, 1));
      if (!motion) {
        obstacleX = start;
        if (feedbackProgress >= 0.29) obstacleX = heroX;
        if (feedbackProgress >= 0.74) obstacleX = end;
      }
    } else {
      obstacleX = heroX + spanX * choiceSpace(runDistance - state.encounterDistance);
    }
    crossing.group.visible = !final && !timeUp && !(terminal && !caught);
    crossing.update(state.obstacle, obstacleX, feedbackProgress, correct, feedback, motion, heroX - obstacleX);
    stage.update(
      motion ? travelClock * 1.75 : 0,
      obstacleX,
      crossing.group.visible && state.obstacle === "bridge",
    );

    const correctBridge = feedback && correct && state.obstacle === "bridge";
    const bounce = motion && correctBridge ? Math.sin(Math.PI * feedbackProgress) * 0.1 : 0;
    const stumble = feedback && !correct && motion ? Math.sin(Math.PI * feedbackProgress) : 0;
    const contact = feedback && !correct ? 1 - smooth(Math.abs(heroX - obstacleX), 0.28, 0.72) : 0;
    const footing = state.obstacle === "bridge" ? -contact * 0.19 : 0;
    const sidestep = state.obstacle === "bridge" ? 0 : contact * 0.50;
    const hop = motion && celebration > 0 ? Math.sin(Math.PI * smooth(celebration, .17, .71)) * .105 : 0;
    hero.position.set(heroX, 0.006 + bounce + footing + hop, sidestep);
    hero.scale.setScalar(1.15);
    const turn = motion ? smooth(finaleProgress, 0.2, 0.39) : Number(finaleProgress >= 0.27);
    const facing = mix(mix(WALK_RIGHT, -WALK_RIGHT, turn), .18, closeUp);
    hero.rotation.set(0, facing, caught ? mix(-.24, -.035, closeUp) : stumble * -.17 + hop * .42);
    const finaleCast = final && finaleProgress > 0.35;
    const targetHeight = state.obstacle === "cart" ? .35 + 1.38 * smooth(feedbackProgress, 0, .33)
      : state.obstacle === "bridge" ? -.22 + .23 * smooth(feedbackProgress, 0, .28) : .59 - .32 * feedbackProgress;
    wandTarget.set(finaleCast ? heroX - 2 : obstacleX, finaleCast ? .85 : targetHeight, .18);
    let action: Parameters<typeof wizard.pose>[0]["action"] = "run";
    let poseProgress = 0.55;
    if (terminal && !final) {
      action = caught ? "caught" : "idle";
    } else if (celebration > 0) {
      action = "celebrate";
      poseProgress = celebration;
    } else if (finaleCast) {
      action = "charged";
      poseProgress = clamp((finaleProgress - 0.35) / 0.45);
    } else if (feedback && !correct) {
      action = "wrong";
      poseProgress = feedbackProgress;
    } else if (feedback && feedbackProgress < 0.49) {
      action = "cast";
      poseProgress = feedbackProgress / 0.49;
    } else if (final && finaleProgress > 0.14) {
      action = "idle";
    }
    wizard.pose({ action, time: strideTime, motion, progress: poseProgress, aimAt: wandTarget });
    heroShadow.position.set(heroX, 0.008 + footing, sidestep);
    wizard.wandTip.getWorldPosition(crystal);
    const scuff = contact > .2 && feedbackProgress < .68 ? smooth(feedbackProgress, .15, .68) : 0;
    magic.footsteps(wizard.soles, strideTime * WIZARD_STRIDE_HZ, scuff,
      motion && (action === "run" || action === "wrong" && scuff > 0));
    magic.victory(hero.position, crystal, celebration, frame.time, motion);

    const gap = feedback
      ? mix(state.previousGap, state.gap, motion ? smooth(feedbackProgress, 0, 0.59) : 1)
      : state.gap;
    const leadX = heroX - mix(0.33, Math.min(spanX * 0.264, 2.65), gap / 3);
    const finalLeadX = final ? mix(leadX, heroX - 0.78, smooth(finaleProgress, 0.05, 0.42))
      : caught ? mix(leadX, heroX - .76, closeUp) : leadX;
    const fittedSpacing = Math.min(spanX * 0.06, 0.48);
    const catchUp = motion && state.encounterId === 1 ? (1 - smooth(state.elapsedMs, 0, 650)) * 0.53 : 0;
    for (let i = 0; i < walkers.length; i++) {
      const { actor, shade, arms, cap: attachedCap } = walkers[i];
      const joined = motion
        ? smooth(runDistance, i * 0.54 - 0.18, i * 0.54 + 0.6)
        : Number(runDistance >= i * 0.54);
      const x = finalLeadX - i * fittedSpacing - (1 - joined) * 1.65 - catchUp;
      const depth = i === 0 ? 0.02 : -0.26 - (i % 2) * 0.28;
      const impactAt = 0.54 + (0.18 * i) / (walkers.length - 1);
      const gone = final && finaleProgress > impactAt;
      const dissolve = gone ? clamp((finaleProgress - impactAt) / 0.13) : 0;
      const group = actor.group;
      if (attachedCap) attachedCap.visible = !(i === walkers.length - 1 && final && finaleProgress >= 0.73);
      group.visible = shade.visible = (joined > 0 || i === 0) && dissolve < 1;
      const recoil = motion ? Math.sin(Math.PI * dissolve) : 0;
      if (!group.visible) continue;
      group.position.set(x - recoil * 0.32, recoil * 0.24, depth);
      group.rotation.set(0, WALK_RIGHT, recoil * 0.31);
      group.scale.setScalar((i === 0 ? 1.03 : 0.91) * (1 - dissolve));
      const step = (strideTime * 1.84 + i * 0.27) % 1;
      actor.pose({
        action: gone ? "dispel" : terminal && !final ? "idle" : "advance",
        time: strideTime + i,
        motion,
        progress: gone ? dissolve : step,
        charged: true,
      });
      if (gap <= 1 && !gone) {
        for (const arm of arms) arm.rotation.x -= 0.42 * (1 - gap / 2);
      }
      shade.position.set(group.position.x, 0.008, depth);
    }

    const open = final
      ? smooth(finaleProgress, 0.22, 0.45)
      : feedback && correct
        ? smooth(feedbackProgress, 0.25, 0.64)
        : 0;
    book.group.visible = final ? finaleProgress > 0.18 && celebration < .97 : feedback && correct && feedbackProgress > 0.21;
    book.group.position.set(heroX + (final ? -.64 : .33), final ? .99 : .81, .18);
    book.group.rotation.set(-.17, final ? -.36 : .28, final ? -.08 : .11);
    book.group.scale.setScalar(final ? (.43 + .47 * open) * (1 - celebration) : .37 + .2 * open);
    book.open(open);
    reward.visible = feedback && correct && feedbackProgress > .2 && feedbackProgress < .94;
    if (reward.visible) {
      const travel = motion ? smooth(feedbackProgress, .2, .92) : .73;
      reward.position.set(
        mix(obstacleX, book.group.position.x, travel),
        mix(0.38, book.group.position.y, travel) + Math.sin(Math.PI * travel) * 0.54,
        0.34,
      );
      reward.rotation.z = motion ? (1 - travel) * 0.65 : 0;
      reward.scale.setScalar(0.13);
    }
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i],
        arrive = smooth(finaleProgress, 0.29 + i * 0.009, 0.51 + i * 0.005);
      g.visible = final && i < state.runes && arrive > 0 && finaleProgress < 0.83;
      if (!g.visible) continue;
      const a = (i * Math.PI * 2) / Math.max(1, state.runes) + (motion ? finaleProgress * 0.55 : 0);
      const ringScale = motion ? arrive * (1 - smooth(finaleProgress, 0.65, 0.83)) : 1;
      g.position.set(
        book.group.position.x + 0.69 * Math.cos(a) * ringScale,
        book.group.position.y + 0.21 + 0.54 * Math.sin(a) * ringScale,
        0.38,
      );
      g.scale.setScalar(0.108 * ringScale);
      g.rotation.z = a - Math.PI / 2;
    }
    const surge = clamp((finaleProgress - 0.52) / 0.32);
    blast.visible = final && surge > 0 && surge < 1;
    if (blast.visible) {
      blast.position.set(mix(heroX - 0.32, finalLeadX - (walkers.length + 1) * fittedSpacing, surge), 0.68, 0.22);
      const spread = motion ? 0.34 + 1.72 * smooth(surge, 0, 1) : 1.25;
      blast.scale.setScalar(spread);
      rings.forEach((ring, i) => {
        ring.position.x = i * 0.12;
        ring.scale.setScalar(1 - i * 0.13);
        ring.material.opacity = 0.89 * (1 - surge * 0.64);
      });
    }
    const castProgress = blast.visible ? .18 + .35 * surge : feedback && correct ? feedbackProgress : -1;
    magic.spell(crystal, blast.visible ? blast.position : wandTarget, castProgress, motion, blast.visible);
    flecks.visible = blast.visible || reward.visible;
    if (flecks.visible) {
      const origin = blast.visible ? blast.position : reward.position;
      const size = blast.visible ? 0.95 : 0.42;
      for (let i = 0; i < flecks.count; i++) {
        const a = i * 2.39996;
        const drift = motion ? (i * 0.153 + (blast.visible ? surge : feedbackProgress) * 1.4) % 1 : 0.52;
        particleMatrix
          .makeScale(0.59, 1.15, 0.6)
          .setPosition(
            origin.x + Math.cos(a) * size * drift,
            origin.y + Math.sin(a) * size * drift,
            0.32 + (i % 3) * 0.055,
          );
        flecks.setMatrixAt(i, particleMatrix);
      }
      flecks.instanceMatrix.needsUpdate = true;
    }
    cap.visible = final && finaleProgress >= 0.73;
    if (cap.visible) {
      const toss = clamp((finaleProgress - 0.73) / 0.23);
      const hatStart = finalLeadX - (walkers.length - 1) * fittedSpacing;
      cap.position.set(
        hatStart + (motion ? toss : 0.85) * 0.45,
        motion ? 0.026 + (1 - toss) * 0.69 + Math.sin(Math.PI * toss) * 0.75 : 0.026,
        0.15,
      );
      cap.rotation.set(0.12, motion ? toss * 4.8 : 0.8, motion ? toss * Math.PI * 2 + 0.1 : 0.1);
      cap.scale.setScalar(1.18);
    }
  }
  return { scene, camera, resize, update };
};

export default build;
