"use client";

import type { CSSProperties } from "react";
import { asset } from "../ui";
import {
  FORGE_HEAT_MAX,
  FORGE_HEAT_MIN,
  forgeCurrentRelic,
  forgePassage,
  forgeStage,
  type ForgeStage,
  type ForgeState,
} from "./model";
import styles from "./styles.module.css";

const GAME = "rune-forge-chamber";

function StageWorkpiece({ stage }: { stage: ForgeStage }) {
  if (stage === 3) {
    return (
      <img
        className={styles.flatRelic}
        src={asset(GAME, "relic")}
        alt=""
        draggable={false}
      />
    );
  }

  if (stage === 0) {
    // Stage 0: Raw dark-iron ingot (tight viewBox so bottom sits flush on anvil face)
    return (
      <svg className={styles.flatIngot} viewBox="8 9 104 30" aria-hidden="true">
        <polygon points="16,36 28,12 92,12 104,36" fill="#4f5968" stroke="#22262e" strokeWidth="3" />
        <polygon points="28,12 92,12 84,22 36,22" fill="#7c8799" />
      </svg>
    );
  }

  if (stage === 1) {
    // Stage 1: Glowing molten orange-gold blank (tight viewBox so bottom sits flush on anvil face)
    return (
      <svg className={styles.flatIngot} viewBox="4 11 132 26" aria-hidden="true">
        <defs>
          <linearGradient id="forge-molten-blank" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ef5c24" />
            <stop offset="50%" stopColor="#ffcf61" />
            <stop offset="100%" stopColor="#f57c29" />
          </linearGradient>
        </defs>
        <polygon
          points="10,34 26,14 114,14 130,34"
          fill="url(#forge-molten-blank)"
          stroke="#592213"
          strokeWidth="3"
        />
        <rect x="34" y="19" width="72" height="8" rx="4" fill="#fff4bd" opacity="0.82" />
      </svg>
    );
  }

  // Stage 2: Tempered rune-etched blade with golden guard
  return (
    <svg className={styles.flatIngot} viewBox="6 7 156 40" aria-hidden="true">
      <rect x="10" y="22" width="26" height="10" rx="3" fill="#593a27" stroke="#231918" strokeWidth="2.5" />
      <rect x="34" y="10" width="11" height="34" rx="4" fill="#e5b94c" stroke="#473016" strokeWidth="2.5" />
      <polygon
        points="45,18 134,15 158,27 134,39 45,36"
        fill="#a3becf"
        stroke="#273440"
        strokeWidth="2.5"
      />
      <line x1="56" y1="27" x2="132" y2="27" stroke="#63f2be" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function ForgeFlatScene({ state }: { state: ForgeState }) {
  const passage = forgePassage(state);
  const wordCount = passage?.words.length ?? 0;
  const stage = forgeStage(state.position, wordCount, state.phase);
  const heatNorm = Math.max(
    0,
    Math.min(1, (state.heat - FORGE_HEAT_MIN) / (FORGE_HEAT_MAX - FORGE_HEAT_MIN)),
  );
  const notice = state.notice;
  const noticeKey = notice ? `${notice.kind}-${notice.seq}` : "idle";
  const strike = notice?.kind === "strike";
  const wrong = notice?.kind === "wrong";
  const quench = state.phase === "quench";
  const trophyCount = Math.min(5, state.forgedRelics.length);
  const extraTrophies = Math.max(0, state.forgedRelics.length - 5);
  const currentRelic = forgeCurrentRelic(state.sentence);

  return (
    <div
      className={styles.flatScene}
      aria-hidden="true"
      data-forge-flat=""
      data-stage={stage}
      data-phase={state.phase}
      data-relic={currentRelic.kind}
      data-notice={notice?.kind ?? undefined}
      style={
        {
          "--heat": heatNorm.toFixed(3),
          "--rune-slot": notice?.slot ?? 1,
        } as CSSProperties
      }
    >
      <picture className={styles.flatBackdrop}>
        <source media="(min-width: 700px) and (orientation: landscape)" srcSet={asset(GAME, "wide")} />
        <img alt="" draggable={false} src={asset(GAME, "portrait")} />
      </picture>

      {/* Dynamic hearth heat glow & jade rune circle overlay */}
      <div className={styles.flatHearthGlow} />
      <div className={styles.flatRuneRing} data-quench={quench || undefined} />

      {/* Forged Relic Trophy Rack */}
      {trophyCount > 0 && (
        <div className={styles.flatTrophyRack} data-testid="forge-flat-trophies">
          {Array.from({ length: trophyCount }, (_, index) => (
            <img
              key={index}
              className={styles.flatTrophyIcon}
              src={asset(GAME, "relic")}
              alt=""
              draggable={false}
            />
          ))}
          {extraTrophies > 0 && <span className={styles.flatTrophyExtra}>+{extraTrophies}</span>}
        </div>
      )}

      {/* Center dais actors: Apprentice (left), Anvil + Evolving Weapon (center), Ember Spirit (right) */}
      <div className={styles.flatArena}>
        <div
          key={strike || quench ? `actor-${noticeKey}` : "actor-rest"}
          className={styles.flatActor}
          data-swing={strike || undefined}
          data-celebrate={quench || undefined}
          data-wrong={wrong || undefined}
        >
          <img src={asset(GAME, "actor")} alt="" draggable={false} />
        </div>

        <div
          key={wrong ? `anvil-${noticeKey}` : "anvil-steady"}
          className={styles.flatAnvilRig}
          data-shake={wrong || undefined}
        >
          <div className={styles.flatWorkpiece} data-stage={stage} data-quench={quench || undefined}>
            <StageWorkpiece stage={stage} />
          </div>
          <img className={styles.flatAnvil} src={asset(GAME, "anvil")} alt="" draggable={false} />
          {quench && <span key={`wave-${noticeKey}`} className={styles.flatQuenchWave} />}
          {wrong && <span key={`cool-${noticeKey}`} className={styles.flatCoolPuff} />}
          {(strike || quench) && notice && (
            <span key={`arc-${noticeKey}`} className={styles.flatRuneArc} />
          )}
        </div>

        <div
          key={strike || quench ? `ember-${noticeKey}` : "ember-rest"}
          className={styles.flatEmber}
          data-stoke={strike || undefined}
          data-celebrate={quench || undefined}
          data-wrong={wrong || undefined}
        >
          <img src={asset(GAME, "ember")} alt="" draggable={false} />
        </div>
      </div>
    </div>
  );
}

export default ForgeFlatScene;
