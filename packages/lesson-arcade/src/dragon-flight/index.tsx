"use client";

import { ChevronLeft, ChevronRight, CircleCheck, Flame, Sunrise, Wind } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { ArcadeGameProps } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { GraphicsMenu, Prompt, Scene } from "../ui";
import { FlatFlightArt } from "./FlatFlightArt";
import {
  createDragonFlight, dragonChoices, dragonFinale, dragonGateDuration, dragonQuestion, dragonResult,
  DRAGON_OUTRO_MS, GATE_FLIGHT_MS, stepDragonFlight, type GateSide,
} from "./model";
import { flightBeats, type DragonPresentation } from "./motion";
import { DRAGON_SWIPE_EDGE, dragonSwipeSide } from "./swipe";
import styles from "./flight.module.css";

const GAME = "dragon-flight";
const loadWorld = () => import("../three/worlds/dragon");
const GATES = ["portal-left", "portal-right"] as const;

type Choice = { label: string; correct: boolean };
type Glide = { side: GateSide; strength: number };
type FlightWorld = Omit<DragonPresentation, "previewSide" | "previewStrength">;
const presentationNow = () => performance.now();

function useAnimationAge(key: string | null, durationMs: number, flightStart: number | null, getElapsed: () => number) {
  const [sample, setSample] = useState<{ key: string; age: number }>();
  useEffect(() => {
    if (key === null) return;
    const ageAtMount = flightStart === null ? 0 : Math.max(0, getElapsed() - flightStart);
    const origin = performance.now() - ageAtMount;
    let frame = 0;
    const advance = (now: number) => {
      const age = Math.max(0, Math.min(durationMs, now - origin));
      setSample({ key, age });
      if (age < durationMs) frame = window.requestAnimationFrame(advance);
    };
    frame = window.requestAnimationFrame(advance);
    return () => window.cancelAnimationFrame(frame);
  }, [key, durationMs, flightStart, getElapsed]);
  return sample?.key === key ? sample.age : 0;
}

function DragonArt({ world, glide }: { world: FlightWorld; glide: Glide | null }) {
  const { phase, flightProgress, outroElapsedMs } = world;
  const presentation = { ...world, previewSide: glide?.side ?? null, previewStrength: glide?.strength ?? 0 };
  return (
    <ThreeStage load={loadWorld} state={presentation} fallbackOnly
      className={styles.sky} aria-hidden="true" data-phase={phase} data-preview-side={glide?.side}
      data-flight-ms={phase === "flight" ? Math.floor(flightProgress * GATE_FLIGHT_MS) : undefined}
      data-outro-ms={phase === "boss" ? Math.floor(outroElapsedMs) : undefined}>
      <FlatFlightArt world={presentation} previewSide={presentation.previewSide} />
    </ThreeStage>
  );
}

function FlightView({ world, choices, prompt, status, stepLabel, timer, finale, rescueGoal, active, onChoose, coach, autoGlide, practice }: {
  world: FlightWorld;
  choices: readonly Choice[];
  prompt: ReactNode;
  status?: ReactNode;
  stepLabel?: string;
  timer?: { remaining: number; total: number };
  finale?: ReactNode;
  rescueGoal: number;
  active: boolean;
  onChoose: (side: GateSide, launchStrength?: number) => void;
  coach?: string;
  autoGlide?: Glide | null;
  practice?: boolean;
}) {
  const flight = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number; gate: number } | null>(null);
  const [preview, setPreview] = useState<(Glide & { gate: number }) | null>(null);
  const { phase, segment, chosenSide, outcome } = world;
  const joining = phase === "flight" && world.joined && world.flightProgress * GATE_FLIGHT_MS < flightBeats.settle;
  const rescued = world.flock - 1 - Number(joining);
  const shownGlide = active ? preview?.gate === segment ? preview : null : autoGlide ?? null;

  const clearPointer = useCallback(() => {
    pointer.current = null;
    setPreview(null);
  }, []);

  useEffect(() => {
    if (!active) return;
    const cancelMultitouch = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "touch" && pointer.current && event.pointerId !== pointer.current.id) clearPointer();
    };
    window.addEventListener("pointerdown", cancelMultitouch, true);
    window.addEventListener("blur", clearPointer);
    return () => {
      window.removeEventListener("pointerdown", cancelMultitouch, true);
      window.removeEventListener("blur", clearPointer);
      pointer.current = null;
    };
  }, [active, segment, clearPointer]);

  const choose = (side: GateSide) => {
    if (!active) return;
    clearPointer();
    onChoose(side);
  };

  const startSwipe = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || !event.isPrimary || event.button !== 0) return;
    if (event.clientX < DRAGON_SWIPE_EDGE || event.clientX > window.innerWidth - DRAGON_SWIPE_EDGE) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, gate: segment };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointer.current;
    if (!active || start?.id !== event.pointerId || start.gate !== segment) return;
    const dx = event.clientX - start.x;
    const side = dragonSwipeSide(dx, event.clientY - start.y, 12);
    setPreview(side === null ? null : { side, strength: Math.min(1, Math.abs(dx) / 96), gate: segment });
  };

  const endSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointer.current;
    if (start?.id !== event.pointerId) return;
    clearPointer();
    if (!active || start.gate !== segment) return;
    const dx = event.clientX - start.x;
    const side = dragonSwipeSide(dx, event.clientY - start.y);
    if (side !== null) onChoose(side, Math.min(1, Math.abs(dx) / 96));
  };

  return (
    <div ref={flight} className={styles.layout} data-testid={practice ? "dragon-practice" : "dragon-flight-v3"}
      data-phase={phase} data-practice={practice || undefined} role="group" aria-label="เส้นทางบินมังกร"
      tabIndex={0} onKeyDown={(event) => {
        if (!active || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (event.target !== event.currentTarget && !(event.target instanceof HTMLElement && event.target.closest("button[data-gate]"))) return;
        event.preventDefault();
        flight.current?.focus({ preventScroll: true });
        choose(event.key === "ArrowLeft" ? 0 : 1);
      }}>
      <DragonArt world={world} glide={shownGlide} />
      {!practice && (
        <header className={styles.hud}>
          {rescueGoal > 0 && (
            <div className={styles.roost} data-ready={rescued >= rescueGoal}>
              <Flame size={17} aria-hidden="true" />
              <span>ช่วยแล้ว <strong>{rescued} ตัว</strong></span>
              {phase !== "boss" && (rescued >= rescueGoal
                ? <><CircleCheck size={16} aria-hidden="true" /><span>พร้อมฝ่าพายุ</span></>
                : <span>· เป้า {rescueGoal} ตัว</span>)}
            </div>
          )}
          <GraphicsMenu />
        </header>
      )}
      {phase !== "boss" && <div className={styles.question}>
        <div className={styles.prompt}>{prompt}</div>
        {(stepLabel || timer) && <div className={styles.gateMeta}>
          {stepLabel && <span className={styles.gateStep} data-testid="dragon-question-progress">{stepLabel}</span>}
          {timer && <progress className={styles.gateClock} aria-label="เวลาก่อนประตูปิด"
            value={Math.min(timer.total, timer.remaining)} max={timer.total} />}
        </div>}
        {status && <div className={styles.status} role="status">{status}</div>}
      </div>}
      <div className={styles.airspace} data-gesture-ready={active} data-testid="dragon-airspace"
        onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={endSwipe}
        onPointerCancel={clearPointer} onLostPointerCapture={clearPointer}>
        {coach && <span className={styles.coach}><ChevronLeft size={17} aria-hidden="true" />{coach}<ChevronRight size={17} aria-hidden="true" /></span>}
      </div>
      {choices.length > 0 && phase !== "boss" ? (
        <div className={styles.dock} role="group" aria-label="ประตูคำแปล">
          {choices.map((choice, index) => {
            const side = index === 0 ? 0 : 1;
            const Icon = side === 0 ? ChevronLeft : ChevronRight;
            const reveal = phase === "flight" && choice.correct;
            return (
              <button className={styles.portalTarget} key={side} data-gate={side} data-scene-target={GATES[side]}
                type="button" disabled={!active} data-selected={chosenSide === side} data-outcome={outcome ?? undefined}
                data-preview={shownGlide?.side === side} data-revealed={reveal}
                aria-keyshortcuts={side === 0 ? "ArrowLeft" : "ArrowRight"} onClick={(event) => {
                  if (event.detail === 0) flight.current?.focus({ preventScroll: true });
                  choose(side);
                }}>
                <Icon className={styles.direction} size={20} aria-hidden="true" />
                <span>{choice.label}</span>
                {reveal && <CircleCheck className={styles.confirm} size={17} aria-label="คำแปลที่ถูก" />}
              </button>
            );
          })}
        </div>
      ) : finale && <div className={styles.finale} role="status">{finale}</div>}
    </div>
  );
}

export default function DragonFlight({
  items, seed, elapsedMs, durationMs, ended, mode, getElapsedMs, audioEnabled, onComplete, onDemoComplete,
}: ArcadeGameProps) {
  const [state, setState] = useState(() => createDragonFlight(items, seed, durationMs));
  const completed = useRef(false);
  const question = dragonQuestion(state);
  const choices = dragonChoices(state);
  const phase = ended ? "boss" : state.phase;
  const roundFinished = phase === "boss";
  const interactive = mode !== "tutorial" && phase === "gate";
  const encounter = dragonFinale(state);
  const maxGateMs = dragonGateDuration(state);
  const showFinale = roundFinished && Boolean(question);
  const totalQuestions = state.questions.length;
  const stepLabel = roundFinished ? undefined : `ข้อ ${state.cursor + 1}/${totalQuestions}`;
  const flightStart = phase === "flight" ? state.flightStartedAtMs : null;
  // The same presentation clock survives swaps between the canvas and illustrated scene.
  const age = useAnimationAge(showFinale ? "finale" : flightStart === null ? null : `flight-${state.cursor}`,
    showFinale ? DRAGON_OUTRO_MS : GATE_FLIGHT_MS, flightStart, getElapsedMs);
  const outroElapsedMs = showFinale ? age : 0;
  const currentFlightMs = Math.max(0, Math.max(elapsedMs, state.elapsedMs) - state.flightStartedAtMs);
  const flightProgress = phase === "flight" ? Math.min(1, Math.max(age, currentFlightMs) / GATE_FLIGHT_MS) : 0;
  const finaleResolved = showFinale && outroElapsedMs >= flightBeats.resolve;
  const world: FlightWorld = {
    phase, chosenSide: state.chosenSide, outcome: state.outcome, segment: state.cursor, flock: encounter.force, joined: state.joined,
    flightProgress, launchStrength: state.launchStrength,
    tutorialGate: mode === "tutorial" ? choices.findIndex((choice) => choice.correct) : -1,
    bossOpened: phase === "boss" && encounter.opened,
    outroElapsedMs,
    entryFlight: showFinale && state.outcome !== null ? {
      flightProgress: Math.min(1, currentFlightMs / GATE_FLIGHT_MS),
      chosenSide: state.chosenSide, outcome: state.outcome, launchStrength: state.launchStrength,
    } : undefined,
  };

  useEffect(() => {
    if (!roundFinished) setState((current) => stepDragonFlight(current, { type: "tick" }, elapsedMs));
  }, [elapsedMs, roundFinished]);

  useEffect(() => {
    if (roundFinished || mode !== "tutorial") return;
    const interval = setInterval(() => {
      const now = getElapsedMs();
      setState((current) => {
        if (current.phase === "gate") {
          const side = dragonChoices(current).findIndex((choice) => choice.correct);
          if (side === 0 || side === 1) return stepDragonFlight(current, { type: "gate", side, gateId: current.cursor }, now);
        }
        return stepDragonFlight(current, { type: "tick" }, now);
      });
    }, 700);
    return () => clearInterval(interval);
  }, [roundFinished, getElapsedMs, mode]);

  useEffect(() => {
    if (!roundFinished || completed.current || mode === "tutorial") return;
    completed.current = true;
    if (mode === "teacher") onDemoComplete?.();
    else {
      const finishedAt = ended ? elapsedMs : state.elapsedMs;
      onComplete(dragonResult(state, Math.min(finishedAt, durationMs)));
    }
  }, [durationMs, elapsedMs, ended, mode, onComplete, onDemoComplete, roundFinished, state]);

  const choose = (side: GateSide, launchStrength: number = 0) => {
    if (!interactive) return;
    const now = getElapsedMs();
    if (now >= durationMs) return;
    setState((current) => stepDragonFlight(current, { type: "gate", side, gateId: state.cursor, launchStrength }, now));
  };

  const feedback = phase === "flight" && question ? (
    state.outcome === "correct"
      ? <><CircleCheck size={16} aria-hidden="true" />{state.joined && flightProgress * GATE_FLIGHT_MS >= flightBeats.settle
        ? "มังกรเข้าฝูงแล้ว" : "คำแปลถูกต้อง"}</>
      : <><span>{state.outcome === "late" ? "ประตูปิดแล้ว" : "ลองจำคำนี้ไว้"}</span>
          <strong><bdi lang="en">{question.item.term}</bdi> → {question.meaning}</strong></>
  ) : undefined;

  return (
    <Scene gameId={GAME} className={styles.scene}>
      {question ? (
        <FlightView world={world} choices={choices} rescueGoal={encounter.barrier - 1}
          active={interactive} onChoose={choose}
          prompt={<Prompt item={question.item} kind="vocabulary" audioEnabled={audioEnabled} />}
          stepLabel={stepLabel}
          timer={phase === "gate" ? { total: maxGateMs, remaining: Math.max(0, state.transitionAtMs - elapsedMs) } : undefined}
          status={feedback}
          coach={interactive && state.cursor === 0 ? "ปัดซ้ายหรือขวา" : undefined}
          finale={showFinale && <FinaleCaption resolved={finaleResolved} opened={encounter.opened}
            rescued={state.rescued.length} total={totalQuestions} />} />
      ) : (
        <p className={styles.empty}>ด่านนี้ใช้คำศัพท์จากบทเรียนที่มีความหมายต่างกันอย่างน้อย 2 คำ</p>
      )}
    </Scene>
  );
}

function FinaleCaption({ resolved, opened, rescued, total }: {
  resolved: boolean; opened: boolean; rescued: number; total: number;
}) {
  const Icon = resolved && opened ? Sunrise : Wind;
  let message = rescued ? "รวมฝูงที่หน้าพายุ" : "มังกรกำลังหาทางผ่าน";
  if (resolved) {
    if (opened) message = rescued === total ? `ช่วยครบ ${total} ตัว! ผ่านพายุแล้ว` : "ฝูงมังกรฝ่าม่านพายุสำเร็จ!";
    else message = rescued ? "พาฝูงบินอ้อมพายุได้แล้ว!" : "มังกรบินอ้อมพายุได้แล้ว!";
  }
  return <><Icon size={21} aria-hidden="true" /><strong>{message}</strong></>;
}

const PRACTICE_CHOICES = [{ label: "สุนัข", correct: false }, { label: "แมว", correct: true }];

export function DragonFlightPractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  const [selection, setSelection] = useState<{ side: GateSide; strength: number; start: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [autoGlide, setAutoGlide] = useState<Glide | null>(null);
  const [finished, setFinished] = useState(false);
  const callback = useRef(onComplete);
  useEffect(() => { callback.current = onComplete; }, [onComplete]);
  const side = selection?.side ?? null;
  const progress = useAnimationAge(selection ? `practice-${attempt}` : null, GATE_FLIGHT_MS,
    selection?.start ?? null, presentationNow) / GATE_FLIGHT_MS;

  useEffect(() => {
    if (!autoDemo) return;
    const aim = window.setTimeout(() => setAutoGlide({ side: 1, strength: .22 }), 350);
    const swipe = window.setTimeout(() => setAutoGlide({ side: 1, strength: .88 }), 650);
    const commit = window.setTimeout(() => {
      setAutoGlide(null);
      setSelection({ side: 1, strength: 0.88, start: performance.now() });
    }, 950);
    return () => {
      window.clearTimeout(aim);
      window.clearTimeout(swipe);
      window.clearTimeout(commit);
    };
  }, [autoDemo]);

  useEffect(() => {
    if (side === null || progress < 1 || finished) return;
    if (side === 1) {
      setFinished(true);
      callback.current?.();
    } else {
      setAttempt((value) => value + 1);
      setSelection(null);
    }
  }, [side, progress, finished]);

  const world: FlightWorld = {
    phase: side === null ? "gate" : "flight", chosenSide: side, outcome: side === null ? null : side === 1 ? "correct" : "incorrect",
    flightProgress: progress, segment: attempt, flock: side === 1 ? 2 : 1, joined: side === 1, tutorialGate: -1, bossOpened: false,
    launchStrength: selection?.strength,
    outroElapsedMs: 0,
  };
  return (
    <Scene gameId={GAME} className={styles.scene}>
      <FlightView practice world={world} choices={PRACTICE_CHOICES} prompt={<span lang="en">cat</span>}
        rescueGoal={0} active={!autoDemo && side === null} onChoose={(next, strength = 0) => {
          const start = performance.now();
          setSelection((current) => current ?? { side: next, strength, start });
        }}
        autoGlide={autoGlide}
        coach={side === null ? "ปัดซ้ายหรือขวา" : undefined}
        status={finished ? <><CircleCheck size={16} aria-hidden="true" />มังกรเข้าฝูงแล้ว</> :
          side === 0 || attempt > 0 ? <strong><bdi lang="en">cat</bdi> → แมว</strong> : undefined} />
    </Scene>
  );
}
