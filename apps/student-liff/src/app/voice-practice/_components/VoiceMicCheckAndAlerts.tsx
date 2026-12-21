import { AlertCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import styles from "../voice-practice.module.css";

export function VoiceMicCheckAndAlerts({
  connected,
  starting,
  hasActiveSession,
  recovering,
  error,
  micCheck,
  checkingMic,
  canStart,
  onResolveInterrupted,
  onCheckMic,
  onRetryStart,
}: {
  connected: boolean;
  starting: boolean;
  hasActiveSession: boolean;
  recovering: boolean;
  error: string | null;
  micCheck: string | null;
  checkingMic: boolean;
  canStart: boolean;
  onResolveInterrupted: (continuePracticing: boolean) => void;
  onCheckMic: () => void;
  onRetryStart: () => void;
}) {
  return (
    <>
      {hasActiveSession && !connected && (
        <section
          className={styles.interruptedSession}
          aria-label="รอบฝึกที่ค้างอยู่"
        >
          <strong>มีรอบฝึกก่อนหน้าที่ยังเปิดอยู่</strong>
          <p>
            หากปิดหน้าหรือเสียงหลุด ระบบจะคิดเวลาเท่าที่ใช้ไป
            แล้วเริ่มการเชื่อมต่อใหม่เมื่อกลับไปฝึกต่อ
          </p>
          <div>
            <button
              type="button"
              className={buttonVariants({ variant: "brand", size: "touch" })}
              disabled={recovering}
              onClick={() => onResolveInterrupted(true)}
            >
              กลับไปฝึกต่อ
            </button>
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "touch" })}
              disabled={recovering}
              onClick={() => onResolveInterrupted(false)}
            >
              จบรอบนี้
            </button>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className={styles.error}>
          <AlertCircle size={20} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!connected && !starting && !hasActiveSession && (
        <div className={styles.micCheck}>
          {micCheck && <p role="status">{micCheck}</p>}
          <button
            type="button"
            className={buttonVariants({ variant: "outline", size: "touch" })}
            disabled={checkingMic}
            onClick={onCheckMic}
          >
            {checkingMic
              ? "กำลังตรวจไมค์…"
              : micCheck
                ? "ตรวจไมค์อีกครั้ง"
                : "ตรวจไมค์ก่อนเริ่ม"}
          </button>
          {error && (
            <button
              type="button"
              className={buttonVariants({
                variant: "brandSoft",
                size: "touch",
              })}
              disabled={!canStart}
              onClick={onRetryStart}
            >
              ลองเริ่มใหม่
            </button>
          )}
        </div>
      )}
    </>
  );
}
