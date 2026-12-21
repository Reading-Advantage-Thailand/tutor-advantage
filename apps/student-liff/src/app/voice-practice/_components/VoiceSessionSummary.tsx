import { PartyPopper } from "lucide-react";
import type { SessionSummary } from "../_lib/voicePractice";
import styles from "../voice-practice.module.css";

export function VoiceSessionSummary({
  summary,
  scores,
  repeatAfterPractice,
}: {
  summary: SessionSummary | undefined;
  scores: Record<string, number | null> | undefined;
  repeatAfterPractice: string;
}) {
  if (!summary?.summaryTh) return null;

  return (
    <div className={styles.summary}>
      <div className={styles.summaryHeading}>
        <span aria-hidden="true">
          <PartyPopper size={24} strokeWidth={2.2} />
        </span>
        <div>
          <small>GOOD JOB!</small>
          <h2>สรุปการฝึกกับรีดี้</h2>
        </div>
      </div>
      <p>{summary.summaryTh}</p>
      <div className={styles.nextPractice}>
        {summary.strengths?.[0] && (
          <div>
            <small>ทำได้ดี</small>
            <strong>{summary.strengths[0]}</strong>
          </div>
        )}
        {summary.improvements?.[0] && (
          <div>
            <small>ครั้งหน้าลอง</small>
            <strong>{summary.improvements[0]}</strong>
          </div>
        )}
      </div>
      {repeatAfterPractice && (
        <div className={styles.repeatPractice}>
          <small>ลองพูดอีกครั้งจากบทนี้</small>
          <strong lang="en">“{repeatAfterPractice}”</strong>
          <span>อ่านออกเสียงช้า ๆ แล้วลองพูดอีกครั้งโดยไม่มองข้อความ</span>
        </div>
      )}
      {scores && (
        <div className={styles.scoreGrid}>
          {Object.entries(scores).map(([key, value]) => (
            <div key={key}>
              <span className="capitalize">{key}</span>
              <strong>
                {value ?? "–"}
                <small>/5</small>
              </strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
