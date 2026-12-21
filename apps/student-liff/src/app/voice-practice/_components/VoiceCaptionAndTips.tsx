import { Headphones, Lightbulb } from "lucide-react";
import styles from "../voice-practice.module.css";

export function VoiceCaptionAndTips({
  caption,
  connected,
  error,
}: {
  caption: string;
  connected: boolean;
  error: string | null;
}) {
  return (
    <>
      <div className={styles.captionCard} data-active={connected || undefined}>
        <Headphones aria-hidden="true" />
        <p>{caption}</p>
      </div>

      {!connected && !error && (
        <div className={styles.tips}>
          <div>
            <Lightbulb size={16} aria-hidden="true" /> ไม่ต้องกลัวผิด
          </div>
          <span />
          พูดแทรกได้ตลอด
          <span />
          คุยสั้นๆ ทีละประโยค
        </div>
      )}
    </>
  );
}
