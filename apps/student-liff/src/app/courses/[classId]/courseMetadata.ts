import type { Metadata } from "next";
import type { PublicCourse } from "../../../lib/publicCourses";

const DEFAULT_TITLE = "รายละเอียดคลาสภาษาอังกฤษ - Tutor Advantage";
const DEFAULT_DESCRIPTION =
  "เรียนภาษาอังกฤษกับติวเตอร์ผ่านหลักสูตร Reading Advantage, Primary Advantage และ Storytime Advantage สมัครเรียนผ่าน LINE ได้ทันที";

function formatBahtFromSatang(satang: number): string {
  const baht = Math.round((satang || 0) / 100);
  return `฿${baht.toLocaleString("th-TH")}`;
}

/**
 * Pure OpenGraph / Twitter / page metadata builder for `/courses/[classId]`.
 * Kept free of `@/` imports so root vitest can test it directly.
 */
export function buildCourseMetadata(course: PublicCourse | null | undefined): Metadata {
  if (!course) {
    return {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      openGraph: {
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        type: "website",
        siteName: "Tutor Advantage",
        locale: "th_TH",
      },
      twitter: {
        card: "summary_large_image",
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
      },
    };
  }

  const programLine = course.cefr ? `${course.program} (${course.cefr})` : course.program;
  const priceText = formatBahtFromSatang(course.packagePriceSatang);
  const parts = [
    `${programLine} · หนังสือ ${course.book}`,
    course.tutor ? `สอนโดย ${course.tutor}` : null,
    course.schedule ? `ตารางเรียน ${course.schedule}` : null,
    course.full ? "ที่นั่งเต็มแล้ว" : `ค่าเรียน ${priceText} · เปิดรับสมัครผ่าน LINE`,
  ].filter(Boolean);

  const title = `${course.name} — ${course.book} | Tutor Advantage`;
  const description = parts.join(" · ");

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "Tutor Advantage",
      locale: "th_TH",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}
