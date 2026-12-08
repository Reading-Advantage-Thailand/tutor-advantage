"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Beaker, Volume2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { GameEndScreen } from "@/components/games/game/GameEndScreen";
import { GameStartScreen } from "@/components/games/game/GameStartScreen";
import { useGameFullscreen } from "@/hooks/useGameFullscreen";
import { useSound } from "@/hooks/useSound";
import type { PotionRushResultStats } from "@/lib/games/lessonGameResult";
import {
  createPotionRushLab,
  potionRushLabReducer,
  type PotionRushLabAction,
  type PotionRushLabState,
  type PotionRushReagent,
} from "@/lib/games/potionRushLab";
import { createRoundClock, type RoundClock } from "@/lib/games/roundClock";
import { MAX_GAME_POINTS } from "@/lib/games/sentenceRound";
import { SENTENCE_REPLAY_LABEL, useSentencePrompt, type SentencePromptItem } from "@/lib/games/useSentencePrompt";
import type { VocabularyItem } from "@/store/useGameStore";
import { PotionLabBoard } from "./PotionLabBoard";

const ROUND_MS = 60_000;
const SERVE_DELAY_MS = 600;
type PotionRushInput =
  | { type: "select-word"; tokenId: string }
  | { type: "select-reagent"; reagent: PotionRushReagent };

export interface PotionRushGameResult {
  xp: number;
  accuracy: number;
  difficulty: "easy" | "normal" | "hard" | "extreme";
  score: number;
  correctAnswers?: number;
  totalAttempts?: number;
  durationMs?: number;
  potionRush: PotionRushResultStats;
}

interface PotionRushGameProps {
  vocabList: VocabularyItem[];
  difficulty: PotionRushGameResult["difficulty"];
  onComplete: (result: PotionRushGameResult) => void;
  autoStart?: boolean;
  restartOnComplete?: boolean;
  tutorialMode?: boolean;
  classRound?: { seed: number; localStartedAt: number };
}

function LessonOrderPrompt({ item, tutorialMode }: { item: SentencePromptItem; tutorialMode: boolean }) {
  const prompt = useSentencePrompt(item, { enabled: !tutorialMode });
  if (prompt.hidden) {
    return (
      <button type="button" onClick={prompt.replay} className="arcade-hud-control inline-flex min-h-11 items-center gap-2 px-3 font-bold">
        <Volume2 aria-hidden="true" className="size-4" />
        {SENTENCE_REPLAY_LABEL}
      </button>
    );
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <p lang={prompt.kind === "thai" ? "th" : "en"} className="min-w-0 wrap-anywhere font-bold">{prompt.text}</p>
      {item.audioUrl && !tutorialMode && (
        <button
          type="button"
          onClick={prompt.replay}
          aria-label="ฟังประโยคอีกครั้ง"
          className="arcade-hud-control inline-grid size-11 shrink-0 place-items-center"
        >
          <Volume2 aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  );
}

function resultFor(round: PotionRushLabState, difficulty: PotionRushGameResult["difficulty"], durationMs: number, classOffsetMs = 0): PotionRushGameResult {
  const attempts = round.acceptedWords + round.wrongWords;
  return {
    xp: round.score,
    score: round.score,
    accuracy: attempts ? round.acceptedWords / attempts : 0,
    difficulty,
    correctAnswers: round.score,
    totalAttempts: MAX_GAME_POINTS,
    durationMs,
    potionRush: {
      served: round.served,
      serviceMs: round.serviceMs === null ? null : Math.min(ROUND_MS, classOffsetMs + round.serviceMs),
    },
  };
}

export default function PotionRushGame({
  vocabList,
  difficulty,
  onComplete,
  autoStart = false,
  restartOnComplete = true,
  tutorialMode = false,
  classRound,
}: PotionRushGameProps) {
  const router = useRouter();
  const { containerRef, enterFullscreen, exitFullscreen } = useGameFullscreen();
  const { playSound } = useSound();
  const [round, setRound] = useState<PotionRushLabState | null>(null);
  const [seconds, setSeconds] = useState(ROUND_MS / 1000);
  const roundRef = useRef<PotionRushLabState | null>(null);
  const clockRef = useRef<RoundClock | null>(null);
  const startedAtRef = useRef(0);
  const classOffsetRef = useRef(0);
  const classDeadlineRef = useRef<number | undefined>(undefined);
  const classRoundRef = useRef(classRound);
  useEffect(() => { classRoundRef.current = classRound; }, [classRound]);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const start = useCallback(() => {
    const liveRound = classRoundRef.current;
    const current = createPotionRushLab(vocabList, liveRound?.seed ?? Math.floor(Math.random() * 0x100000000));
    classOffsetRef.current = liveRound ? Math.max(0, Date.now() - liveRound.localStartedAt) : 0;
    startedAtRef.current = performance.now();
    classDeadlineRef.current = liveRound ? startedAtRef.current + ROUND_MS - classOffsetRef.current : undefined;
    roundRef.current = current;
    setRound(current);
    setSeconds(Math.ceil(Math.max(0, ROUND_MS - classOffsetRef.current) / 1000));
    if (current.recipe) enterFullscreen();
    else if (!tutorialMode) {
      onCompleteRef.current(resultFor(current, difficulty, 0));
    }
  }, [vocabList, difficulty, enterFullscreen, tutorialMode]);

  useEffect(() => {
    if ((autoStart || tutorialMode) && !roundRef.current) start();
  }, [autoStart, tutorialMode, start]);

  const applyAction = useCallback((action: PotionRushLabAction) => {
    const current = roundRef.current;
    if (!current) return;
    const next = potionRushLabReducer(current, action);
    if (next === current) return;
    roundRef.current = next;
    setRound(next);
    if (next.feedback?.sequence === current.feedback?.sequence) return;

    switch (next.feedback?.kind) {
      case "word-correct": playSound("clinking"); break;
      case "word-wrong":
      case "reagent-wrong": playSound("error"); break;
      case "reagent-correct": playSound("bubbling"); break;
      case "served": playSound("cash-register"); break;
    }
  }, [playSound]);

  const playing = round !== null && round.phase !== "ended";
  useEffect(() => {
    if (!playing) return;

    const finish = () => {
      const current = roundRef.current;
      if (!current || current.phase === "ended") return;
      const elapsedMs = Math.min(ROUND_MS, Math.max(0, performance.now() - startedAtRef.current));
      const finished = potionRushLabReducer(current, { type: "timeout", elapsedMs });
      roundRef.current = finished;
      setRound(finished);
      setSeconds(0);
      exitFullscreen();
      onCompleteRef.current(resultFor(finished, difficulty, Math.round(elapsedMs), classOffsetRef.current));
    };

    const clock = tutorialMode ? null : createRoundClock({
      durationMs: ROUND_MS,
      deadlineAt: classDeadlineRef.current,
      onExpire: finish,
    });
    clockRef.current = clock;
    clock?.start();
    const update = () => {
      const frame = clock?.tick();
      if (frame) setSeconds(Math.ceil(frame.remainingMs / 1000));
      if (frame?.isOver) return;
      const elapsedMs = performance.now() - startedAtRef.current;
      const current = roundRef.current;
      if (current?.phase === "served" && current.recipe && current.serviceMs !== null && elapsedMs >= current.serviceMs + SERVE_DELAY_MS) {
        applyAction({ type: "next", recipeId: current.recipe.id, elapsedMs });
      } else {
        applyAction({ type: "tick", elapsedMs });
      }
    };
    update();
    const timer = window.setInterval(update, 100);

    return () => {
      window.clearInterval(timer);
      clock?.stop();
      clockRef.current = null;
    };
  }, [applyAction, difficulty, exitFullscreen, playing, tutorialMode]);

  const dispatch = (action: PotionRushInput) => {
    if (clockRef.current?.tick().isOver) return;
    applyAction({ ...action, elapsedMs: performance.now() - startedAtRef.current });
  };

  return (
    <div ref={containerRef} className="relative h-full min-h-0 w-full overflow-hidden bg-[#17333b]" data-testid="potion-rush-game">
      {!round && !autoStart && !tutorialMode && (
        <GameStartScreen
          gameTitle="ร้านยาวิเศษ"
          icon={Beaker}
          vocabulary={vocabList}
          instructions={[
            { step: 1, text: "แตะคำภาษาอังกฤษตามลำดับเพื่อประกอบประโยค" },
            { step: 2, text: "เติมวัตถุดิบตามสูตรเพื่อปรุงยาให้สำเร็จ" },
            { step: 3, text: "เสิร์ฟให้ทันเวลาของลูกค้า คนถัดไปจะเข้ามาเอง" },
          ]}
          startButtonText="เปิดร้าน"
          onStart={start}
        />
      )}

      {round?.recipe && round.phase !== "ended" && (
        <PotionLabBoard
          round={round}
          seconds={seconds}
          onSelectWord={(tokenId) => dispatch({ type: "select-word", tokenId })}
          onSelectReagent={(reagent) => dispatch({ type: "select-reagent", reagent })}
          activePrompt={round.phase === "words" ? (
            <LessonOrderPrompt key={round.recipe.id} item={round.recipe.sentence} tutorialMode={tutorialMode} />
          ) : undefined}
        />
      )}

      {round?.phase === "ended" && restartOnComplete && round.recipe && (
        <GameEndScreen
          status="complete"
          title="จบรอบปรุงยา"
          score={round.score}
          xp={round.score}
          accuracy={resultFor(round, difficulty, 0).accuracy}
          customStats={[{ label: "เสิร์ฟแล้ว", value: round.served }]}
          restartButtonText="เปิดร้านอีกครั้ง"
          onRestart={start}
          onExit={() => router.push("/")}
        />
      )}
      {round?.endReason === "no-recipes" && (
        <p role="status" className="grid h-full place-items-center p-6 text-center font-bold text-white">
          บทเรียนนี้ยังไม่มีประโยคสำหรับปรุงยา
        </p>
      )}
    </div>
  );
}
