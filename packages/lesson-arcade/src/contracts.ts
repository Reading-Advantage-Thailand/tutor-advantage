export type ArcadeGameId =
  | "dragon-flight"
  | "wizard-vs-zombie"
  | "enchanted-library"
  | "rune-match"
  | "castle-defense"
  | "potion-rush"
  | "rune-forge-chamber";

export const LESSON_ARCADE_IDS: readonly ArcadeGameId[] = [
  "dragon-flight", "wizard-vs-zombie", "enchanted-library",
  "rune-match", "castle-defense", "potion-rush", "rune-forge-chamber",
];

export function isLessonArcadeGame(id?: string | null): id is ArcadeGameId {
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
export const LIBRARY_OUTCOME_LABEL = "ผลการกู้หนังสือ";
export const RUNE_OUTCOME_LABEL = "ผลการต่อสู้";
export const RUNE_ENDINGS = {
  victory: "เอาชนะผู้พิทักษ์แล้ว!", defeat: "พลังหัวใจหมดแล้ว", time: "หมดเวลา",
  stopped: "ครูจบรอบ", empty: "ต้องมีคำแปลต่างกันอย่างน้อย 2 คำ",
} as const;

export function getArcadeRoundDuration(id: string | null | undefined, _wordCount?: number) {
  return id === "dragon-flight"
    ? 5_000 * DRAGON_GATE_COUNT + DRAGON_FIRST_GATE_BONUS_MS
    : 60_000;
}

const SPRITES: Record<ArcadeGameId, readonly string[]> = {
  "dragon-flight": ["actor", "companion", "secondary", "object", "expression-joy", "expression-surprise", "expression-salute"],
  "wizard-vs-zombie": ["actor", "secondary", "object", "effect"],
  "enchanted-library": ["room", "cast"],
  "rune-match": ["arena", "cast"],
  "castle-defense": ["battlefield", "defenders"],
  "potion-rush": ["workshop"],
  "rune-forge-chamber": ["actor", "anvil", "relic", "ember"],
};

// Game art is cached by URL in the tutor app. Revision the cover and the in-game art together.
const ART_REVISION: Partial<Record<ArcadeGameId, string>> = {
  "castle-defense": "bridge-to-keep",
  "enchanted-library": "moonlit-reading-room",
  "rune-match": "prism-observatory",
};

export function getArcadeAsset(id: ArcadeGameId, name: string) {
  const stem = name.replace(/\.webp$/, "");
  const revision = ART_REVISION[id];
  const runeEnding = id === "rune-match" && (stem === "victory" || stem === "defeat");
  const folder = revision && (stem === "cover" || SPRITES[id].includes(stem) || runeEnding) ? revision + "/" : "";
  return `/games/v3/${id}/${folder}${stem}.webp`;
}

export function getArcadePreloadAssets(id: ArcadeGameId, landscape: boolean) {
  if (id === "potion-rush" || ART_REVISION[id]) return SPRITES[id].map((name) => getArcadeAsset(id, name));
  return [landscape ? "wide" : "portrait", ...SPRITES[id]].map((name) => getArcadeAsset(id, name));
}

export const ARCADE_COPY: Record<ArcadeGameId, { description: string; steps: readonly string[] }> = {
  "dragon-flight": {
    description: "ปัดเข้าประตูคำแปล แล้วพาฝูงมังกรฝ่าม่านพายุ",
    steps: ["ปัดไปทางคำแปล หรือแตะปุ่มซ้ายหรือขวา", "ผ่านประตู 10 ข้อ ประตูแรกมีเวลาอ่านเพิ่ม 2 วินาที", "ตอบถูกแต่ละข้อได้ 1 แต้มและช่วยมังกร 1 ตัว แล้วพาฝูงบินฝ่าม่านพายุ"],
  },
  "wizard-vs-zombie": {
    description: "พ่อมดวิ่งหนีฝูงซอมบี้ แตะคำแปลเพื่อผ่านสิ่งกีดขวางและเติมรูนให้ครบบท",
    steps: ["พ่อมดวิ่งเอง พอเจอสิ่งกีดขวาง ให้อ่านคำอังกฤษแล้วแตะคำแปล", "ตอบถูกครั้งแรกได้ 1 แต้มกับ 1 รูน ถ้าพลาด ซอมบี้จะเข้ามาใกล้ คำนั้นจะกลับมาให้แก้เพื่อเก็บรูน", "เก็บรูนให้ครบภายใน 60 วินาทีก่อนถูกจับ พ่อมดจะหันกลับไปร่ายคาถาสลายฝูง"],
  },
  "enchanted-library": {
    description: "ช่วยนกฮูกเก็บหนังสือให้ทันก่อนโคมดับ แต่ละคำเลือกได้ครั้งเดียว",
    steps: ["อ่านคำอังกฤษแล้วแตะหนังสือคำแปล เลือกถูกได้ 1 แต้ม และสัตว์กระดาษจะออกมาจากเล่มที่ช่วยไว้",
      "เริ่มด้วยไฟ 3 ดวง เลือกผิดไฟดับ 1 ดวง ถ้าไม่แน่ใจ ขอผ่านได้ 1 ครั้งเพื่อรักษาไฟ",
      "ตอบถูกติดกัน 3 คำจะได้กลุ่มดาวบนหน้าต่าง และจุดไฟที่ดับคืนได้ 1 ดวง"],
  },
  "rune-match": {
    description: "จับคู่รูนคำอังกฤษกับคำแปล ยิงผลึกของผู้พิทักษ์ หรือกางโล่สะท้อนเวทกลับไป",
    steps: ["แตะคำอังกฤษหนึ่งคำ แล้วแตะคำแปลที่ตรงกัน เลือกคำแปลได้ครั้งเดียวต่อกระดาน",
      "จับคู่ถูกเพื่อยิงผลึก ถ้าผู้พิทักษ์กำลังง้างแขน รูนจะกางโล่สะท้อนเวทให้อัตโนมัติ",
      "ทำลายผลึกให้ครบ 10 ชิ้นก่อนหมดเวลา จับคู่ผิดเสียหัวใจ 1 ดวง คำที่พลาดกลับมาให้แก้ได้ แต้ม Lesson มาจากคู่ที่ถูกครั้งแรก"],
  },
  "castle-defense": {
    description: "เรียงประโยคให้ทันเวลา แล้วอัปเกรดป้อมให้ยิงศัตรูตามทาง",
    steps: ["ศัตรูข้ามสะพานด้านบน แล้วเดินลงมาตามถนนสู่ปราสาทด้านล่าง", "แตะคำอังกฤษให้เป็นประโยคก่อนหมดเวลา ป้อมจะยิงศัตรูให้เอง", "เรียงครบแล้วเลือกอัปเกรดป้อมซ้ายหรือป้อมขวา"],
  },
  "potion-rush": {
    description: "เลือกคำจากสายพาน ใส่หม้อตามใบสั่ง แล้วส่งขวดยาให้ลูกค้า",
    steps: ["อ่านใบสั่ง แล้วแตะหรือลากวัตถุดิบคำศัพท์ลงหม้อตามลำดับประโยค", "ถ้าใส่ผิด ให้เทหม้อทิ้งแล้วลองเรียงใบสั่งเดิมอีกครั้ง", "เมื่อยาพร้อม ลากขวดไปหาลูกค้าหรือแตะเสิร์ฟยาเพื่อรับคนถัดไป"],
  },
  "rune-forge-chamber": {
    description: "แตะรูนคำศัพท์เรียงประโยคบนทั่งเวทมนตร์ เพื่อหลอมศาสตราคริสตัลให้สมบูรณ์",
    steps: [
      "อ่านแบบพิมพ์ภาษาไทย แล้วแตะรูนคำอังกฤษตามลำดับประโยค (ใช้ปุ่ม 1–9 ได้)",
      "แตะถูกแต่ละคำค้อนจะตีเร่งไฟเตาหลอมและขึ้นรูปศาสตรา ถ้าแตะผิดไม่เสียคำที่หลอมไว้",
      "เรียงครบประโยคเพื่อชุบศาสตราขึ้นแท่นสะสม แล้วหลอมชิ้นต่อไปให้ทัน 60 วินาที",
    ],
  },
};
