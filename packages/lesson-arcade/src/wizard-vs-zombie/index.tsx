"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ArcadeGameProps, ArcadeItem, ArcadeRoundResult } from "../contracts";
import { createWizardRound, stepWizard, wizardResult, type WizardAction, type WizardSide } from "./model";
import { WizardRunnerView } from "./WizardRunnerView";

type RunnerProps = Pick<ArcadeGameProps, "items" | "seed" | "durationMs" | "elapsedMs" | "getElapsedMs" | "ended" | "audioEnabled"> & {
  practice?: boolean;
  demonstrating: boolean;
  onResult?: (result: ArcadeRoundResult) => void;
  onFinished?: () => void;
  onPracticeComplete?: () => void;
};

function Runner({ items, seed, durationMs, elapsedMs, getElapsedMs, ended, audioEnabled,
  practice = false, demonstrating, onResult, onFinished, onPracticeComplete }: RunnerProps) {
  const [state, publish] = useState(() => onPracticeComplete
    ? createWizardRound(PRACTICE_WORDS, 1, { practice: true })
    : createWizardRound(items, seed, { practice }));
  // Pointer, keyboard and animation callbacks may run before the next React render.
  const current = useRef(state);
  const endingClock = useRef<{ elapsed: number; wall: number } | null>(null);
  const reported = useRef(false);
  const finished = useRef(false);
  const practiceStart = useRef<number | null>(null);
  const readClock = useCallback(() => {
    if (!current.current.practice) return getElapsedMs();
    const now = performance.now();
    practiceStart.current ??= now;
    return now - practiceStart.current;
  }, [getElapsedMs]);

  const dispatch = useCallback((action: WizardAction, at: number) => {
    const previous = current.current;
    const next = stepWizard(previous, action, at, durationMs);
    if (next !== previous) {
      if (next.endReason && !endingClock.current) {
        endingClock.current = { elapsed: next.elapsedMs, wall: performance.now() };
      }
      current.current = next;
      publish(next);
    }
    return next;
  }, [durationMs]);

  useEffect(() => {
    if (!ended) return;
    // The student's host clock jumps to its budget when a teacher closes early.
    // Its ended frame carries the actual close instant. Nothing after it can score.
    if (elapsedMs < durationMs) dispatch({ type: "close" }, elapsedMs);
    else if (!current.current.endReason) dispatch({ type: "tick" }, durationMs);
  }, [dispatch, durationMs, elapsedMs, ended]);

  const presentationOver = state.phase === "finished" && state.elapsedMs >= (state.outroEndsAtMs ?? 0);
  useEffect(() => {
    if (presentationOver) return;
    let frame = 0;
    let nextFrameAt = 0;
    function animate(wall: number) {
      if (wall >= nextFrameAt) {
        const ending = endingClock.current;
        if (ending) {
          // The host has already saved the result and can stop its clock while
          // the local book, shockwave and final hat finish their animation.
          dispatch({ type: "tick" }, ending.elapsed + Math.max(0, performance.now() - ending.wall));
        } else if (!ended) {
          const now = readClock();
          if (current.current.practice || now < durationMs) {
            const next = dispatch({ type: "tick" }, now);
            if (demonstrating && next.phase === "choice" && now >= next.startedAtMs + 700) {
              const side: WizardSide = next.question!.choices[0].correct ? 0 : 1;
              dispatch({ type: "answer", side, encounterId: next.encounterId }, now);
            }
          }
        }
        const interval = 1000 / 30;
        nextFrameAt = (wall - nextFrameAt < interval ? nextFrameAt : wall) + interval;
      }
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [demonstrating, dispatch, durationMs, ended, readClock, presentationOver]);

  useEffect(() => {
    if (state.practice && onPracticeComplete) {
      if (presentationOver && current.current.practice) {
        const lesson = createWizardRound(items, seed, { previousCrossing: current.current });
        endingClock.current = null;
        current.current = lesson;
        publish(lesson);
        onPracticeComplete();
      }
      return;
    }
    if (!state.practice && state.endReason && !reported.current) {
      reported.current = true;
      onResult?.(wizardResult(current.current));
    }
    if (presentationOver && !finished.current) {
      finished.current = true;
      onFinished?.();
    }
  }, [state.practice, state.endReason, presentationOver, items, seed, onResult, onFinished, onPracticeComplete]);

  const choose = useCallback((side: WizardSide, encounterId: number) => {
    if (demonstrating || ended || current.current.endReason || current.current.practice !== state.practice) return;
    const at = readClock();
    if (current.current.practice || at < durationMs) dispatch({ type: "answer", side, encounterId }, at);
  }, [demonstrating, dispatch, durationMs, ended, readClock, state.practice]);

  return <WizardRunnerView state={state} active={!ended && !demonstrating && state.phase === "choice"}
    durationMs={state.practice ? undefined : durationMs} audioEnabled={!state.practice && audioEnabled} onChoose={choose}
    practice={state.practice} demonstrating={demonstrating} />;
}

export default function WizardVsZombie({ mode, onComplete, onDemoComplete, ...props }: ArcadeGameProps) {
  return <Runner {...props} demonstrating={mode === "tutorial"} onResult={mode === "play" ? onComplete : undefined}
    onFinished={mode === "teacher" ? onDemoComplete : undefined} />;
}

const PRACTICE_WORDS: ArcadeItem[] = [
  { term: "forest", translation: "ป่า" }, { term: "river", translation: "แม่น้ำ" },
];

export function WizardPractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  return <Runner items={PRACTICE_WORDS} seed={1} getElapsedMs={performanceNow} durationMs={Infinity}
    elapsedMs={0} ended={false} audioEnabled={false} practice demonstrating={autoDemo} onFinished={onComplete} />;
}

function performanceNow() { return performance.now(); }
