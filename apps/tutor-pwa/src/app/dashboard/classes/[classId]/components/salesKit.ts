/**
 * Pure helpers for the Tutor Sales Kit (public preview links, seat scarcity,
 * and ready-to-share Thai copy templates). No `@/` imports so root vitest runs cleanly.
 */

export interface SalesKitClassInfo {
  classId: string;
  name: string;
  book: string;
  cefr: string;
  schedule: string;
  price: number;
  students: number;
  maxStudents: number;
  tutorName: string;
}

export type SalesTemplateId = "parent" | "short" | "urgency";

export interface SalesTemplate {
  id: SalesTemplateId;
  text: string;
}

export interface SeatAvailability {
  filled: number;
  max: number;
  remaining: number;
  isAlmostFull: boolean;
  isFull: boolean;
}

/** Builds the public SSR course preview URL (`.../courses/[classId]`) with OpenGraph image & card. */
export function buildPublicCourseUrl(classId: string, studentAppOrigin: string): string {
  const cleanOrigin = studentAppOrigin.replace(/\/+$/, "");
  return `${cleanOrigin}/courses/${encodeURIComponent(classId)}`;
}

/** Computes remaining seat availability and scarcity flags from enrolled vs max students. */
export function computeSeatAvailability(students: number, maxStudents: number): SeatAvailability {
  const filled = Math.max(0, Math.floor(students || 0));
  const max = Math.max(0, Math.floor(maxStudents || 0));
  const remaining = Math.max(0, max - filled);
  const isFull = max > 0 && remaining === 0;
  const isAlmostFull = max > 0 && remaining > 0 && remaining <= 2;
  return { filled, max, remaining, isAlmostFull, isFull };
}

function formatPriceTHB(price: number): string {
  const rounded = Math.round(price || 0);
  if (rounded <= 0) return "เรียนฟรี (คลาสทดลอง)";
  return `฿${rounded.toLocaleString("en-US")}`;
}

/** Generates 3 polite, emoji-free Thai sales templates pre-filled with real class details. */
export function buildSalesTemplates(info: SalesKitClassInfo, targetUrl: string): SalesTemplate[] {
  const seats = computeSeatAvailability(info.students, info.maxStudents);
  const levelLine = info.cefr ? `${info.book} (${info.cefr})` : info.book;
  const scheduleLine = info.schedule && info.schedule !== "ยังไม่ได้กำหนด" ? info.schedule : "นัดเวลาตามตารางของคลาส";
  const priceText = formatPriceTHB(info.price);
  const tutorLine = info.tutorName ? `สอนโดย ${info.tutorName}` : "สอนโดยติวเตอร์ของ Tutor Advantage";

  const seatNote = seats.isFull
    ? "ขณะนี้ที่นั่งเต็มแล้ว"
    : seats.max > 0
      ? `รับจำนวนจำกัด (ว่างอีก ${seats.remaining} จาก ${seats.max} ที่นั่ง)`
      : "เปิดรับสมัครแล้ววันนี้";

  const parentText = [
    `เปิดรับสมัครคลาส "${info.name}"`,
    `หลักสูตรและหนังสือ: ${levelLine}`,
    `ตารางเรียน: ${scheduleLine}`,
    `${tutorLine} · ค่าเรียน ${priceText}`,
    `${seatNote} พร้อมระบบทบทวนคำศัพท์และฝึกพูดกับ AI ใน LINE ให้ผู้ปกครองติดตามพัฒนาการได้ทุกสัปดาห์`,
    `ดูรายละเอียดและสมัครเรียนได้ที่: ${targetUrl}`,
  ].join("\n");

  const shortText = [
    `${info.name} (${levelLine})`,
    `เรียน: ${scheduleLine} | ${priceText}`,
    seats.max > 0 && !seats.isFull ? `ว่างอีก ${seats.remaining} ที่นั่ง · สมัครผ่าน LINE:` : "รายละเอียดคลาสและสมัครเรียน:",
    targetUrl,
  ].join("\n");

  const urgencyLead = seats.isFull
    ? `คลาส "${info.name}" รอบนี้เต็มแล้ว สามารถดูรายละเอียดคลาสได้ที่ลิงก์นี้ครับ/ค่ะ`
    : seats.max > 0
      ? `เหลือเพียง ${seats.remaining} ที่นั่งสุดท้ายสำหรับคลาส "${info.name}" (${levelLine})`
      : `โค้งสุดท้ายรับสมัครคลาส "${info.name}" (${levelLine})`;

  const urgencyText = [
    urgencyLead,
    `ตารางเรียน ${scheduleLine} · ${tutorLine} · ${priceText}`,
    `สนใจสำรองที่นั่งและชำระเงินผ่าน LINE ได้เลยที่: ${targetUrl}`,
  ].join("\n");

  return [
    { id: "parent", text: parentText },
    { id: "short", text: shortText },
    { id: "urgency", text: urgencyText },
  ];
}
