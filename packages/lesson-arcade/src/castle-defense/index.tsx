"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Castle, Check, Clock3, Flag, Hammer, Hourglass, Shield, Swords } from "lucide-react";
import type { ArcadeGameProps, ArcadeItem } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { GraphicsMenu, Prompt, Scene } from "../ui";
import { CastleFlatBattle } from "./CastleFlatBattle";
import {
  CASTLE_MAX_HP, LANES, MAX_TOWER_LEVEL, castlePassage, castleResult, castleThreatLane,
  prepareCastle, reduceCastle, type CastleAction, type CastleState, type Lane,
} from "./model";
import styles from "./styles.module.css";

const loadCastleWorld = () => import("../three/worlds/castle");
const LANE_NAME: Record<Lane, string> = { west: "ซ้าย", east: "ขวา" };
const PRACTICE_ITEMS: readonly ArcadeItem[] = [{ term: "We build", thaiTranslation: "พวกเราสร้าง" }];
const PRACTICE_AT = 4_100;
const noop = () => undefined;
const zero = () => 0;
const remainingSeconds = (ms: number) => Math.max(0, Math.ceil(ms / 1_000));

function preparePractice() {
  const opening = prepareCastle(PRACTICE_ITEMS, 32, PRACTICE_AT);
  return opening.correctChoice
    ? reduceCastle(opening, { type: "word", choice: opening.correctChoice, at: PRACTICE_AT })
    : opening;
}

function Battlefield({ state }: { state: CastleState }) {
  return <ThreeStage load={loadCastleWorld} className={styles.map} role="img"
    aria-label="สนามรบมุมสูง ศัตรูข้ามสะพานด้านบน เดินลงมาหาปราสาทด้านล่าง ป้อมซ้ายและป้อมขวายิงเอง"
    state={{ elapsed: state.elapsed, enemies: state.enemies, shots: state.shots, towers: state.towers,
      wear: state.wear, phase: state.phase, bricks: state.position, siegeNotice: state.siegeNotice }} fallbackOnly>
    <CastleFlatBattle state={state} />
  </ThreeStage>;
}

type SessionProps = ArcadeGameProps & { sampleOnly?: boolean };
type Move = Omit<Extract<CastleAction, { type: "word" }>, "at"> | Omit<Extract<CastleAction, { type: "build" }>, "at">;

function CastleSession({ items, seed, durationMs, elapsedMs, ended, mode, getElapsedMs, audioEnabled,
  onComplete, onDemoComplete, onPracticeComplete, sampleOnly }: SessionProps) {
  const [practice, setPractice] = useState(!!sampleOnly || !!onPracticeComplete);
  const [state, setState] = useState(() => practice ? preparePractice() : prepareCastle(items, seed, elapsedMs, durationMs));
  const current = useRef(state);
  const completed = useRef(false);
  const demoCompleted = useRef(false);
  const demoUpgradeAt = useRef<number | null>(null);
  const demoImpactAt = useRef<number | null>(null);
  const keyboard = useRef(false);
  const board = useRef<HTMLDivElement>(null);
  const draft = useRef<HTMLDivElement>(null);
  const buildHintId = useId();
  const getTime = useRef(getElapsedMs);
  getTime.current = getElapsedMs;
  const { phase, sentence, position, choiceNotice } = state;
  const practiceFiring = practice && sentence > 0;
  const auto = mode === "tutorial";
  const passage = castlePassage(state);
  const guidedWord = (practice || auto) && phase === "words" ? state.correctChoice : null;
  const threat = castleThreatLane(state);
  const availableLane = !state.towers[threat].fortified ? threat : LANES.find((lane) => !state.towers[lane].fortified);
  const guidedLane = (auto || practice) && phase === "build" ? availableLane : null;
  const interactive = !ended && !auto && phase !== "ended" && !practiceFiring;

  const dispatch = useCallback((action: CastleAction) => {
    const next = reduceCastle(current.current, action);
    if (next !== current.current) {
      current.current = next;
      setState(next);
    }
  }, []);

  useEffect(() => {
    if (!practice && !ended) dispatch({ type: "tick", at: elapsedMs });
  }, [dispatch, elapsedMs, ended, practice]);

  useEffect(() => {
    if (practice || auto || completed.current || (!ended && phase !== "ended")) return;
    completed.current = true;
    const final = reduceCastle(current.current, { type: "tick", at: Math.min(durationMs, elapsedMs) });
    if (mode === "play") onComplete(castleResult(final, final.elapsed));
  }, [auto, durationMs, elapsedMs, ended, mode, onComplete, phase, practice]);

  // Show the actual tower shot after the practice upgrade, then start the scored clock.
  useEffect(() => {
    if (!practiceFiring || demoCompleted.current) return;
    const start = performance.now();
    const timer = window.setInterval(() => dispatch({ type: "tick", at: PRACTICE_AT + performance.now() - start }), 60);
    const finish = window.setTimeout(() => {
      demoCompleted.current = true;
      window.clearInterval(timer);
      if (sampleOnly) onDemoComplete?.();
      else {
        const lesson = prepareCastle(items, seed, 0, durationMs);
        current.current = lesson;
        setState(lesson);
        setPractice(false);
        onPracticeComplete?.();
      }
    }, 1_400);
    return () => { window.clearInterval(timer); window.clearTimeout(finish); };
  }, [dispatch, durationMs, items, onDemoComplete, onPracticeComplete, practiceFiring, sampleOnly, seed]);

  useEffect(() => {
    if (mode !== "teacher" || practice || demoCompleted.current || demoUpgradeAt.current === null) return;
    const upgradeAt = demoUpgradeAt.current;
    const shot = state.shots.find((candidate) => candidate.firedAt >= upgradeAt);
    if (shot && demoImpactAt.current === null) demoImpactAt.current = shot.impactAt;
    if (phase === "ended" || ended || (demoImpactAt.current !== null && state.elapsed >= demoImpactAt.current + 250)) {
      demoCompleted.current = true;
      onDemoComplete?.();
    }
  }, [ended, mode, onDemoComplete, phase, practice, state.elapsed, state.shots]);

  useEffect(() => {
    if (!auto || ended || practiceFiring || (!guidedWord && !guidedLane)) return;
    const timer = window.setTimeout(() => {
      const at = practice ? PRACTICE_AT : getTime.current();
      if (at >= durationMs) return;
      if (guidedWord) dispatch({ type: "word", choice: guidedWord, at });
      else if (guidedLane) dispatch({ type: "build", lane: guidedLane, sentence, at });
    }, practice ? 500 : 740);
    return () => window.clearTimeout(timer);
  }, [auto, dispatch, durationMs, ended, guidedLane, guidedWord, practice, practiceFiring, sentence]);

  useLayoutEffect(() => {
    if (draft.current) draft.current.scrollTop = draft.current.scrollHeight;
    if (keyboard.current && interactive) {
      board.current?.querySelector<HTMLButtonElement>("[data-castle-action]:not(:disabled)")?.focus({ preventScroll: true });
    }
  }, [interactive, phase, position, sentence]);

  const act = (move: Move, detail: number) => {
    const at = practice ? PRACTICE_AT : getTime.current();
    if (!interactive || at >= durationMs) return;
    keyboard.current = detail === 0;
    dispatch({ ...move, at });
    if (move.type === "build" && mode === "teacher" && !practice && current.current.choiceNotice?.kind === "build") {
      demoUpgradeAt.current ??= current.current.choiceNotice.at;
    }
  };

  if (!passage) return <Scene gameId="castle-defense" className={styles.scene} backdrop={false}>
    <p className={styles.empty}>บทเรียนนี้ยังไม่มีประโยคสำหรับป้องกันปราสาท</p>
  </Scene>;

  const timeLeft = state.orderEndsAt - state.elapsed;
  const fraction = Math.max(0, Math.min(1, timeLeft / Math.max(1, state.orderEndsAt - state.orderStartedAt)));
  const showWords = phase === "words" && !practiceFiring;
  const wrong = choiceNotice?.kind === "wrong";
  const titles = {
    words: practiceFiring ? "ดูป้อมยิงศัตรู" : "แตะคำเรียงประโยค",
    build: availableLane ? "เลือกป้อมที่จะอัปเกรด" : "ป้อมทั้งสองชาร์จเต็มแล้ว",
    ended: "จบรอบป้องกันปราสาท",
  };
  const gateNotice = state.siegeNotice;
  const recentGate = gateNotice && state.elapsed - gateNotice.at < 1_300;
  const forecast = state.enemies.length ? "ศัตรูอยู่ทาง" + LANE_NAME[threat] : "ศัตรูจะมาทาง" + LANE_NAME[threat];
  const fieldText = recentGate && gateNotice.kind === "breach" ? "กำแพงโดนโจมตี"
    : recentGate && gateNotice.kind === "blocked" ? "ป้อมกันศัตรูได้แล้ว" : forecast;
  const instruction = wrong ? "ลองเลือกคำถัดไปอีกครั้ง"
    : choiceNotice?.kind === "timeout" ? "หมดเวลา ลองประโยคใหม่นี้"
    : choiceNotice?.kind === "build" && choiceNotice.lane ? "อัปเกรดป้อม" + LANE_NAME[choiceNotice.lane] + "แล้ว"
    : null;

  return <Scene gameId="castle-defense" className={styles.scene} backdrop={false}>
    <div className={styles.board} ref={board} data-testid="castle-defense-v3" data-phase={phase}
      data-position={position} data-sentence={sentence} data-practice={practice || undefined}>
      <header className={styles.hud}>
        <div className={styles.defense}>
          <div className={styles.health}><Shield size={19} aria-hidden="true" /><span>กำแพง <b>{state.hp}/{CASTLE_MAX_HP}</b></span></div>
          <div className={styles.fieldLabel} aria-hidden={phase === "build"}><Flag size={13} aria-hidden="true" />{fieldText}</div>
        </div>
        <span className={styles.round}><Clock3 size={17} aria-hidden="true" />{practice ? "รอบฝึก" : <>รอบ {remainingSeconds(durationMs - state.elapsed)} วิ</>}</span>
        <GraphicsMenu />
      </header>
      <section className={styles.field}>
        <Battlefield state={state} />
      </section>
      <section className={styles.desk} aria-label="คำสั่งประจำรอบ">
        <div className={styles.deskHeader}>
          <h2>{titles[phase]}</h2>
          {showWords && !practice && <span className={styles.time} data-urgent={timeLeft <= 5_000 || undefined}
            aria-label={`เวลาเรียงประโยค ${remainingSeconds(timeLeft)} วินาที`} data-testid="castle-order-clock">
            <Hourglass size={15} aria-hidden="true" />{remainingSeconds(timeLeft)} วิ
          </span>}
        </div>
        {showWords ? <>
          <div className={styles.timeTrack} aria-hidden="true"><i style={{ "--remaining": practice ? 1 : fraction } as CSSProperties} /></div>
          <div className={styles.prompt}><Prompt item={passage.item} kind="sentence" audioEnabled={!practice && audioEnabled} /></div>
          <div className={styles.draftLine}>
            <div ref={draft} className={styles.draft} aria-label="คำที่เรียงแล้ว" lang="en">
              {passage.words.slice(0, position).map((word, index) => <span key={index}>{word}</span>)}
              <i aria-hidden="true" />
            </div>
            <span className={styles.count}>{position}/{passage.words.length}</span>
          </div>
          <div className={styles.choices} aria-label="คำให้เลือก">
            {state.choices.map(({ id, label }) => <button key={id} type="button" lang="en" disabled={!interactive} data-castle-action
              data-cue={guidedWord === id || undefined} data-error={wrong && choiceNotice.id === id || undefined}
              onClick={(event) => act({ type: "word", choice: id }, event.detail)}>{label}</button>)}
          </div>
        </> : phase === "build" || practiceFiring ? <>
          <div className={styles.finishedSentence} lang="en"><Check size={17} aria-hidden="true" />{passage.item.term}</div>
          <p id={buildHintId} className={styles.buildHint}><Flag size={16} aria-hidden="true" />{practiceFiring ? instruction : availableLane ? forecast : "พอป้อมยิงแล้ว แตะเพื่อชาร์จอีกครั้ง"}</p>
          <div className={styles.lanes} role="group" aria-label="เลือกป้อมประจำทางซ้ายหรือทางขวา" aria-describedby={buildHintId}>
            {LANES.map((lane) => {
              const tower = state.towers[lane];
              return <button key={lane} type="button" disabled={!interactive || tower.fortified}
                data-castle-action data-scene-target={"gate-" + lane} data-cue={guidedLane === lane || undefined}
                data-upgraded={practiceFiring && choiceNotice?.lane === lane || undefined}
                onClick={(event) => act({ type: "build", lane, sentence }, event.detail)}>
                <span><Castle size={18} aria-hidden="true" />ป้อม{LANE_NAME[lane]}</span>
                <small>{practiceFiring ? `ระดับ ${tower.level}` : tower.level < MAX_TOWER_LEVEL ? `ระดับ ${tower.level} → ${tower.level + 1}` : tower.fortified ? "ชาร์จเต็ม" : "ชาร์จพลัง"}</small>
              </button>;
            })}
          </div>
        </> : <div className={styles.done}><Swords size={21} aria-hidden="true" />กันศัตรูได้ {state.defeated} ตัว</div>}
        <div className={styles.feedback} role="status" aria-atomic="true" data-error={wrong || undefined}>
          {showWords && instruction ? instruction : practice && !practiceFiring ? <><Hammer size={13} aria-hidden="true" />ลองแตะตัวเลือกที่มีกรอบ</> : null}
        </div>
      </section>
    </div>
  </Scene>;
}

export default function CastleDefense(props: ArcadeGameProps) {
  return <CastleSession {...props} />;
}

export function CastlePractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  return <CastleSession items={PRACTICE_ITEMS} seed={32} durationMs={60_000} elapsedMs={0} ended={false}
    mode={autoDemo ? "tutorial" : "teacher"} audioEnabled={false} getElapsedMs={zero}
    onComplete={noop} onDemoComplete={onComplete} sampleOnly />;
}
