"use client";

import { BookOpen, Diamond } from "lucide-react";
import { memo, useState, type CSSProperties } from "react";
import { asset } from "../ui";
import type { WizardState } from "./model";
import styles from "./wizard.module.css";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const choiceOffset = (travel: number) => 23.6 - 11 * clamp((travel - .9) / 1.27);
const group = [0, 1, 2, 3, 4];
const stones = [-1, 0, 1];
const scenery = [0, 1, 2];
const GAME = "wizard-vs-zombie";

// A five-column sheet baked from the playable rigs keeps the 2D fallback WebGL-free.
const Sprite = memo(function Sprite({ frame, still, zombie = false }: { frame: number; still: number; zombie?: boolean }) {
  const [failures, setFailures] = useState(0);
  if (failures > 1) return <span aria-hidden="true">{zombie ? "🧟" : "🧙"}</span>;
  if (failures) return <img src={asset(GAME, zombie ? "secondary" : "actor")} alt="" draggable={false} onError={() => setFailures(2)} />;
  return <span className={styles.frameWindow} style={{
    "--frame-x": -(frame % 5) * 100 + "%", "--frame-y": -Math.floor(frame / 5) * 100 + "%",
    "--still-x": -(still % 5) * 100 + "%", "--still-y": -Math.floor(still / 5) * 100 + "%",
  } as CSSProperties}>
    <img src={asset(GAME, "runner-poses")} alt="" draggable={false} onError={() => setFailures(1)} />
  </span>;
});

const Skyline = memo(function Skyline() {
  return <>{scenery.map((i) => <span key={i} className={styles.skylineStrip}>
    <i /><b /><i /><b /><i />
  </span>)}</>;
});

export function FlatRunnerScene({ state }: { state: WizardState }) {
  const { phase, outcome, worldDistance: distance, obstacle } = state;
  const age = state.elapsedMs - state.startedAtMs;
  const progress = Number.isFinite(state.transitionAtMs) ? clamp(age / Math.max(1, state.transitionAtMs - state.startedAtMs)) : 0;
  const ending = phase === "finale" || (phase === "finished" && state.endReason === "complete" && !state.practice);
  const cast = ending ? (phase === "finished" ? 1 : progress) : 0;
  const feedback = phase === "feedback" || (phase === "finished" && state.endReason === "caught");
  const beat = feedback ? clamp(age / 700) : 0;
  const right = outcome === "correct";
  const moving = phase !== "finished" && (!ending || cast < .24);
  const gap = feedback ? state.previousGap + (state.gap - state.previousGap) * clamp(beat * 1.6) : state.gap;
  const poseGap = feedback && beat < .35 ? state.previousGap : state.gap;
  const obstaclePoseX = phase === "approach" ? 86 : feedback && beat > .65 ? 20 : 62;
  const feedbackStart = 43 + choiceOffset(state.distanceAtStart - state.encounterDistance);
  const slide = beat * beat * (3 - 2 * beat);
  const obstacleX = phase === "approach" ? 94 - 27.4 * progress : feedback ? feedbackStart + (3 - feedbackStart) * slide :
    43 + choiceOffset(distance - state.encounterDistance);
  const advance = moving ? distance + (ending ? .42 * clamp(cast / .24) : 0) : 0;
  const heroX = 43 + (ending ? 4 * clamp(cast / .24) : 0);
  const chaseX = heroX - 5.4 - gap * 8.0;
  const heroJump = right && feedback ? Math.sin(beat * Math.PI) * (obstacle === "bridge" ? -12 : -5) : 0;
  const stride = Math.abs(Math.sin(advance * 11));
  const contact = !right && feedback ? Math.sin(beat * Math.PI) * 22 : 0;
  const settled = phase === "finished" && !state.practice && state.elapsedMs >= (state.outroEndsAtMs ?? 0);
  const celebrating = ending && cast >= .87;
  let heroFrame = Math.floor(advance * 1.75 * 8) % 8;
  if (celebrating) heroFrame = 11;
  else if (settled) heroFrame = 10;
  else if (ending && cast > .24) heroFrame = 8;
  else if (feedback && beat < .8) heroFrame = right ? 8 : 9;

  return <div className={styles.flat} data-flat-runner data-phase={phase} data-kind={obstacle}
    data-good={right} data-stumbling={feedback && !right && !settled} data-tableau={settled || undefined} style={{
      "--far-x": `${-(distance * 4.5) % 260}px`, "--near-x": `${-(distance * 12) % 186}px`,
      "--road-x": `${-(distance * 82) % 48}px`, "--stride": `${-stride * 2}px`,
      "--arch-x": `${-(distance * 82) % 108}px`,
      "--obstacle-pose": `${obstaclePoseX}%`,
    } as CSSProperties}>
    <div className={styles.moon} />
    <div className={styles.skyline}><Skyline /></div>
    <div className={styles.nearTrees}><Skyline /></div>
    <div className={styles.road} data-gap={obstacle === "bridge" && !ending && phase !== "finished" || undefined}
      style={{ "--cut-left": `${obstacleX - 9.5}%`, "--cut-right": `${obstacleX + 9.5}%` } as CSSProperties} />
    {!ending && !settled && (phase !== "finished" || state.endReason === "caught") && <div className={styles.obstacle} style={{ left: `${obstacleX}%` }}>
      {obstacle === "bridge" ? <div className={styles.bridge}>
        {stones.map((i) => {
          const rise = right && feedback ? clamp(beat * 3.1 - (i + 1) * .26) : 0;
          const sink = feedback && !right ? Math.sin(beat * Math.PI) * 8 : 0;
          return <i key={i} style={{ "--rise": `${(1 - rise) * (9 + (i + 1) * 2) + sink}px`,
            "--tip": `${(1 - rise) * (i - 1) * 5}deg` } as CSSProperties} />;
        })}
      </div> : obstacle === "cart" ? <div className={styles.cart} style={{ translate: `0 ${right && feedback ? -Math.sin(beat * Math.PI) * 120 : 0}%` }}>
        <i /><b /><b />
      </div> : <div className={styles.vines} style={{ scale: `1 ${right && feedback ? 1 - .9 * Math.sin(beat * Math.PI) : 1}` }}><i /><i /><i /></div>}
    </div>}
    {group.map((i) => {
      if (settled) return null;
      if (i > Math.min(4, Math.floor(distance / 1.2)) && !ending) return null;
      const vanish = ending ? clamp((cast - .53 - i * .043) / .15) : 0;
      const entry = clamp((distance - i * 1.2) / .75);
      return <div key={i} className={styles.walker} data-front={i === 0} data-cleared={vanish > .45} style={{
        left: `${chaseX - i * 5.0 - (i ? (1 - entry) * 20 : 0) - vanish * 13}%`,
        "--walker-pose": `${43 - 5.4 - poseGap * 8 - i * 5}%`,
        "--depth": `${(i % 3) * -5}px`, "--hop": `${-(Math.abs(Math.sin(advance * 9 + i)) * 2.4 + Math.sin(vanish * Math.PI) * 15)}px`,
        "--figure-scale": Math.max(0, (1 - i * .046) * (1 - vanish)), opacity: 1 - vanish, zIndex: 10 - i,
      } as CSSProperties}><Sprite zombie frame={12 + i % 2 * 4 + (Math.floor(advance * 5) + i) % 4} still={12 + i % 2 * 4} /></div>;
    })}
    <div className={styles.hero} style={{ left: `${heroX}%`, "--jump": `${heroJump}px`, "--lean": `${contact - (moving ? 3 : 0)}deg`,
      "--facing": cast > .31 && !celebrating ? -1 : 1 } as CSSProperties}>
      <Sprite frame={heroFrame} still={heroFrame < 8 ? 1 : heroFrame} />
    </div>
    {feedback && right && <span className={styles.flyingRune} style={{
      left: `${obstacleX + (7 - obstacleX) * beat}%`, top: `${59 - beat * 60}%`, opacity: Math.sin(beat * Math.PI),
    }}><Diamond /></span>}
    {ending && cast > .20 && !celebrating && <div className={styles.spellBook} style={{ left: `${heroX - 7}%` }}>
      <BookOpen aria-hidden="true" />
      {Array.from({ length: state.runes }, (_, i) => {
        const angle = i / Math.max(1, state.runes) * Math.PI * 2;
        const radius = 16 + 6 * clamp((cast - .3) * 4);
        return <i key={i} style={{ left: `calc(50% + ${Math.cos(angle) * radius}px)`,
          top: `calc(50% + ${Math.sin(angle) * radius}px)`, opacity: clamp((cast - .31 - i * .01) * 9) * (1 - clamp((cast - .57) * 5)) }} />;
      })}
    </div>}
    {ending && cast >= .52 && cast < .86 && <div className={styles.blast} style={{
      left: `${heroX - 8 - clamp((cast - .52) / .28) * 48}%`, opacity: 1 - clamp((cast - .76) * 10),
    }} />}
    {ending && cast >= .76 && <i className={styles.lostHat} style={{
      translate: `0 ${-Math.sin(clamp((cast - .76) / .20) * Math.PI) * 35}px`,
      rotate: `${-22 + 215 * clamp((cast - .76) / .20)}deg`,
    }} />}
  </div>;
}
