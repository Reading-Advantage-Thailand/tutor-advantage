import { readFile } from "fs/promises";
import path from "path";
import { ImageResponse } from "next/og";
import { getPublicCourse } from "@/lib/publicCourseServer";

export const runtime = "nodejs";
export const alt = "รายละเอียดคลาสภาษาอังกฤษ - Tutor Advantage";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

let cachedFonts: { regular: ArrayBuffer; bold: ArrayBuffer } | null = null;

async function loadFonts() {
  if (cachedFonts) return cachedFonts;
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const [regularBuf, boldBuf] = await Promise.all([
    readFile(path.join(fontsDir, "Sarabun-Regular.ttf")),
    readFile(path.join(fontsDir, "Sarabun-Bold.ttf")),
  ]);
  const toArrayBuffer = (buf: Buffer): ArrayBuffer =>
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  cachedFonts = { regular: toArrayBuffer(regularBuf), bold: toArrayBuffer(boldBuf) };
  return cachedFonts;
}

function formatPrice(satang: number): string {
  const baht = Math.round((satang || 0) / 100);
  return `฿${baht.toLocaleString("en-US")}`;
}

export default async function CourseOpenGraphImage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  const [course, fonts] = await Promise.all([
    getPublicCourse(classId).catch(() => null),
    loadFonts().catch(() => null),
  ]);

  const title = course?.name || "คลาสเรียนภาษาอังกฤษกับติวเตอร์";
  const programBadge = course
    ? course.cefr
      ? `${course.program} · ${course.cefr}`
      : course.program
    : "Reading Advantage · Primary Advantage";
  const bookLabel = course?.book || "หลักสูตรภาษาอังกฤษพร้อมบทอ่านและแบบฝึกหัด";
  const scheduleLabel = course?.schedule || "ดูตารางเรียนและรายละเอียดในหน้าคลาส";
  const tutorLabel = course?.tutor ? `สอนโดย ${course.tutor}` : "ติวเตอร์ที่ผ่านการรับรองจาก Tutor Advantage";
  const priceLabel = course ? formatPrice(course.packagePriceSatang) : "";
  const statusLabel = course?.full ? "ที่นั่งเต็มแล้ว" : "เปิดรับสมัคร · สมัครผ่าน LINE";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fffaf3",
          padding: "48px 56px",
          fontFamily: "Sarabun, sans-serif",
          borderTop: "14px solid #007352",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                backgroundColor: "#007352",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 700,
              }}
            >
              TA
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 700, color: "#15251f", lineHeight: 1.1 }}>
                Tutor Advantage
              </span>
              <span style={{ fontSize: "16px", color: "#4b5e56" }}>เรียนภาษาอังกฤษกับติวเตอร์ผ่าน LINE</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#ffc72c",
              color: "#2b2000",
              borderRadius: "999px",
              padding: "10px 22px",
              fontSize: "20px",
              fontWeight: 700,
            }}
          >
            {programBadge}
          </div>
        </div>

        {/* Main class card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#ffffff",
            border: "2px solid #efdfc6",
            borderRadius: "28px",
            padding: "36px 40px",
            gap: "18px",
          }}
        >
          <div
            style={{
              fontSize: "48px",
              fontWeight: 700,
              color: "#15251f",
              lineHeight: 1.25,
              display: "flex",
            }}
          >
            {title.length > 52 ? `${title.slice(0, 51)}…` : title}
          </div>
          <div style={{ fontSize: "26px", color: "#007352", fontWeight: 700, display: "flex" }}>
            หนังสือเรียน: {bookLabel}
          </div>
          <div style={{ display: "flex", gap: "32px", fontSize: "22px", color: "#4b5e56", marginTop: "6px" }}>
            <span style={{ display: "flex" }}>ตารางเรียน: {scheduleLabel}</span>
          </div>
        </div>

        {/* Bottom tutor & price row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <span style={{ fontSize: "24px", fontWeight: 700, color: "#15251f" }}>{tutorLabel}</span>
            <span style={{ fontSize: "20px", color: course?.full ? "#8a5300" : "#007352", fontWeight: 700 }}>
              {statusLabel}
            </span>
          </div>

          {priceLabel ? (
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: "10px",
                backgroundColor: "#007352",
                color: "#ffffff",
                borderRadius: "20px",
                padding: "16px 32px",
              }}
            >
              <span style={{ fontSize: "40px", fontWeight: 700, lineHeight: 1 }}>{priceLabel}</span>
              <span style={{ fontSize: "18px", opacity: 0.9 }}>/ แพ็กเกจ</span>
            </div>
          ) : null}
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts
        ? {
            fonts: [
              { name: "Sarabun", data: fonts.regular, style: "normal", weight: 400 },
              { name: "Sarabun", data: fonts.bold, style: "normal", weight: 700 },
            ],
          }
        : {}),
    },
  );
}
