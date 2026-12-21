import { Clock3 } from "lucide-react";
import { AppBar } from "@/components/mobile";
import { t } from "@/lib/i18n";
import { formatTime } from "../_lib/voicePractice";
import styles from "../voice-practice.module.css";

export function VoicePracticeHeader({
  onBack,
  remainingSeconds,
}: {
  onBack: () => void;
  remainingSeconds: number;
}) {
  return (
    <AppBar
      title={t("interactivePlay.voicePracticeTitle")}
      onBack={onBack}
      className="shrink-0 border-b-[1.5px] border-clay-rim"
      actions={
        <div className={styles.timer}>
          <Clock3 size={18} aria-hidden="true" />
          <div>
            <small>เวลาฝึก</small>
            <strong>{formatTime(remainingSeconds)}</strong>
          </div>
        </div>
      }
    />
  );
}
