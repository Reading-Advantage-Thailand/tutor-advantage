export type ArcadeGameId =
  | "dragon-flight"
  | "wizard-vs-zombie"
  | "enchanted-library"
  | "rune-match"
  | "castle-defense"
  | "potion-rush";

export const LESSON_ARCADE_IDS = ["dragon-flight", "wizard-vs-zombie", "castle-defense", "potion-rush"] as const satisfies readonly ArcadeGameId[];

type SharedArcadeGameId = typeof LESSON_ARCADE_IDS[number];

export function isLessonArcadeGame(id?: string | null): id is SharedArcadeGameId {
  return LESSON_ARCADE_IDS.some((game) => game === id);
}

export type ArcadeItem = {
  id?: string;
  term: string;
  translation?: string;
  thaiTranslation?: string;
  audioUrl?: string;
  definition?: string;
};

export type ArcadeRecap = readonly { label: string; value: string }[];

export type ArcadeRoundResult = {
  correctAnswers: number;
  totalAttempts: number;
  durationMs: number;
  outroMs?: number;
  potionRush?: { served: number; serviceMs: number | null };
  review?: { heading: string; missed: { term: string; meaning: string }[] };
  recap?: ArcadeRecap;
};

export type ArcadeGameProps = {
  items: readonly ArcadeItem[];
  seed: number;
  elapsedMs: number;
  durationMs: number;
  ended: boolean;
  mode: "play" | "teacher" | "tutorial";
  getElapsedMs: () => number;
  audioEnabled: boolean;
  onComplete: (result: ArcadeRoundResult) => void;
  onDemoComplete?: () => void;
  /** A built-in Solo practice can start the Lesson clock once its example is complete. */
  onPracticeComplete?: () => void;
};

export const DRAGON_FIRST_GATE_BONUS_MS = 2_000;
export const DRAGON_GATE_COUNT = 10;

export function getArcadeRoundDuration(id: string | null | undefined, _wordCount?: number) {
  return id === "dragon-flight"
    ? 5_000 * DRAGON_GATE_COUNT + DRAGON_FIRST_GATE_BONUS_MS
    : 60_000;
}

const SPRITES: Partial<Record<ArcadeGameId, readonly string[]>> = {
  "dragon-flight": ["actor", "companion", "secondary", "object", "expression-joy", "expression-surprise", "expression-salute"],
  "wizard-vs-zombie": ["actor", "secondary", "object", "effect"],
  "castle-defense": ["battlefield", "defenders"],
  "potion-rush": ["workshop"],
};

// Game art is cached by URL in the tutor app. Revision the cover and the in-game art together.
const ART_REVISION: Partial<Record<ArcadeGameId, string>> = {
  "castle-defense": "bridge-to-keep",
};

export function getArcadeAsset(id: ArcadeGameId, name: string) {
  const stem = name.replace(/\.webp$/, "");
  const revision = ART_REVISION[id];
  const folder = revision && (stem === "cover" || SPRITES[id]?.includes(stem)) ? revision + "/" : "";
  return `/games/v3/${id}/${folder}${stem}.webp`;
}

export function getArcadePreloadAssets(id: ArcadeGameId, landscape: boolean) {
  const sprites = SPRITES[id];
  if (!sprites) return [];
  if (id === "potion-rush" || ART_REVISION[id]) return sprites.map((name) => getArcadeAsset(id, name));
  return [landscape ? "wide" : "portrait", ...sprites].map((name) => getArcadeAsset(id, name));
}

export const ARCADE_COPY: Record<SharedArcadeGameId, { description: string; steps: readonly string[] }> = {
  "dragon-flight": {
    description: "ปัดเข้าประตูคำแปล แล้วพาฝูงมังกรฝ่าม่านพายุ",
    steps: ["ปัดไปทางคำแปล หรือแตะปุ่มซ้ายหรือขวา", "ผ่านประตู 10 ข้อ ประตูแรกมีเวลาอ่านเพิ่ม 2 วินาที", "ตอบถูกแต่ละข้อได้ 1 แต้มและช่วยมังกร 1 ตัว แล้วพาฝูงบินฝ่าม่านพายุ"],
  },
  "wizard-vs-zombie": {
    description: "พ่อมดวิ่งหนีฝูงซอมบี้ แตะคำแปลเพื่อผ่านสิ่งกีดขวางและเติมรูนให้ครบบท",
    steps: ["พ่อมดวิ่งเอง พอเจอสิ่งกีดขวาง ให้อ่านคำอังกฤษแล้วแตะคำแปล", "ตอบถูกครั้งแรกได้ 1 แต้มกับ 1 รูน ถ้าพลาด ซอมบี้จะเข้ามาใกล้ คำนั้นจะกลับมาให้แก้เพื่อเก็บรูน", "เก็บรูนให้ครบภายใน 60 วินาทีก่อนถูกจับ พ่อมดจะหันกลับไปร่ายคาถาสลายฝูง"],
  },
  "castle-defense": {
    description: "เรียงประโยคให้ทันเวลา แล้วอัปเกรดป้อมให้ยิงศัตรูตามทาง",
    steps: ["ศัตรูข้ามสะพานด้านบน แล้วเดินลงมาตามถนนสู่ปราสาทด้านล่าง", "แตะคำอังกฤษให้เป็นประโยคก่อนหมดเวลา ป้อมจะยิงศัตรูให้เอง", "เรียงครบแล้วเลือกอัปเกรดป้อมซ้ายหรือป้อมขวา"],
  },
  "potion-rush": {
    description: "เลือกคำจากสายพาน ใส่หม้อตามใบสั่ง แล้วส่งขวดยาให้ลูกค้า",
    steps: ["อ่านใบสั่ง แล้วแตะหรือลากวัตถุดิบคำศัพท์ลงหม้อตามลำดับประโยค", "ถ้าใส่ผิด ให้เทหม้อทิ้งแล้วลองเรียงใบสั่งเดิมอีกครั้ง", "เมื่อยาพร้อม ลากขวดไปหาลูกค้าหรือแตะเสิร์ฟยาเพื่อรับคนถัดไป"],
  },
};
