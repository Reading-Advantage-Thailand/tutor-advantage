import { Mic, MicOff, PhoneOff } from "lucide-react";
import styles from "../voice-practice.module.css";

export function VoiceSessionControls({
  connected,
  canStart,
  starting,
  ending,
  muted,
  enabled,
  hasActiveSession,
  onStart,
  onToggleMute,
  onEnd,
}: {
  connected: boolean;
  canStart: boolean;
  starting: boolean;
  ending: boolean;
  muted: boolean;
  enabled: boolean;
  hasActiveSession: boolean;
  onStart: () => void;
  onToggleMute: () => void;
  onEnd: () => void;
}) {
  if (!connected) {
    return (
      <div className={styles.startArea}>
        <button
          disabled={!canStart || starting}
          onClick={onStart}
          className={styles.startButton}
          aria-label="เริ่มคุยกับรีดี้"
        >
          <span className={styles.startRipple} aria-hidden="true" />
          <span className={styles.startRippleTwo} aria-hidden="true" />
          <Mic aria-hidden="true" />
        </button>
        <strong>
          {starting
            ? "กำลังเข้าห้องฝึก…"
            : !enabled
              ? "ระบบกำลังเตรียมเปิดให้บริการ"
              : hasActiveSession
                ? "มีการสนทนาเปิดอยู่ในอุปกรณ์อื่น"
                : "แตะเพื่อเริ่มคุย"}
        </strong>
        {canStart && !starting && <small>รีดี้พร้อมฟังแล้ว</small>}
      </div>
    );
  }

  return (
    <div className={styles.controls}>
      <button
        onClick={onToggleMute}
        aria-label={muted ? "เปิดไมโครโฟน" : "ปิดไมโครโฟน"}
        className={`${styles.controlButton} ${muted ? styles.muted : ""}`}
      >
        <span aria-hidden="true">{muted ? <MicOff /> : <Mic />}</span>
        <small>{muted ? "เปิดไมค์" : "ปิดไมค์"}</small>
      </button>
      <button
        disabled={ending}
        onClick={onEnd}
        aria-label="จบการสนทนา"
        className={`${styles.controlButton} ${styles.endButton}`}
      >
        <PhoneOff aria-hidden="true" />
        <small>{ending ? "กำลังจบ…" : "จบการฝึก"}</small>
      </button>
    </div>
  );
}
