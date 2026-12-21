"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download, Share2 } from "lucide-react";
import { toast } from "@/components/app";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { computeSeatAvailability, type SalesKitClassInfo } from "./salesKit";

const POSTER_SIZE = 1080;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 2 ? `${last.slice(0, -1)}…` : last;
  }
  return lines;
}

export interface SalesPosterCanvasProps {
  qrUrl: string;
  classInfo: SalesKitClassInfo;
}

/**
 * Generates a downloadable 1080×1080 recruitment poster PNG combining class
 * metadata, pricing, seat status, and a scannable LINE enrollment QR code.
 */
export function SalesPosterCanvas({ qrUrl, classInfo }: SalesPosterCanvasProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCanShareFile(typeof navigator !== "undefined" && typeof navigator.canShare === "function");
  }, []);

  useEffect(() => {
    const poster = posterCanvasRef.current;
    const qrSource = qrCanvasRef.current;
    if (!poster || !qrSource) return;

    const ctx = poster.getContext("2d");
    if (!ctx) return;

    const renderPoster = () => {
      // Warm paper background
      ctx.fillStyle = "#fffaf3";
      ctx.fillRect(0, 0, POSTER_SIZE, POSTER_SIZE);

      // Jade header band
      ctx.fillStyle = "#007352";
      ctx.fillRect(0, 0, POSTER_SIZE, 168);

      ctx.fillStyle = "#ffffff";
      ctx.font = '700 44px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      ctx.fillText("Tutor Advantage", 64, 82);

      ctx.fillStyle = "#d9f5ea";
      ctx.font = '500 26px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      ctx.fillText("คลาสภาษาอังกฤษกับติวเตอร์ · สมัครเรียนผ่าน LINE", 64, 128);

      // Sunshine CEFR / Book badge in header
      const badgeText = classInfo.cefr ? `CEFR ${classInfo.cefr}` : "เปิดรับสมัคร";
      ctx.font = '700 28px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      const badgeWidth = Math.max(180, ctx.measureText(badgeText).width + 52);
      drawRoundedRect(ctx, POSTER_SIZE - 64 - badgeWidth, 52, badgeWidth, 64, 32);
      ctx.fillStyle = "#ffc72c";
      ctx.fill();
      ctx.fillStyle = "#2b2000";
      ctx.textAlign = "center";
      ctx.fillText(badgeText, POSTER_SIZE - 64 - badgeWidth / 2, 94);
      ctx.textAlign = "left";

      // Main white card with clay rim
      drawRoundedRect(ctx, 56, 208, POSTER_SIZE - 112, 412, 36);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#efdfc6";
      ctx.stroke();

      // Class title
      ctx.fillStyle = "#15251f";
      ctx.font = '700 48px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      const titleLines = wrapLines(ctx, classInfo.name, POSTER_SIZE - 208, 2);
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, 104, 286 + idx * 60);
      });

      const detailsTop = 286 + titleLines.length * 60 + 24;
      ctx.fillStyle = "#007352";
      ctx.font = '700 30px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      const bookLines = wrapLines(ctx, `หนังสือ: ${classInfo.book}`, POSTER_SIZE - 208, 1);
      ctx.fillText(bookLines[0] || classInfo.book, 104, detailsTop);

      ctx.fillStyle = "#4b5e56";
      ctx.font = '500 28px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      const schedule =
        classInfo.schedule && classInfo.schedule !== "ยังไม่ได้กำหนด"
          ? classInfo.schedule
          : "ดูตารางเรียนในหน้าสมัคร";
      const scheduleLines = wrapLines(ctx, `ตาราง: ${schedule}`, POSTER_SIZE - 208, 1);
      ctx.fillText(scheduleLines[0] || schedule, 104, detailsTop + 48);

      if (classInfo.tutorName) {
        ctx.fillText(`สอนโดย: ${classInfo.tutorName}`, 104, detailsTop + 94);
      }

      // Price pill inside card bottom
      const priceText =
        classInfo.price > 0 ? `฿${Math.round(classInfo.price).toLocaleString("en-US")} / แพ็กเกจ` : "คลาสทดลองเรียน";
      ctx.font = '700 32px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      const priceWidth = Math.max(240, ctx.measureText(priceText).width + 56);
      drawRoundedRect(ctx, 104, 526, priceWidth, 66, 20);
      ctx.fillStyle = "#007352";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(priceText, 132, 570);

      // Seat scarcity pill
      const seats = computeSeatAvailability(classInfo.students, classInfo.maxStudents);
      if (seats.max > 0) {
        const seatLabel = seats.isFull ? "ที่นั่งเต็มแล้ว" : `ว่างอีก ${seats.remaining} ที่นั่ง`;
        ctx.font = '700 26px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
        const seatWidth = Math.max(210, ctx.measureText(seatLabel).width + 48);
        drawRoundedRect(ctx, POSTER_SIZE - 104 - seatWidth, 532, seatWidth, 56, 28);
        ctx.fillStyle = seats.isFull ? "#f5ece0" : seats.isAlmostFull ? "#fff3c4" : "#e7f6ef";
        ctx.fill();
        ctx.fillStyle = seats.isFull ? "#5e503f" : seats.isAlmostFull ? "#6e4b00" : "#007352";
        ctx.textAlign = "center";
        ctx.fillText(seatLabel, POSTER_SIZE - 104 - seatWidth / 2, 569);
        ctx.textAlign = "left";
      }

      // Bottom QR container
      drawRoundedRect(ctx, 56, 652, POSTER_SIZE - 112, 372, 36);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#efdfc6";
      ctx.stroke();

      // White QR quiet zone + drawn QR
      ctx.drawImage(qrSource, 96, 688, 300, 300);

      // Scan callout
      ctx.fillStyle = "#15251f";
      ctx.font = '700 36px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      ctx.fillText("สแกน QR เพื่อสมัครเรียน", 436, 772);

      ctx.fillStyle = "#4b5e56";
      ctx.font = '500 28px "Noto Sans Thai", "Sarabun", system-ui, sans-serif';
      ctx.fillText("1. เปิดแอป LINE แล้วสแกน QR นี้", 436, 834);
      ctx.fillText("2. ตรวจสอบรายละเอียดคลาสและตารางเรียน", 436, 882);
      ctx.fillText("3. ชำระเงินด้วย PromptPay หรือบัตรได้ทันที", 436, 930);
    };

    const raf = window.requestAnimationFrame(renderPoster);
    return () => window.cancelAnimationFrame(raf);
  }, [qrUrl, classInfo]);

  const toPngBlob = () =>
    new Promise<Blob | null>((resolve) => {
      posterCanvasRef.current?.toBlob((blob) => resolve(blob), "image/png");
    });

  const handleDownload = async () => {
    setBusy(true);
    try {
      const blob = await toPngBlob();
      if (!blob) throw new Error("NO_BLOB");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `tutor-advantage-${classInfo.classId.slice(0, 8)}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("tutorClass.salesKit.posterDownloaded"));
    } catch {
      toast.error(t("tutorClass.salesKit.posterFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const blob = await toPngBlob();
      if (!blob) throw new Error("NO_BLOB");
      const file = new File([blob], `tutor-advantage-${classInfo.classId.slice(0, 8)}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: classInfo.name,
          files: [file],
        });
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        toast.error(t("tutorClass.salesKit.posterFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="sr-only" aria-hidden="true">
        <QRCodeCanvas
          ref={qrCanvasRef}
          value={qrUrl}
          size={360}
          level="M"
          includeMargin
          bgColor="#ffffff"
          fgColor="#15251f"
        />
      </div>

      <canvas
        ref={posterCanvasRef}
        width={POSTER_SIZE}
        height={POSTER_SIZE}
        aria-label={t("tutorClass.salesKit.posterSheetTitle")}
        className="aspect-square w-full max-w-[340px] rounded-xl border border-hairline bg-surface-white shadow-sm"
      />

      <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          variant="default"
          size="lg"
          disabled={busy}
          onClick={() => void handleDownload()}
          className="w-full cursor-pointer sm:col-span-full"
        >
          <Download aria-hidden="true" />
          {t("tutorClass.salesKit.downloadPoster")}
        </Button>
        {canShareFile ? (
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() => void handleShare()}
            className="w-full cursor-pointer sm:col-span-full"
          >
            <Share2 aria-hidden="true" />
            {t("tutorClass.salesKit.sharePoster")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
