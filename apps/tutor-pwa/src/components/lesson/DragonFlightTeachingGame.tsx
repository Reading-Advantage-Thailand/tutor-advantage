"use client";

import React from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Flame, MousePointerClick, Sparkles, X } from "lucide-react";
import { MS_PER_WORD } from "@/lib/games/dragonFlight";
import { tx } from "@/lib/games/gameText";
import { hasUsableVocabulary } from "@/lib/games/lessonContent";
import { lessonGameArtPath } from "@/lib/games/lessonGameArtPath";
import { pickDecoys } from "@/lib/games/pickDecoys";
import { TEACHING_STAGE_HEIGHT, useStageScale } from "./teachingStageSize";

export type DragonFlightTeachingWord = {
  term: string;
  translation: string;
};

type GateSide = "left" | "right";
type TeachingMode = "teacher" | "tutorial";
/** "timeout": nobody answered before the gates reached the dragon. */
type Feedback = "correct" | "incorrect" | "timeout";

type DragonFlightTeachingGameProps = {
  vocabulary: DragonFlightTeachingWord[];
  mode: TeachingMode;
  fullscreen?: boolean;
};

const FALLBACK_WORDS: DragonFlightTeachingWord[] = [
  { term: "explore", translation: "สำรวจ" },
  { term: "ancient", translation: "เก่าแก่" },
  { term: "journey", translation: "การเดินทาง" },
];

const TUTORIAL_COPY = [
  { title: "อ่านคำศัพท์", detail: "ดูคำในกล่องหาคำแปลด้านบนก่อน", target: "prompt" },
  { title: "เปรียบเทียบสองประตู", detail: "อ่านความหมายทั้งซ้ายและขวา ประตูลอยลงมา มีเวลาคำละ 5 วินาที", target: "gates" },
  { title: "บินเข้าประตูที่ถูก", detail: "กดลูกศรซ้ายหรือขวาที่ตรงกับคำศัพท์", target: "correct" },
  { title: "สะสมฝูงมังกร", detail: "ตอบถูกได้ 1 คะแนน และมังกรเพิ่มขึ้น", target: "score" },
] as const;

const TUTORIAL_STEP_MS = 3000;
const TUTORIAL_ANSWER_AT_MS = TUTORIAL_STEP_MS * 3;
const TUTORIAL_NEXT_WORD_AT_MS = TUTORIAL_STEP_MS * 4;
const NEXT_WORD_AFTER_RIGHT_MS = 1400;

/** Small seeded generator: the same round always reads the same, however often the stage re-renders. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export type DragonRound = {
  word: DragonFlightTeachingWord;
  correctSide: GateSide;
  labels: Record<GateSide, string>;
};

/**
 * One word's two gates. The side and the wrong answer come from a random pick, so
 * the class cannot learn the answer from a left-right pattern or from last round's
 * wrong gate. Two words can share a meaning, so the wrong gate must read differently.
 */
export function buildDragonRound(words: readonly DragonFlightTeachingWord[], roundIndex: number, seed: number): DragonRound {
  const word = words[roundIndex % words.length];
  const random = seededRandom(seed + roundIndex * 7919);
  const correctSide: GateSide = random() < 0.5 ? "left" : "right";
  const decoy = pickDecoys(word, words as DragonFlightTeachingWord[], 1, random)[0] ?? word;
  return {
    word,
    correctSide,
    labels: {
      left: correctSide === "left" ? word.translation : decoy.translation,
      right: correctSide === "right" ? word.translation : decoy.translation,
    },
  };
}

function feedbackMessage(feedback: Feedback | null, round: DragonRound, correctAnswers: number) {
  if (feedback === "correct") return `ถูกต้อง · ${correctAnswers} คะแนน`;
  if (feedback === "incorrect") return `ยังไม่ถูก · คำตอบคือ ${round.word.translation}`;
  if (feedback === "timeout") return `หมดเวลา · คำตอบคือ ${round.word.translation}`;
  return "คลิกประตู หรือกดปุ่มลูกศรซ้าย-ขวา";
}

export function DragonFlightTeachingGame({ vocabulary, mode, fullscreen = false }: DragonFlightTeachingGameProps) {
  const words = React.useMemo(() => {
    const usable = vocabulary.filter((word) => word.term && word.translation);
    return hasUsableVocabulary(usable) ? usable : FALLBACK_WORDS;
  }, [vocabulary]);
  const { stageRef, scale } = useStageScale<HTMLDivElement>();
  const [seed] = React.useState(() => Math.floor(Math.random() * 1_000_000));
  const [roundIndex, setRoundIndex] = React.useState(0);
  const [tutorialStep, setTutorialStep] = React.useState(0);
  const [feedback, setFeedback] = React.useState<Feedback | null>(null);
  const [chosenSide, setChosenSide] = React.useState<GateSide | null>(null);
  const [dragonCount, setDragonCount] = React.useState(1);
  const [correctAnswers, setCorrectAnswers] = React.useState(0);
  const [flight, setFlight] = React.useState<{ x: number; y: number } | null>(null);

  const round = React.useMemo(() => buildDragonRound(words, roundIndex, seed), [words, roundIndex, seed]);
  const { correctSide, labels } = round;

  const fieldRef = React.useRef<HTMLDivElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const dragonRef = React.useRef<HTMLDivElement>(null);
  const gateRefs = React.useRef<Record<GateSide, HTMLDivElement | null>>({ left: null, right: null });
  const scaleRef = React.useRef(scale);
  scaleRef.current = scale;

  const nextRound = React.useCallback(() => {
    setRoundIndex((index) => index + 1);
    setFeedback(null);
    setChosenSide(null);
    setFlight(null);
    setTutorialStep(0);
  }, []);

  // The dragon flies to wherever the gate is now, at any stage size.
  const flyInto = React.useCallback((side: GateSide) => {
    const gate = gateRefs.current[side]?.getBoundingClientRect();
    const dragon = dragonRef.current?.getBoundingClientRect();
    if (!gate || !dragon) return;
    const zoom = scaleRef.current || 1;
    setFlight({
      x: (gate.left + gate.width / 2 - (dragon.left + dragon.width / 2)) / zoom,
      y: (gate.top + gate.height / 2 - (dragon.top + dragon.height / 2)) / zoom,
    });
  }, []);

  const chooseGate = React.useCallback((side: GateSide) => {
    if (feedback) return;
    const isCorrect = side === correctSide;
    setChosenSide(side);
    setFeedback(isCorrect ? "correct" : "incorrect");
    setTutorialStep(3);
    flyInto(side);
    if (isCorrect) {
      setDragonCount((count) => count + 1);
      setCorrectAnswers((count) => count + 1);
    } else {
      setDragonCount((count) => Math.max(1, count - 1));
    }
  }, [correctSide, feedback, flyInto]);

  React.useEffect(() => {
    setRoundIndex(0);
    setTutorialStep(0);
    setFeedback(null);
    setChosenSide(null);
    setFlight(null);
    setDragonCount(1);
    setCorrectAnswers(0);
  }, [mode]);

  // A right answer moves on by itself. After a wrong one the class is looking at the
  // right gate, so the tutor decides when to go on.
  React.useEffect(() => {
    if (mode !== "teacher" || feedback !== "correct") return;
    const timer = window.setTimeout(nextRound, NEXT_WORD_AFTER_RIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [feedback, mode, nextRound]);

  React.useEffect(() => {
    if (mode !== "teacher") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      // The dock has its own Tab stop: a key on one of its buttons is for that button.
      if ((event.target as HTMLElement | null)?.closest("button, a, input, textarea, select")) return;
      if (!feedback) {
        if (key === "arrowleft" || key === "a") chooseGate("left");
        if (key === "arrowright" || key === "d") chooseGate("right");
        return;
      }
      if (feedback !== "correct" && (key === "enter" || key === " " || key === "arrowright")) {
        event.preventDefault();
        nextRound();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chooseGate, feedback, mode, nextRound]);

  // One timeline per word. Nothing here may depend on what the answer changes, or
  // the steps would start over after the answer and run backwards.
  React.useEffect(() => {
    if (mode !== "tutorial") return;
    const timers = [
      window.setTimeout(() => setTutorialStep(1), TUTORIAL_STEP_MS),
      window.setTimeout(() => setTutorialStep(2), TUTORIAL_STEP_MS * 2),
      window.setTimeout(() => {
        setChosenSide(round.correctSide);
        setFeedback("correct");
        setTutorialStep(3);
        flyInto(round.correctSide);
        setDragonCount((count) => count + 1);
        setCorrectAnswers((count) => count + 1);
      }, TUTORIAL_ANSWER_AT_MS),
      window.setTimeout(nextRound, TUTORIAL_NEXT_WORD_AT_MS),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [flyInto, mode, nextRound, round]);

  // The clock the phone has: a real countdown while the gates float down to the dragon.
  const roundMs = mode === "tutorial" ? TUTORIAL_ANSWER_AT_MS : MS_PER_WORD;
  React.useEffect(() => {
    const field = fieldRef.current;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const running: Animation[] = [];
    const bar = barRef.current?.animate?.([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: roundMs, fill: "forwards", easing: "linear" });
    if (bar) running.push(bar);
    if (field && !reduceMotion) {
      for (const gate of Object.values(gateRefs.current)) {
        if (!gate) continue;
        // Unzoomed lengths on both sides, so the gate stays inside its row at any stage size.
        const room = Math.max(0, field.offsetHeight - gate.offsetHeight) / 2;
        const animation = gate.animate?.(
          [{ transform: `translateY(${-room}px)` }, { transform: `translateY(${room}px)` }],
          { duration: roundMs, fill: "forwards", easing: "linear" },
        );
        if (animation) running.push(animation);
      }
    }
    return () => running.forEach((animation) => animation.cancel());
    // A new word starts it again, and so does a resized stage.
  }, [roundIndex, roundMs, mode, scale]);

  // An answer stops the clock where it is.
  React.useEffect(() => {
    if (!feedback) return;
    for (const node of [barRef.current, gateRefs.current.left, gateRefs.current.right]) {
      node?.getAnimations?.().forEach((animation) => animation.pause());
    }
  }, [feedback]);

  // Nobody answered: show the right gate and let the tutor talk about it.
  React.useEffect(() => {
    if (mode !== "teacher" || feedback) return;
    const timer = window.setTimeout(() => setFeedback("timeout"), MS_PER_WORD);
    return () => window.clearTimeout(timer);
  }, [feedback, mode, roundIndex]);

  const canGoOn = mode === "teacher" && (feedback === "incorrect" || feedback === "timeout");

  return (
    <div
      ref={stageRef}
      data-arcade-skin="dragon-flight"
      className={`relative isolate w-full overflow-hidden bg-slate-950 text-white ${fullscreen ? "h-full min-h-0 flex-1 rounded-none shadow-none" : `${TEACHING_STAGE_HEIGHT} rounded-xl`}`}
      data-testid={`dragon-flight-${mode}`}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${lessonGameArtPath("/games/vocabulary/dragon-flight/parallax-bottom-tiling.webp")})` }} />
      <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${lessonGameArtPath("/games/vocabulary/dragon-flight/parallax-middle-tiling.webp")})` }} />

      <div style={{ zoom: scale }} className="relative z-10 flex h-full min-h-0 flex-col p-2.5 sm:p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_1fr_auto] sm:gap-4">
          <div className={`arcade-hud-prompt min-w-0 px-3 py-1.5 sm:px-5 sm:py-2.5 ${mode === "tutorial" && tutorialStep === 0 ? "outline-2 outline-offset-2 outline-amber-300" : ""}`}>
            <p className="text-xs font-semibold sm:text-sm">{tx("Find")}</p>
            <p lang="en" className="break-words text-xl font-bold leading-tight sm:text-4xl">{round.word.term}</p>
          </div>
          <div className="arcade-hud-metric order-3 col-span-2 h-2.5 overflow-hidden sm:order-none sm:col-span-1 sm:mt-2 sm:h-4" data-testid="dragon-countdown">
            <div ref={barRef} className="h-full origin-left bg-[var(--arcade-accent)]" />
          </div>
          <div className={`arcade-hud-metric px-3 py-1.5 text-right sm:px-5 sm:py-2.5 ${mode === "tutorial" && tutorialStep === 3 ? "outline-2 outline-offset-2 outline-amber-300" : ""}`}>
            <p className="flex items-center justify-end gap-1 text-xs font-semibold sm:text-sm"><Flame size={15} className="text-[var(--arcade-accent)]" aria-hidden="true" /> มังกร</p>
            <p className="text-xl font-bold leading-tight tabular-nums sm:text-4xl">{dragonCount}</p>
          </div>
        </div>

        <div ref={fieldRef} className="relative mt-2 grid min-h-0 flex-1 grid-cols-[repeat(2,minmax(0,1fr))] items-center gap-3 sm:gap-10 sm:px-8">
          {(["left", "right"] as const).map((side) => {
            const isRight = Boolean(feedback && side === correctSide);
            const isWrong = feedback === "incorrect" && side === chosenSide;
            const isTutorialTarget = mode === "tutorial" && tutorialStep === 2 && !feedback && side === correctSide;
            const isHighlighted = isTutorialTarget || (mode === "tutorial" && tutorialStep === 1);
            return (
              <div key={side} ref={(node) => { gateRefs.current[side] = node; }} className="z-10 mx-auto w-full max-w-56">
                <button
                  key={roundIndex}
                  type="button"
                  disabled={mode === "tutorial" || !!feedback}
                  onClick={() => chooseGate(side)}
                  className="group relative flex h-28 w-full flex-col items-center justify-end outline-offset-2 focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-default sm:h-44 lg:h-56"
                  data-testid={`dragon-gate-${side}`}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 top-0 bottom-5 bg-[length:300%_300%] bg-[position:0%_0%] bg-no-repeat sm:inset-x-5"
                    style={{ backgroundImage: `url(${lessonGameArtPath("/games/vocabulary/dragon-flight/gates-3x3-sheet-facing-up.webp")})` }}
                  />
                  <span
                    data-arcade-feedback={isRight ? "correct" : isWrong ? "incorrect" : undefined}
                    className={`arcade-hud-panel relative z-10 flex w-full min-w-0 items-center justify-center gap-1.5 break-words px-2 py-1.5 text-center text-sm font-bold leading-snug sm:px-4 sm:py-2.5 sm:text-2xl ${isRight || isWrong ? "arcade-feedback" : ""} ${isHighlighted ? "outline-2 outline-offset-2 outline-amber-300" : ""}`}
                  >
                    {isRight && <Check size={19} strokeWidth={3} className="shrink-0" aria-label="คำตอบที่ถูก" />}
                    {isWrong && <X size={19} strokeWidth={3} className="shrink-0" aria-label="ตอบผิด" />}
                    <span className="min-w-0">{labels[side]}</span>
                  </span>
                  {isTutorialTarget && <span data-arcade-feedback="info" className="arcade-feedback absolute -top-3 px-2 py-1 text-xs font-bold sm:px-4 sm:text-sm">เลือกประตูนี้</span>}
                </button>
              </div>
            );
          })}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
            <div
              ref={dragonRef}
              data-testid="dragon-player"
              className="arcade-motion-decorative size-20 bg-[length:300%_300%] bg-[position:50%_50%] bg-no-repeat transition-transform duration-700 sm:size-32"
              style={{
                backgroundImage: `url(${lessonGameArtPath("/games/vocabulary/dragon-flight/player-3x3-sheet-facing-down.webp")})`,
                transform: flight ? `translate(${flight.x}px, ${flight.y}px) scale(0.7)` : undefined,
              }}
            />
          </div>
        </div>

        <div className="relative z-20 mt-2 flex items-center justify-between gap-2 sm:gap-4">
          {mode === "teacher" ? (
            <>
              <button type="button" aria-label="ประตูซ้าย" disabled={!!feedback} onClick={() => chooseGate("left")} className="arcade-hud-control flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 px-2 py-1 sm:px-5"><ArrowLeft size={24} aria-hidden="true" /> <span aria-hidden="true" className="hidden text-sm font-bold sm:inline">A</span></button>
              <div className="flex min-w-0 flex-col items-center gap-1.5 lg:flex-row">
                <p role="status" data-testid="dragon-message" data-arcade-feedback={feedback === "timeout" ? "info" : feedback ?? "info"} className={`${feedback ? "arcade-feedback" : "arcade-hud-panel"} min-w-0 px-2.5 py-1.5 text-center text-xs font-bold leading-snug sm:px-5 sm:py-2 sm:text-lg`}>{feedbackMessage(feedback, round, correctAnswers)}</p>
                {canGoOn && (
                  <button type="button" data-testid="dragon-next" onClick={nextRound} className="arcade-hud-control flex min-h-11 shrink-0 items-center gap-1 px-2.5 py-1.5 text-sm font-bold sm:px-5 sm:text-lg">
                    ไปข้อต่อไป <ChevronRight size={20} aria-hidden="true" />
                  </button>
                )}
              </div>
              <button type="button" aria-label="ประตูขวา" disabled={!!feedback} onClick={() => chooseGate("right")} className="arcade-hud-control flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 px-2 py-1 sm:px-5"><span aria-hidden="true" className="hidden text-sm font-bold sm:inline">D</span> <ArrowRight size={24} aria-hidden="true" /></button>
            </>
          ) : (
            <div className="arcade-hud-panel mx-auto flex w-full max-w-3xl items-center gap-2 p-2 sm:gap-4 sm:p-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--arcade-accent)] text-[var(--arcade-ink)] sm:size-12">{tutorialStep === 2 ? <MousePointerClick size={23} aria-hidden="true" /> : <Sparkles size={23} aria-hidden="true" />}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-tight sm:text-xl">{TUTORIAL_COPY[tutorialStep].title}</p>
                <p className="text-xs font-semibold leading-snug sm:text-base">{TUTORIAL_COPY[tutorialStep].detail}</p>
              </div>
              <span className="shrink-0 text-xs font-bold tabular-nums sm:text-sm" aria-label={`ขั้นตอน ${tutorialStep + 1} จาก 4`}>{tutorialStep + 1} / 4</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
