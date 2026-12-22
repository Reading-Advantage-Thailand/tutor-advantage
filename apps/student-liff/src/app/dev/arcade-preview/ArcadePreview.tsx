"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { LazyArcadeRuntime } from "@/components/lesson/gameRegistry";
import type { LiveLessonGameCategory } from "@/lib/liveLessonGames";

const ARTICLE = {
  words: [
    { id: "w1", vocabulary: "forest", translation: "ป่า" },
    { id: "w2", vocabulary: "ancient", translation: "โบราณ" },
    { id: "w3", vocabulary: "journey", translation: "การเดินทาง" },
    { id: "w4", vocabulary: "crystal", translation: "คริสตัล" },
    { id: "w5", vocabulary: "dragon", translation: "มังกร" },
    { id: "w6", vocabulary: "shield", translation: "โล่" },
  ],
  sentences: [
    { id: "s1", sentence: "The dragon flew over the forest", translation: "มังกรบินข้ามป่า" },
    { id: "s2", sentence: "We started a long journey", translation: "เราเริ่มการเดินทางที่ยาวไกล" },
  ],
};

const STRESS_ARTICLE = {
  words: [
    { id: "w1", vocabulary: "coast", translation: "ชายฝั่ง" },
    { id: "w2", vocabulary: "shore", translation: "ชายฝั่ง" },
    { id: "w3", vocabulary: "thoughtful", translation: "ที่คิดถึงความรู้สึกของผู้อื่นอย่างรอบคอบ" },
  ],
  sentences: [
    {
      id: "s1",
      sentence: "The children walk past the quiet library and bring their books to the classroom before the first lesson begins",
      translation: "เด็ก ๆ เดินผ่านห้องสมุดที่เงียบสงบและนำหนังสือเข้าห้องเรียนก่อนเริ่มบทเรียนแรก",
    },
  ],
};

const ENGLISH_ARTICLE = {
  sentences: [{ id: "english1", sentence: "We started a long journey" }],
};

const WIZARD_STRESS_ARTICLE = {
  words: [
    { vocabulary: "thoughtful", translation: "ที่คิดถึงความรู้สึกของผู้อื่นอย่างรอบคอบ" },
    { vocabulary: "reflection", translation: "ภาพที่มองเห็นสะท้อนกลับมาจากผิวน้ำหรือกระจก" },
    { vocabulary: "flutter", translation: "การกระพือปีกหรือขยับขึ้นลงเบา ๆ อย่างรวดเร็ว" },
  ],
};

function Preview() {
  const params = useSearchParams();
  const gameId = params.get("game") || "dragon-flight";
  const defaultCategory = gameId === "castle-defense" || gameId === "potion-rush" || gameId === "rune-forge-chamber" ? "sentence" : "vocabulary";
  const category = (params.get("category") || defaultCategory) as LiveLessonGameCategory;
  const fixture = params.get("content");
  const articleData = fixture === "long" ? STRESS_ARTICLE : fixture === "english" ? ENGLISH_ARTICLE
    : fixture === "wizard-long" ? WIZARD_STRESS_ARTICLE : ARTICLE;
  const [result, setResult] = useState<string | null>(null);
  const hasIllustratedResult = gameId === "wizard-vs-zombie" || gameId === "enchanted-library" || gameId === "rune-match";

  return (
    <div className="relative h-dvh">
      {result ? (
        <p data-testid="arcade-result" className={hasIllustratedResult ? "sr-only" : "fixed top-2 left-2 z-[100] rounded bg-black/70 px-2 py-1 text-xs text-white"}>
          {result}
        </p>
      ) : null}
      {/* Inline onComplete on purpose: mirrors the play page, which passes a new callback every render. */}
      <LazyArcadeRuntime
        gameId={gameId}
        category={category}
        articleData={articleData}
        autoStart={params.get("start") !== "practice"}
        restartOnComplete={false}
        onComplete={(r) => setResult(JSON.stringify(r))}
      />
    </div>
  );
}

/** Dev-only QA screen mounting any live-lesson arcade game through the real runtime (?game=dragon-flight). */
export function ArcadePreview() {
  return (
    <Suspense fallback={null}>
      <Preview />
    </Suspense>
  );
}
