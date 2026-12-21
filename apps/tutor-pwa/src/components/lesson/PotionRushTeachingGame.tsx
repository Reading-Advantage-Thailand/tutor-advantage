"use client";

import { useMemo } from "react";
import PotionRushGame from "@/components/games/sentence/potion-rush/PotionRushGame";
import type { VocabularyItem } from "@/store/useGameStore";
import { demoOrders, walkthroughOrders } from "./demoContent";
import { TEACHING_STAGE_HEIGHT } from "./teachingStageSize";

export type PotionRushTeachingSentence = {
  term: string;
  translation?: string;
  thaiTranslation?: string;
  audioUrl?: string;
};

type PotionRushTeachingGameProps = {
  vocabulary: PotionRushTeachingSentence[];
  mode: "teacher" | "tutorial";
  fullscreen?: boolean;
  teacherDemoCompleted?: boolean;
  onTeacherDemoComplete?: () => void;
};

const FALLBACK_SENTENCES: VocabularyItem[] = [
  {
    term: "Students read the article carefully",
    translation: "นักเรียนอ่านบทความอย่างละเอียด",
    thaiTranslation: "นักเรียนอ่านบทความอย่างละเอียด",
  },
  {
    term: "The teacher asks a follow up question",
    translation: "คุณครูถามคำถามติดตามผลเพิ่มเติม",
    thaiTranslation: "คุณครูถามคำถามติดตามผลเพิ่มเติม",
  },
];

export function PotionRushTeachingGame({
  vocabulary,
  mode,
  fullscreen = false,
  teacherDemoCompleted = false,
  onTeacherDemoComplete,
}: PotionRushTeachingGameProps) {
  const sentences = useMemo(() => {
    const usable = demoOrders(vocabulary).map((sentence) => ({
      ...sentence,
      translation: sentence.translation ?? "",
    }));
    const examples = usable.length > 0 ? usable : FALLBACK_SENTENCES;
    return mode === "tutorial" ? walkthroughOrders(examples).slice(0, 2) : examples;
  }, [mode, vocabulary]);

  return (
    <div
      data-arcade-skin="potion-rush"
      data-testid={mode === "teacher" ? "potion-rush-teacher" : "potion-rush-tutorial"}
      className={"relative isolate w-full overflow-hidden bg-[#203638] text-white " + (
        fullscreen ? "h-full min-h-[340px] flex-1" : TEACHING_STAGE_HEIGHT + " rounded-xl"
      )}
    >
      <PotionRushGame
        key={mode}
        sentences={sentences}
        mode={mode}
        autoStart={mode === "tutorial" || !teacherDemoCompleted}
        onComplete={mode === "teacher" ? onTeacherDemoComplete : undefined}
      />
    </div>
  );
}
