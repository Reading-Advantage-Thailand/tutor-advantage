"use client";

import React, { useEffect, useState } from "react";
import { EnchantedLibraryGame } from "@/components/games/vocabulary/enchanted-library/EnchantedLibraryGame";
import { BookOpen, Compass, Shield, Sparkles, CheckCircle2, Ghost } from "lucide-react";
import { hasUsableVocabulary } from "@/lib/games/lessonContent";
import { TeachingEndCard } from "./TeachingEndCard";
import { TEACHING_STAGE_HEIGHT, useStageScale } from "./teachingStageSize";

export type EnchantedLibraryTeachingWord = {
  term: string;
  translation: string;
};

type TeachingMode = "teacher" | "tutorial";

type EnchantedLibraryTeachingGameProps = {
  vocabulary: EnchantedLibraryTeachingWord[];
  mode: TeachingMode;
  fullscreen?: boolean;
};

const FALLBACK_WORDS: EnchantedLibraryTeachingWord[] = [
  { term: "explore", translation: "สำรวจ" },
  { term: "ancient", translation: "เก่าแก่" },
  { term: "journey", translation: "การเดินทาง" },
  { term: "mystery", translation: "ปริศนา" },
];

const TUTORIAL_STEPS = [
  {
    step: 1,
    title: "1. อ่านคำศัพท์ภาษาอังกฤษเป้าหมาย",
    detail: "สังเกตกล่องหาคำแปลด้านบน เพื่อเตรียมหาคำแปลภาษาไทย",
    icon: Sparkles,
  },
  {
    step: 2,
    title: "2. บังคับจอมเวทด้วยปุ่มทิศทาง",
    detail: "สังเกตปุ่มทิศทางด้านล่างจะเรืองแสงสีฟ้าและขยับตามทิศทาง ขึ้น-ลง-ซ้าย-ขวา",
    icon: Compass,
  },
  {
    step: 3,
    title: "3. ค้นหาแท่นหนังสือคำแปลภาษาไทย",
    detail: "อ่านป้ายคำแปลใต้หนังสือแต่ละเล่ม (หนังสือจริงมีวงแหวนสีทองล้อมรอบ)",
    icon: BookOpen,
  },
  {
    step: 4,
    title: "4. เดินชนหนังสือเพื่อสะสมคะแนนและมานา",
    detail: "ชนเล่มที่ถูกตั้งแต่ครั้งแรกจึงได้คะแนน ✨ ถ้าชนเล่มผิด เกมจะบอกคำตอบแล้วถามคำนั้นอีกครั้งตอนท้าย",
    icon: CheckCircle2,
  },
  {
    step: 5,
    title: "5. สังเกตและระวังผีวิญญาณสปีริต",
    detail: "ป้าย ผี! บอกทิศที่ผีจะมา หากโดนชน มานาลดและจอมเวทชะงักครู่หนึ่ง แต่เกมไม่จบ เกมจบเมื่อหมดเวลาหรือเก็บครบ",
    icon: Ghost,
  },
  {
    step: 6,
    title: "6. กดปุ่มโล่เปิดเกราะกางบาเรีย",
    detail: "สังเกตปุ่มโล่มุมขวาล่างจะเรืองแสงสีฟ้า กดเพื่อกางบาเรียป้องกันตัว",
    icon: Shield,
  },
];

export function EnchantedLibraryTeachingGame({ vocabulary, mode, fullscreen = false }: EnchantedLibraryTeachingGameProps) {
  const words = React.useMemo(() => {
    const usable = vocabulary.filter((w) => w.term && w.translation);
    return hasUsableVocabulary(usable) ? usable : FALLBACK_WORDS;
  }, [vocabulary]);

  const { stageRef, scale } = useStageScale<HTMLDivElement>();
  const [key, setKey] = useState(0);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [roundEnd, setRoundEnd] = useState<{ heading: string; words: number } | null>(null);

  useEffect(() => {
    if (mode !== "tutorial") return;
    const interval = setInterval(() => {
      setTutorialStep((prev) => (prev + 1) % TUTORIAL_STEPS.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [mode]);

  const formattedVocab = React.useMemo(() => {
    return words.map((w, idx) => ({
      id: `word-${idx}`,
      term: w.term,
      translation: w.translation,
    }));
  }, [words]);

  const currentStep = TUTORIAL_STEPS[tutorialStep];
  const StepIcon = currentStep.icon;
  const tutorialCardRef = React.useRef<HTMLDivElement>(null);

  return (
    <div
      ref={stageRef}
      // The game sizes its stage to this frame, so the frame needs a definite
      // height: a board-shaped (4:3) stage capped to the screen inline, or the
      // remaining presenter stage in fullscreen.
      className={`relative isolate w-full overflow-hidden bg-slate-950 text-white ${
        fullscreen
          ? "h-full min-h-[360px] flex-1 rounded-none shadow-none"
          : `${TEACHING_STAGE_HEIGHT} rounded-[32px] shadow-2xl`
      }`}
      data-testid={`enchanted-library-${mode}`}
      data-arcade-skin={!roundEnd ? "enchanted-library" : undefined}
    >
      {roundEnd ? (
        <>
          <div className="absolute inset-0 bg-[url('/games/cover/enchanted-library-cover.webp')] bg-cover bg-center" />
          <TeachingEndCard
            title={roundEnd.heading}
            detail={`ถูกตั้งแต่ครั้งแรก ${roundEnd.words} คำ`}
            scale={scale}
            onReplay={() => {
              setRoundEnd(null);
              setKey((k) => k + 1);
            }}
          />
        </>
      ) : (
        <EnchantedLibraryGame
          key={key}
          vocabulary={formattedVocab as any}
          difficulty="normal"
          onDifficultyChange={() => {}}
          rankings={{ easy: [], normal: [], hard: [], extreme: [] }}
          autoStart={true}
          tutorialMode={mode === "tutorial"}
          tutorialStep={tutorialStep}
          fullscreen={fullscreen}
          presenterScale={scale}
          tutorialCardRef={mode === "tutorial" ? tutorialCardRef : undefined}
          // The demo stops at the end of its round and the tutor replays when ready.
          onComplete={(results) => {
            if (mode === "tutorial") setKey((k) => k + 1);
            else setRoundEnd({ heading: results.review?.heading ?? "จบรอบ", words: results.correctAnswers ?? 0 });
          }}
        />
      )}

      {mode === "tutorial" && (
        <div className="absolute top-3 left-1/2 z-[70] w-full max-w-[min(100%,calc(36rem*var(--stage-scale)))] -translate-x-1/2 px-4 pointer-events-none" style={{ "--stage-scale": scale } as React.CSSProperties}>
          <div ref={tutorialCardRef} style={{ zoom: scale }} className="arcade-hud-panel flex items-center gap-3.5 rounded-2xl p-3.5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--arcade-accent)] text-[var(--arcade-ink)]">
              <StepIcon size={22} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-[var(--arcade-accent)]">
                  ขั้นตอนที่ {tutorialStep + 1} / {TUTORIAL_STEPS.length}
                </span>
              </div>
              <p className="mt-0.5 text-base font-black text-white leading-tight">{currentStep.title}</p>
              <p className="text-xs font-semibold text-white/70 leading-snug">{currentStep.detail}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {TUTORIAL_STEPS.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setTutorialStep(idx)}
                  aria-label={`ขั้นตอนที่ ${idx + 1}`}
                  aria-current={idx === tutorialStep ? "step" : undefined}
                  className="pointer-events-auto flex size-5 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--arcade-accent)]"
                >
                  <span aria-hidden="true" className={`h-2 rounded-full ${
                    idx === tutorialStep ? "w-4 bg-[var(--arcade-accent)]" : "w-2 bg-white/30"
                  }`} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
