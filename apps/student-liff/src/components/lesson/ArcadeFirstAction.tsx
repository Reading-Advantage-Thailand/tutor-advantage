"use client";

import dynamic from "next/dynamic";
import { isLessonArcadeGame } from "@tutor-advantage/lesson-arcade";

const DragonFlightPractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/dragon-flight").then((module) => module.DragonFlightPractice),
  {
    ssr: false,
    loading: () => <p role="status" className="grid h-full place-items-center bg-[#102b35] p-4 text-white">กำลังโหลดสนามซ้อม</p>,
  },
);

const WizardPractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/wizard-vs-zombie").then((module) => module.WizardPractice),
  {
    ssr: false,
    loading: () => <p role="status" className="grid h-full place-items-center bg-[#171c2e] p-4 text-white">กำลังโหลดสนามซ้อม</p>,
  },
);

const PotionPractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/potion-rush").then((module) => module.PotionPractice),
  { ssr: false, loading: () => <p role="status">กำลังเปิดร้านยา</p> },
);

const CastlePractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/castle-defense").then((module) => module.CastlePractice),
  { ssr: false, loading: () => <p role="status">กำลังเปิดสนามป้องกันปราสาท</p> },
);

const LibraryPractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/enchanted-library").then((module) => module.LibraryPractice),
  { ssr: false, loading: () => <p role="status">กำลังเปิดห้องสมุด</p> },
);

const RunePractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/rune-match").then((module) => module.RunePractice),
  { ssr: false, loading: () => <p role="status">กำลังเปิดลานประลองรูน</p> },
);

const RuneForgePractice = dynamic(
  () => import("@tutor-advantage/lesson-arcade/rune-forge-chamber").then((module) => module.RuneForgePractice),
  { ssr: false, loading: () => <p role="status">กำลังเปิดเตาหลอมรูน</p> },
);

export function ArcadeFirstAction({ gameId, onComplete, autoDemo }: {
  gameId?: string | null;
  onComplete?: () => void;
  autoDemo?: boolean;
}) {
  if (!isLessonArcadeGame(gameId)) return null;
  const practice = {
    "dragon-flight": DragonFlightPractice,
    "wizard-vs-zombie": WizardPractice,
    "potion-rush": PotionPractice,
    "castle-defense": CastlePractice,
    "enchanted-library": LibraryPractice,
    "rune-match": RunePractice,
    "rune-forge-chamber": RuneForgePractice,
  };
  const Practice = practice[gameId];
  return (
    <section aria-label="ตัวอย่างการเล่น" data-testid="arcade-first-action" className="h-full min-h-0">
      <Practice autoDemo={autoDemo} onComplete={onComplete} />
    </section>
  );
}
