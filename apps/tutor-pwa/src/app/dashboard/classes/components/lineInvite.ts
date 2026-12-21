import { formatSatang } from "@/lib/format";

export interface LineInviteParams {
  className: string;
  bookTitle: string;
  schedule: string;
  /** Integer satang (0 when coupon/free class). */
  priceSatang: number | null;
  isFreeCoupon?: boolean;
  referralLink?: string;
}

/**
 * Composes a clear, polite Thai invite message tutors can paste straight
 * into LINE groups/chats when opening or updating a class.
 */
export function buildLineInviteMessage({
  className,
  bookTitle,
  schedule,
  priceSatang,
  isFreeCoupon = false,
  referralLink,
}: LineInviteParams): string {
  const lines: string[] = [
    `เปิดรับสมัครคลาสภาษาอังกฤษ: ${className.trim() || "คลาสเรียนใหม่"}`,
  ];
  if (bookTitle.trim()) lines.push(`หนังสือเรียน: ${bookTitle.trim()}`);
  if (schedule.trim()) lines.push(`ตารางเรียน: ${schedule.trim()}`);
  if (isFreeCoupon) {
    lines.push("ค่าเรียน: ฟรี (ใช้คูปองชั่วโมงสอน)");
  } else if (priceSatang !== null && priceSatang > 0) {
    lines.push(`ค่าเรียนรวมหนังสือ: ${formatSatang(priceSatang)}`);
  }
  if (referralLink && referralLink.trim()) {
    lines.push(`สมัครและชำระเงินผ่าน LINE: ${referralLink.trim()}`);
  } else {
    lines.push("แจ้งครูผู้สอนทางแชทเพื่อรับลิงก์สมัครเข้าคลาสได้เลย");
  }
  return lines.join("\n");
}
