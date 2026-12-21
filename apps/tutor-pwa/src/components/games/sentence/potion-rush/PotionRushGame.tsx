"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Beaker, CircleCheck, PauseCircle, RotateCcw } from "lucide-react";
import { GameAssetLoading } from "@/components/games/GameAssetLoadFailure";
import { GameStartScreen } from "@/components/games/game/GameStartScreen";
import { Button } from "@/components/ui/button";
import {
  createPotionRushLab,
  potionRushLabReducer,
  type PotionRushLabRecipe,
  type PotionRushLabState,
} from "@/lib/games/potionRushLab";
import { wordKey } from "@/lib/games/potionRushOrders";
import { createRoundClock, type RoundClock } from "@/lib/games/roundClock";
import { MAX_GAME_POINTS } from "@/lib/games/sentenceRound";
import type { VocabularyItem } from "@/store/useGameStore";
import { PotionLabBoard } from "./PotionLabBoard";

const ROUND_SECONDS = 60;
const ROUND_MS = ROUND_SECONDS * 1000;
const TUTORIAL_SEED = 3819;
const FIRST_TUTORIAL_MOVE_MS = 2400;
const SERVE_TRANSITION_MS = 600;
const TUTORIAL_SERVE_TRANSITION_MS = 1400;
const INSTRUCTIONS = [
  { step: 1, text: "เลือกคำทีละคำให้เป็นประโยคตามลำดับ" },
  { step: 2, text: "เติมวัตถุดิบทีละอย่างตามลำดับในสูตร" },
  { step: 3, text: "เสิร์ฟให้ทันเวลารอของลูกค้า แล้วร้านจะรับออเดอร์ถัดไปเอง" },
];

type LabAction = Parameters<typeof potionRushLabReducer>[1];

interface PotionRushGameProps {
  sentences: VocabularyItem[];
  mode: "teacher" | "tutorial";
  autoStart: boolean;
  onComplete?: () => void;
}

function nextTutorialToken(round: PotionRushLabState) {
  if (round.phase !== "words" || !round.recipe) return undefined;
  const word = round.recipe.words[round.selectedTokenIds.length];
  if (!word) return undefined;
  return round.recipe.tokens.find(
    (token) => !round.selectedTokenIds.includes(token.id) && wordKey(token.label) === wordKey(word),
  )?.id;
}

function tutorialStepDelay(recipe: PotionRushLabRecipe | null | undefined) {
  if (!recipe) return 1000;
  const laterMoves = Math.max(1, recipe.words.length + recipe.reagents.length - 1);
  const timeForMoves = recipe.durationMs - FIRST_TUTORIAL_MOVE_MS - 650;
  return Math.min(1000, Math.max(150, timeForMoves / laterMoves));
}

function TutorialNote({ phase }: { phase: PotionRushLabState["phase"] }) {
  return (
    <div className="arcade-hud-panel flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm sm:px-5 sm:text-base">
      <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-[var(--arcade-accent)]">
        <PauseCircle aria-hidden="true" className="size-4" /> สาธิตอัตโนมัติ · หยุดเวลารอบ
      </span>
      <span role="status" className="min-w-0 font-semibold">
        {phase === "words" && "เลือกคำให้เป็นประโยคก่อนหมดเวลารอของลูกค้า"}
        {phase === "reagents" && "เรียงประโยคเสร็จแล้ว เติมวัตถุดิบตามสูตรทีละอย่าง"}
        {phase === "served" && "เสิร์ฟยาแล้ว กำลังรับลูกค้าคนถัดไป"}
      </span>
    </div>
  );
}

export default function PotionRushGame({ sentences, mode, autoStart, onComplete }: PotionRushGameProps) {
  const tutorial = mode === "tutorial";
  const [round, setRound] = useState<PotionRushLabState | null>(null);
  const [roundNumber, setRoundNumber] = useState(0);
  const [seconds, setSeconds] = useState(ROUND_SECONDS);
  const completionReported = useRef(false);
  const teacherClock = useRef<RoundClock | null>(null);
  const tutorialStartedAt = useRef(0);
  const source = useRef(sentences);
  source.current = sentences;

  const play = useCallback(() => {
    const seed = tutorial ? TUTORIAL_SEED : Math.floor(Math.random() * 2 ** 32);
    setRound(createPotionRushLab(source.current, seed));
    setSeconds(ROUND_SECONDS);
    setRoundNumber((number) => number + 1);
  }, [tutorial]);

  const dispatch = useCallback((action: LabAction) => {
    setRound((current) => current && potionRushLabReducer(current, action));
  }, []);

  const readElapsed = useCallback(() => {
    if (tutorial) return performance.now() - tutorialStartedAt.current;
    return ROUND_MS - (teacherClock.current?.tick().remainingMs ?? ROUND_MS);
  }, [tutorial]);

  const phase = round?.phase;
  const ended = phase === "ended";
  const recipe = round?.recipe;
  const recipeId = recipe?.id;
  const serviceMs = round?.serviceMs;
  const roundRecipeIndex = round?.recipeIndex ?? 0;
  const tutorialWord = tutorial && round ? nextTutorialToken(round) : undefined;
  const tutorialReagent = tutorial && round?.phase === "reagents"
    ? recipe?.reagents[round.reagentIndex]
    : undefined;
  const firstWord = phase === "words" && round?.selectedTokenIds.length === 0;
  const tutorialDelay = tutorialStepDelay(recipe);

  useEffect(() => {
    if (!roundNumber && autoStart && sentences.length > 0) play();
  }, [autoStart, play, roundNumber, sentences.length]);

  useEffect(() => {
    if (!roundNumber || ended) return;

    // The walkthrough pauses the overall clock while the customer still counts down.
    const clock = tutorial ? null : createRoundClock({
      durationMs: ROUND_MS,
      onExpire: () => {
        setSeconds(0);
        dispatch({ type: "timeout", elapsedMs: ROUND_MS });
      },
    });
    teacherClock.current = clock;
    tutorialStartedAt.current = performance.now();
    clock?.start();
    const timer = window.setInterval(() => {
      const elapsedMs = readElapsed();
      if (clock) setSeconds(Math.max(0, Math.ceil((ROUND_MS - elapsedMs) / 1000)));
      dispatch({ type: "tick", elapsedMs });
    }, 125);

    return () => {
      window.clearInterval(timer);
      clock?.stop();
      teacherClock.current = null;
    };
  }, [dispatch, ended, readElapsed, roundNumber, tutorial]);

  useEffect(() => {
    if (tutorial || !ended || completionReported.current) return;
    completionReported.current = true;
    onComplete?.();
  }, [ended, onComplete, tutorial]);

  useEffect(() => {
    if (phase !== "served" || !recipeId || serviceMs == null) return;
    const holdMs = tutorial ? TUTORIAL_SERVE_TRANSITION_MS : SERVE_TRANSITION_MS;
    const timer = window.setTimeout(() => {
      if (tutorial && roundRecipeIndex % 2 === 1) play();
      else dispatch({ type: "next", recipeId, elapsedMs: readElapsed() });
    }, Math.max(0, serviceMs + holdMs - readElapsed()));
    return () => window.clearTimeout(timer);
  }, [dispatch, phase, play, readElapsed, recipeId, roundRecipeIndex, serviceMs, tutorial]);

  useEffect(() => {
    const action = tutorialWord
      ? { type: "select-word", tokenId: tutorialWord } as const
      : tutorialReagent ? { type: "select-reagent", reagent: tutorialReagent } as const : null;
    if (!action) return;
    const timer = window.setTimeout(
      () => dispatch({ ...action, elapsedMs: readElapsed() }),
      firstWord ? FIRST_TUTORIAL_MOVE_MS : tutorialDelay,
    );
    return () => window.clearTimeout(timer);
  }, [dispatch, firstWord, readElapsed, recipeId, tutorialDelay, tutorialReagent, tutorialWord]);

  if (sentences.length === 0) {
    return <p className="p-6 text-center font-semibold">บทเรียนนี้ยังไม่มีประโยคสำหรับปรุงยา</p>;
  }

  if (!round) {
    return autoStart ? <GameAssetLoading /> : (
      <GameStartScreen
        gameTitle="ร้านยาวิเศษ"
        gameSubtitle="เรียงประโยคและปรุงยา"
        vocabulary={sentences}
        instructions={INSTRUCTIONS}
        icon={Beaker}
        startButtonText="เริ่มสาธิต"
        onStart={play}
      />
    );
  }

  if (ended) {
    return (
      <div className="grid h-full place-items-center overflow-y-auto p-4">
        <section className="arcade-hud-panel flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
          <CircleCheck className="size-8 text-[var(--arcade-accent)]" aria-hidden="true" />
          <h2 className="text-xl font-bold sm:text-2xl">จบรอบสาธิต</h2>
          <dl className="flex items-center justify-center gap-6 font-semibold tabular-nums">
            <div><dt>คะแนน</dt><dd>{round.score} / {MAX_GAME_POINTS}</dd></div>
            <div><dt>เสิร์ฟแล้ว</dt><dd>{round.served}</dd></div>
          </dl>
          <Button className="min-h-11" onClick={play}>
            <RotateCcw className="size-4" aria-hidden="true" /> เล่นสาธิตอีกครั้ง
          </Button>
        </section>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {tutorial && <TutorialNote phase={round.phase} />}
      <div className="min-h-0 flex-1">
        <PotionLabBoard
          round={round}
          seconds={seconds}
          interactive={!tutorial}
          highlightedId={tutorialWord ?? tutorialReagent}
          onSelectWord={(tokenId) => dispatch({ type: "select-word", tokenId, elapsedMs: readElapsed() })}
          onSelectReagent={(reagent) => dispatch({ type: "select-reagent", reagent, elapsedMs: readElapsed() })}
        />
      </div>
    </div>
  );
}
