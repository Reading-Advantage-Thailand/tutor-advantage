import * as T from "three";
import type { WorldFactory } from "../types";
import { makeRuneCaster, makeRuneGolem } from "./runeFigures";
import { makeRuneRoom } from "./runeRoom";
import { makeRuneFx } from "./runeFx";
import {
  RUNE_CASTER,
  RUNE_VIEW,
  runeBattleFrame,
  runeFrameState,
  runeArmorLoss,
  runePadPoint,
  runeViewSpan,
  type RuneVisualState,
} from "./runeLayout";
export type { RuneVisualState } from "./runeLayout";

const build: WorldFactory<RuneVisualState> = ({ low, motion }) => {
  const scene = new T.Scene();
  scene.background = new T.Color(0x202137);
  const camera = new T.OrthographicCamera(-3.175, 3.175, 1.825, -1.825, 0.1, 72);
  camera.position.set(0, RUNE_VIEW.targetY + Math.tan(RUNE_VIEW.pitch) * 36, 36);
  camera.lookAt(0, RUNE_VIEW.targetY, 0);
  camera.updateMatrixWorld();
  const sky = new T.HemisphereLight(0xd2ddff, 0x9482a2, 1.56);
  const key = new T.DirectionalLight(0xffe4c3, 2.23);
  key.position.set(-4, 6, 6);
  const rim = new T.DirectionalLight(0x8df4fb, 1.64);
  rim.position.set(4, 5, -3);
  const b = makeRuneGolem(),
    c = makeRuneCaster(),
    fx = makeRuneFx(low, motion);
  scene.add(sky, key, rim, makeRuneRoom(low), b.root, c.root, fx.root);
  let observedId = -1,
    observedAge = -1,
    receivedFrame = 0;
  return {
    scene,
    camera,
    resize(w, h) {
      const ratio = w / Math.max(1, h),
        span = runeViewSpan(w, h);
      camera.left = (-span * ratio) / 2;
      camera.right = (span * ratio) / 2;
      camera.top = span / 2;
      camera.bottom = -span / 2;
      camera.updateProjectionMatrix();
    },
    update(state, { time }) {
      const id = state.event?.id ?? -1,
        age = state.event?.ageMs ?? -1;
      if (id !== observedId || age !== observedAge) {
        observedId = id;
        observedAge = age;
        receivedFrame = time;
      }
      const s = runeFrameState(state, motion ? Math.max(0, (time - receivedFrame) * 1000) : 0);
      const f = runeBattleFrame(s, motion),
        loss = runeArmorLoss(f.hp);
      // Raising the actual casting arm before a guard turn gives the child as long as needed to read.
      const breath = motion && !s.event ? 0.02 * Math.sin(time * 2.1) : 0;
      b.upper.position.set(
        0.15 * f.recoil + 0.15 * f.collapse,
        breath + 0.055 * f.recoil - 0.555 * f.collapse,
        -0.09 * f.recoil,
      );
      b.upper.rotation.z = -0.055 * f.recoil - 0.17 * f.collapse;
      b.head.position.set(0.12 * f.collapse, 1.92 - 0.26 * f.collapse, 0.023 + 0.105 * f.collapse);
      b.head.rotation.set(
        0.12 * f.recoil + 0.56 * f.collapse,
        -0.14 + 0.13 * f.recoil,
        0.037 * f.charge - 0.23 * f.collapse,
      );
      const blink = motion ? 1 - 0.84 * Math.max(0, 1 - Math.abs((time % 3.65) - 2.87) / 0.095) : 1;
      const eyeScale = (f.collapse > 0.7 ? 0.16 : 1) * (1 + 0.24 * f.recoil) * blink;
      b.eyes.scale.y = eyeScale;
      b.eyes.position.y = 0.13 * (1 - eyeScale);
      b.brows.rotation.z = -0.038 * f.charge;
      b.brows.position.y = -0.03 * f.charge + 0.026 * f.recoil;
      b.arms[0].rotation.z = -0.06 - 1.1 * f.charge - 0.14 * f.recoil - 0.24 * f.collapse;
      b.arms[1].rotation.z = 0.11 + 0.16 * f.charge + 0.34 * f.recoil + 0.43 * f.collapse;
      b.arms[0].position.y = 1.56 + 0.04 * f.charge - 0.075 * f.collapse;
      b.arms[1].position.y = 1.56 - 0.15 * f.collapse;
      b.core.scale.setScalar(
        (1 + 0.32 * f.recoil + (motion && !s.event ? 0.035 * Math.sin(time * 2.7) : 0)) * (1 - 0.67 * f.collapse),
      );
      b.core.material.color.setHex(f.collapse > 0.8 ? 0x82929b : f.recoil > 0.14 ? 0xffedc7 : 0xffffff);
      for (let i = 0; i < 3; i++) {
        b.plates[i].visible = i >= loss;
        b.cracks[i].visible = i < loss;
        b.rubble[i].visible = i < loss;
      }
      const damage = f.casterHit;
      c.body.rotation.z = (motion ? -0.11 : -0.045) * damage;
      c.body.position.set(-0.075 * damage, 0, 0);
      c.hearts.forEach((h, i) => (h.visible = i < f.hearts));
      c.pads.forEach((p, i) => {
        const target = runePadPoint(i, s.columns),
          active = f.activePad === i;
        p.visible = i < s.columns;
        const lift = active ? 0.091 : 0;
        p.position.set(
          target.x - RUNE_CASTER.x,
          target.y - RUNE_CASTER.y + lift + (motion && active && !s.event ? 0.016 * Math.sin(time * 3.6) : 0),
          target.z - RUNE_CASTER.z,
        );
        p.rotation.y = (i === 0 ? -0.17 : 0.17) + (active && motion ? 0.15 * Math.sin(time * 2.8) : 0);
        p.scale.setScalar((active ? 1.19 : 1) * (f.hearts === 0 ? 0.68 : 1));
      });
      fx.update(f, s.columns, time);
    },
  };
};
export default build;
