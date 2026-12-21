"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import {
  getArcadeRoundDuration,
  type ArcadeGameId,
  type ArcadeGameProps,
  type ArcadeItem,
  type ArcadeRoundResult,
} from "@tutor-advantage/lesson-arcade";
import { createRoundClock, type RoundClock } from "@/lib/games/roundClock";
import { ArcadeFirstAction } from "./ArcadeFirstAction";

export type StudentArcadeProps = {
  vocabulary: readonly ArcadeItem[];
  autoStart: boolean;
  tutorialMode: boolean;
  classRound?: { seed: number; localStartedAt: number };
  onComplete: (result: ArcadeRoundResult) => void;
};

function StudentRound({ Game, gameId, vocabulary, tutorialMode, autoStart, classRound, onComplete }: StudentArcadeProps & {
  Game: ComponentType<ArcadeGameProps>;
  gameId: ArcadeGameId;
}) {
  const [setup] = useState(() => ({
    seed: classRound?.seed ?? Math.floor(Math.random() * 0x100000000),
    // Only Potion ranks by time on the class clock. The other games retain the
    // existing resumed-round behavior in createRoundClock.
    classStartedAt: gameId === "potion-rush" ? classRound?.localStartedAt : undefined,
    durationMs: getArcadeRoundDuration(gameId, vocabulary.length),
  }));
  const [frame, setFrame] = useState<{ elapsedMs: number; ended: boolean; durationMs: number } | null>(null);
  const clockRef = useRef<RoundClock | null>(null);
  const startedAt = useRef<number | null>(null);
  const budget = useRef(setup.durationMs);
  const classOffset = useRef(0);
  const completed = useRef(false);
  const practiceFirst = gameId !== "dragon-flight" && !autoStart && !tutorialMode;
  const [inPractice, setInPractice] = useState(practiceFirst);
  const startAfterPractice = useCallback(() => setInPractice(false), []);

  const elapsed = useCallback(() => startedAt.current === null ? 0
    : Math.min(budget.current, Math.max(0, Math.floor(performance.now() - startedAt.current))), []);

  const getElapsedMs = useCallback(() => {
    if (clockRef.current?.tick().isOver) return budget.current;
    return elapsed();
  }, [elapsed]);

  useEffect(() => {
    if (inPractice) return;
    const now = performance.now();
    startedAt.current = now;
    classOffset.current = setup.classStartedAt === undefined ? 0 : Math.max(0, Date.now() - setup.classStartedAt);
    const clock = createRoundClock({
      durationMs: setup.durationMs,
      deadlineAt: setup.classStartedAt === undefined ? undefined : now + setup.durationMs - classOffset.current,
      onExpire: () => setFrame({ elapsedMs: elapsed(), ended: true, durationMs: budget.current }),
    });
    clockRef.current = clock;
    clock.start();
    budget.current = Math.ceil(clock.remainingMs());
    const update = () => {
      if (!completed.current && !clock.tick().isOver) {
        setFrame({ elapsedMs: elapsed(), ended: false, durationMs: budget.current });
      }
    };
    update();
    const timer = window.setInterval(update, 100);
    return () => {
      window.clearInterval(timer);
      clock.stop();
      clockRef.current = null;
    };
  }, [elapsed, inPractice, setup]);

  const finish = useCallback((result: ArcadeRoundResult) => {
    if (completed.current) return;
    completed.current = true;
    clockRef.current?.stop();
    const stats = result.potionRush;
    onComplete(stats && stats.serviceMs !== null ? {
      ...result,
      potionRush: { ...stats, serviceMs: Math.min(setup.durationMs, classOffset.current + stats.serviceMs) },
    } : result);
  }, [onComplete, setup.durationMs]);

  if (!frame && !practiceFirst) return null;
  return (
    <Game
      items={vocabulary}
      seed={setup.seed}
      elapsedMs={frame?.elapsedMs ?? 0}
      durationMs={frame?.durationMs ?? setup.durationMs}
      ended={frame?.ended ?? false}
      mode={tutorialMode ? "tutorial" : "play"}
      getElapsedMs={getElapsedMs}
      audioEnabled={!tutorialMode}
      onComplete={finish}
      onPracticeComplete={practiceFirst ? startAfterPractice : undefined}
    />
  );
}

export function createStudentArcadeGame(gameId: ArcadeGameId, Game: ComponentType<ArcadeGameProps>) {
  return function StudentArcadeGame(props: StudentArcadeProps) {
    const [started, setStarted] = useState(false);
    const [practiceDone, setPracticeDone] = useState(false);
    const finishPractice = useCallback(() => setPracticeDone(true), []);
    if (props.autoStart || props.tutorialMode || started || gameId !== "dragon-flight") {
      return <StudentRound Game={Game} gameId={gameId} {...props} />;
    }

    const startButton = (
      <button type="button" data-game-start disabled={!practiceDone}
        className="min-h-12 rounded-xl bg-white px-5 font-bold text-slate-950 disabled:bg-slate-700 disabled:text-slate-200"
        onClick={() => setStarted(true)}>
        เริ่มเกม
      </button>
    );

    return (
      <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] bg-[#102b35]">
        <ArcadeFirstAction gameId={gameId} onComplete={finishPractice} />
        <div className="mx-auto grid w-full max-w-sm px-3 pt-2 pb-[max(8px,var(--safe-bottom))]">
          {startButton}
        </div>
      </div>
    );
  };
}
