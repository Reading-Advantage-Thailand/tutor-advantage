import { Fragment, type ReactNode } from "react";

/** Non-breaking space keeping numbers attached to their Thai units (e.g., "10:00 น."). */
export const NBSP = "\u00a0";

/**
 * Glues a short trailing word (<= `maxTail` chars) to the preceding word with
 * a non-breaking space so titles never end on a one-character orphan line.
 */
export function noOrphan(text: string | null | undefined, maxTail = 3): string {
  if (!text) return "";
  const trimmed = text.trimEnd();
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 0) return text;
  const tail = trimmed.slice(lastSpace + 1);
  if (tail.length === 0 || tail.length > maxTail) return text;
  return `${trimmed.slice(0, lastSpace)}${NBSP}${tail}`;
}

/** Keeps times in free text (e.g., "18:00 - 19:30 น.") on a single line. */
export function keepTimesTogether(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/(\d{1,2}[:.]\d{2})\s*([-–])\s*(?=\d{1,2}[:.]\d{2})/g, `$1${NBSP}$2${NBSP}`)
    .replace(/(\d)\s+(น\.)/g, `$1${NBSP}$2`);
}

/**
 * Canonical Thai words & phrases that ICU line-breaking commonly splits
 * mid-syllable or mid-compound. Consolidated from student-liff, tutor-pwa,
 * and admin-console. Leftmost longest match wins.
 */
const KEEP_TOGETHER = [
  // Mis-segmented by ICU
  "เช็ก", "อินเทอร์เน็ต", "แชท", "แชทกลุ่ม", "แล้วกด", "แล้วกดลอง", "แล้วกลับ",
  "ยอมรับ", "อายุ", "แพ็กเกจ", "เช็กชื่อ", "คลาวด์", "คอมมิชชัน", "เรทคอมมิชชัน",
  "ค่าคอมมิชชัน", "ค่าคอมมิชชันเร็วขึ้น", "แอดมิน", "ติดต่อแอดมิน", "หรือติดต่อแอดมิน",
  "พาสปอร์ต", "รูปพาสปอร์ต", "รูปหน้าพาสปอร์ต", "เลขพาสปอร์ต", "ลิขสิทธิ์", "คอนเฟตตี",
  // Compounds (student + storytime + tutor + admin)
  "ผู้ปกครอง", "ผู้เรียน", "พร้อมเพย์", "จ่ายเงิน", "การจ่ายเงิน", "ชำระเงิน",
  "แอปธนาคาร", "ต่ำกว่า", "ความสัมพันธ์", "ความปลอดภัย", "ความยินยอม", "ความจริง",
  "ความก้าวหน้า", "การศึกษา", "ตอนนี้", "อีกครั้ง", "สักครู่", "ถูกต้อง", "ยังไม่ถูก",
  "ใช้งาน", "ลงทะเบียน", "เข้าสู่ระบบ", "บทเรียน", "ผลการเรียน", "ผลคะแนน", "คลาสเรียน",
  "ตารางเรียน", "เรียนสด", "ห้องเรียนสด", "คุณครู", "ทีมงาน", "หน้าหลัก", "วันทำการ",
  "ตอบกลับ", "คำตอบ", "คำศัพท์", "ตรวจสอบ", "หลักฐาน", "ข้อผิดพลาด", "ตั้งค่า",
  "แจ้งเตือน", "เชื่อมต่อ", "รายการ", "ด้านล่าง", "ตัวเอง", "ช่องทาง", "ช่องทางเดิม",
  "รหัสผ่าน", "เด็ดขาด", "หมดอายุ", "รายละเอียด", "แบบฝึกหัด", "สมัครเรียน", "ขั้นตอน",
  "ขั้นตอนสมัคร", "คำสั่งซื้อ", "สงวนสิทธิ์", "ทุกกรณี", "เต็มจำนวน", "ส่งมอบ",
  "การส่งมอบ", "การยกเลิก", "การชำระเงิน", "การคืนเงิน", "คืนเงิน", "เงินคืน",
  "ยอดคืน", "โอนคืน", "เปลี่ยนใจ", "รับผิดชอบ", "รับหนังสือ", "หนังสือจริง",
  "หนึ่งเล่ม", "เล่มใหม่", "รูปถ่าย", "หลังอนุมัติ", "ค่าแพ็กเกจ", "ค่าส่งคืน",
  "ค่าจัดส่ง", "ชื่อคลาส", "ชื่อบัญชี", "เลขรายการ", "เลขบัญชี", "เลขบัตร",
  "บัตรใบเดิม", "ผู้ออกบัตร", "บัตรเครดิต", "หน้าคลาส", "หน้าคลาสเรียน", "เปิดคลาส",
  "เปิดขาย", "คาบแรก", "ถัดไป", "ด้วยกัน", "พร้อมกัน", "ทันที", "ถ้วยรางวัล",
  "สัปดาห์ต่อเนื่อง", "เส้นทางการเรียนรู้", "ฟังนิทาน", "ฝึกผสมเสียง", "ร้องเพลง",
  "เครือข่าย", "โบนัสเครือข่าย", "โบนัสเครือข่ายพิเศษ", "ผลตอบแทนเครือข่าย",
  "ลูกข่าย", "ผู้แนะนำ", "ลิงก์ผู้แนะนำ", "ข้อตกลง", "ข้อกำหนดเหล่านี้", "ครูผู้สอน",
  "ผู้ใช้งาน", "ผู้เสียภาษี", "เลขประจำตัว", "เลขประจำตัวผู้เสียภาษี", "ยืนยันตัวตน",
  "ค่าตอบแทน", "ค่าเรียน", "ส่วนบุคคล", "ข้อมูลส่วนบุคคล", "ข้อมูลบัญชี", "การสอน",
  "การยอมรับ", "การบันทึก", "การตั้งค่า", "ส่งคำร้อง", "เข้าถึง", "เข้าร่วม",
  "เข้าเรียน", "เข้าเรียนสด", "เข้าเรียนฟรี", "ผิดปกติ", "ต่อเนื่อง", "ตรงต่อเวลา",
  "ความเป็นส่วนตัว", "ความรับผิดชอบ", "หมายเลขโทรศัพท์", "ประวัติการเข้าสู่ระบบ",
  "ประวัติการจ่ายเงิน", "รหัสไปรษณีย์", "บัตรประชาชน", "สมุดบัญชีธนาคาร",
  "หนังสือเดินทาง", "ใบอนุญาตทำงาน", "บัญชีรับเงิน", "หน้าตั้งค่า", "รอบบิล",
  "รอบจ่ายเงิน", "รอบถัดไป", "คาบถัดไป", "เล่มถัดไป", "จัดการคลาส", "เลือกบทเรียน",
  "ออกจากห้อง", "สร้างคำสั่งโอนแล้ว", "เปิดรับสมัคร", "รับสมัครอยู่", "เต็มแล้ว",
  // Negation / helper verbs + short phrases
  "ไม่ได้", "ไม่ได้รับ", "ไม่สำเร็จ", "ไม่รับ", "ไม่สามารถ", "ไม่ตัดสิทธิ",
  "ได้เลย", "ได้เลยนะ", "ได้รับ", "จะได้รับ", "จะคืน", "จะตรวจสอบ", "จะเปิดให้เรียน",
  "ต้องให้", "ลองใช้บัตรอื่น", "หรือจ่ายด้วย", "ลองเช็กสัญญาณ", "ตามกำหนด",
  "ใช้เวลา", "ใช้หนังสือ", "ดูยอดจริง", "ยืนยันชำระเงิน", "เริ่มแล้ว",
  "กลับไปหน้าหลัก", "เปิดให้เรียน", "แจ้งทีมงาน", "เรียนกับติวเตอร์", "สิ่งที่ได้รับ",
  "ไม่เป็นไรนะ", "ลองใหม่อีกครั้ง", "ลองอีกครั้ง", "เริ่มสอนใหม่", "ของคุณ", "ของเรา",
  "ในวันนี้", "ในตอนนี้", "ในห้องเรียน", "ในบทเรียน", "และนักเรียน", "จากทีมงาน",
  "ก่อนเริ่มสอน", "เมื่อปิดรอบ", "เมื่อปิดรอบจ่ายเงิน",
  // Mixed Thai-Latin
  "QR Code", "LINE OA", "ผ่าน LINE", "เข้าสู่ระบบ LINE", "Tutor Advantage",
  "Reading Advantage", "Primary Advantage", "Storytime Advantage", "Google Calendar",
  "ชำระผ่าน PromptPay", "จ่ายด้วย PromptPay", "โดย Omise", "บัตรเครดิต/เดบิต",
  "รหัส OTP", "รหัส CVV", "เลข CVV", "LINE Official", "Referral Link",
  "support@reading-advantage\\.com",
  // Numbers + units / Thai tax
  "หัก[ \\u00a0]ณ[ \\u00a0]ที่จ่าย[ \\u00a0]\\d+%",
  "\\d+(?:–\\d+)?[ \\u00a0]วัน(?:ทำการ)?",
  "บทที่[ \\u00a0]\\d+",
  "สัปดาห์ที่[ \\u00a0]\\d+",
  "\\d+[ \\u00a0]ขั้นตอน(?:[ \\u00a0]\\(\\d+[ \\u00a0]คาบ\\))?",
  "\\(\\d+[ \\u00a0]คาบ\\)",
  "(?:จนครบ[ \\u00a0])?\\d+[ \\u00a0]ชม\\.",
  "ใบ[ \\u00a0]50[ \\u00a0]ทวิ",
  "\\d+[ \\u00a0]ตัวท้าย",
  "\\d+-\\d+[ \\u00a0]นาที",
  "(?:เวลา[ \\u00a0])?\\d{1,2}:\\d{2} ?[-–] ?\\d{1,2}:\\d{2}(?:[ \\u00a0]น\\.)?",
  "(?:สูงกว่า|ไม่เกิน|เกิน)[ \\u00a0]\\d+(?:\\.\\d+)?%?(?:[ \\u00a0](?:ครั้ง|นาที))?",
  "(?:·[ \\u00a0])?\\d+[ \\u00a0]ประโยค",
];

const KEEP_PATTERN = new RegExp(
  `(${[...KEEP_TOGETHER].sort((a, b) => b.length - a.length).join("|")})`,
);

/** Wraps listed Thai words/phrases in `whitespace-nowrap` spans; leaves other text untouched. */
export function keepThaiWords(text: string): ReactNode {
  const parts = text.split(KEEP_PATTERN);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * Thai body/description copy: glues repeat mark `ๆ`, keeps short last word
 * attached via NBSP (`noOrphan`), and wraps listed compounds so lines never break mid-word.
 */
export function thaiCopy(content: ReactNode): ReactNode {
  if (typeof content !== "string") return content;
  return keepThaiWords(noOrphan(content.replace(/ ๆ/g, `${NBSP}ๆ`)));
}

/**
 * Thai label/heading/button text: keeps listed compounds together WITHOUT
 * mutating whitespace or adding NBSP, preserving exact accessible names.
 */
export function thaiLabel(content: ReactNode): ReactNode {
  return typeof content === "string" ? keepThaiWords(content) : content;
}

const LANGUAGE_BLOCK = "inline-block max-w-full";
const THAI_LETTER = /[\u0e00-\u0e7f]/;
const ENGLISH_GLOSS = / (\([A-Za-z][^()]*\))/;

function englishText(text: string): ReactNode {
  const tail = /^(.*\s)(\S+\s\S+)$/.exec(text);
  if (!tail) return keepThaiWords(text);
  return (
    <>
      {keepThaiWords(tail[1])}
      <span className="whitespace-nowrap">{tail[2]}</span>
    </>
  );
}

function withGloss(text: string, thai: (content: ReactNode) => ReactNode): ReactNode {
  const parts = text.split(ENGLISH_GLOSS);
  if (parts.length === 1) return thai(text);
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <Fragment key={index}>
        {" "}
        <span className={LANGUAGE_BLOCK}>{englishText(part)}</span>
      </Fragment>
    ) : part ? (
      <Fragment key={index}>{thai(part)}</Fragment>
    ) : null,
  );
}

/** Formats bilingual `"ไทย · English"` or `"ไทย (English)"` so each language wraps cleanly. */
export function bilingualCopy(content: ReactNode, options: { label?: boolean } = {}): ReactNode {
  if (typeof content !== "string") return content;
  const thai = options.label ? thaiLabel : thaiCopy;
  const language = (text: string) =>
    THAI_LETTER.test(text) ? withGloss(text, thai) : englishText(text);
  const halves = content.split(" · ");
  if (halves.length === 1) return withGloss(content, thai);
  return halves.map((half, index) =>
    index === 0 ? (
      <span key={index} className={LANGUAGE_BLOCK}>
        {language(half)}
      </span>
    ) : (
      <Fragment key={index}>
        {" "}
        <span className={LANGUAGE_BLOCK}>· {language(half)}</span>
      </Fragment>
    ),
  );
}
