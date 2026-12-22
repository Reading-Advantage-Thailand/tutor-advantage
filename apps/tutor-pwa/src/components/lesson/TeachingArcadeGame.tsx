"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { getArcadeRoundDuration, type ArcadeGameId, type ArcadeGameProps, type ArcadeItem } from "@tutor-advantage/lesson-arcade";
import { hasUsableSentences, hasUsableVocabulary } from "@/lib/games/lessonContent";
import { getGameById } from "@/lib/liveLessonGames";
import { demoOrders, walkthroughOrders } from "./demoContent";
import { TEACHING_STAGE_HEIGHT } from "./teachingStageSize";

type TeachingArcadeProps = {
  vocabulary: ArcadeItem[];
  mode: "teacher" | "tutorial";
  fullscreen?: boolean;
  teacherDemoCompleted?: boolean;
  onTeacherDemoComplete?: () => void;
};

const EXAMPLE_WORDS: (ArcadeItem & { translation: string })[] = [
  { term: "library", translation: "ห้องสมุด" },
  { term: "flower", translation: "ดอกไม้" },
  { term: "book", translation: "หนังสือ" },
  { term: "mountain", translation: "ภูเขา" },
];
const EXAMPLE_SENTENCES: ArcadeItem[] = [
  { term: "Students read the article carefully", thaiTranslation: "นักเรียนอ่านบทความอย่างละเอียด" },
  { term: "The teacher asks a question", thaiTranslation: "คุณครูถามคำถาม" },
];
const noLessonSubmission = () => undefined;

function TeachingRound({ Game, gameId, items, mode, onDemoComplete }: {
  Game: ComponentType<ArcadeGameProps>;
  gameId: ArcadeGameId;
  items: readonly ArcadeItem[];
  mode: TeachingArcadeProps["mode"];
  onDemoComplete?: () => void;
}) {
  const durationMs = getArcadeRoundDuration(gameId, items.length);
  const [elapsedMs, setElapsedMs] = useState(0);
  const start = useRef<number | null>(null);
  const getElapsedMs = useCallback(() => start.current === null ? 0
    : Math.min(durationMs, Math.max(0, Math.floor(performance.now() - start.current))), [durationMs]);

  useEffect(() => {
    start.current = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = getElapsedMs();
      setElapsedMs(elapsed);
      if (elapsed >= durationMs) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [durationMs, getElapsedMs]);

  return (
    <Game
      items={items}
      seed={4353}
      elapsedMs={elapsedMs}
      durationMs={durationMs}
      ended={elapsedMs >= durationMs}
      mode={mode}
      getElapsedMs={getElapsedMs}
      audioEnabled={false}
      onComplete={noLessonSubmission}
      onDemoComplete={onDemoComplete}
    />
  );
}

export function createTeachingArcadeGame(gameId: ArcadeGameId, Game: ComponentType<ArcadeGameProps>) {
  const isSentence = gameId === "castle-defense" || gameId === "potion-rush" || gameId === "rune-forge-chamber";
  return function TeachingArcadeGame({ vocabulary, mode, fullscreen, teacherDemoCompleted, onTeacherDemoComplete }: TeachingArcadeProps) {
    const [replay, setReplay] = useState(0);
    const items = useMemo(() => {
      if (!isSentence) {
        const lesson = vocabulary.map((word) => ({ ...word, translation: word.translation ?? "" }));
        return hasUsableVocabulary(lesson) ? lesson : EXAMPLE_WORDS;
      }
      const sentences = demoOrders(vocabulary).map((sentence) => ({ ...sentence, translation: sentence.translation ?? "" }));
      const source = hasUsableSentences(sentences) ? sentences : EXAMPLE_SENTENCES;
      return mode === "tutorial" ? walkthroughOrders(source) : source;
    }, [mode, vocabulary]);
    const completedBeforeMount = useRef(mode === "teacher" && teacherDemoCompleted);
    return (
      <div className={`relative isolate min-h-0 w-full overflow-hidden bg-slate-950 ${fullscreen ? "h-full flex-1" : TEACHING_STAGE_HEIGHT + " rounded-xl"}`} data-testid={`${gameId}-${mode}`}>
        {completedBeforeMount.current && replay === 0 ? (
          <div className="grid h-full place-content-center gap-4 p-6 text-center text-white">
            <p className="font-bold">สาธิต {getGameById(gameId)?.title} สำเร็จแล้ว</p>
            <button type="button" className="min-h-12 rounded-lg bg-white px-4 font-bold text-slate-950" onClick={() => setReplay(1)}>
              เล่นเดโมอีกครั้ง
            </button>
          </div>
        ) : (
          <TeachingRound key={`${mode}-${replay}`} Game={Game} gameId={gameId} items={items} mode={mode}
            onDemoComplete={mode === "teacher" && !teacherDemoCompleted ? onTeacherDemoComplete : undefined}
          />
        )}
      </div>
    );
  };
}

export type { TeachingArcadeProps };
