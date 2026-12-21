import Reedy, { type ReedyState } from "../Reedy";
import styles from "../voice-practice.module.css";

/**
 * Hero stage for the voice-practice screen.
 * Preserves the dedicated `Reedy` component (rather than `ReedyMascot variant="voice"`)
 * to keep 100% parity with custom arm/mouth/hand/heart/confetti animations,
 * `REEDY_PREVIEW_EVENT` dev pose switching, sparkles, and compact-height scaling.
 */
export function ReedyStage({
  title,
  state,
  volume,
  connected,
  statusLabel,
}: {
  title: string;
  state: ReedyState;
  volume: number;
  connected: boolean;
  statusLabel: string;
}) {
  return (
    <>
      <div className={styles.intro}>
        <p className={styles.lessonLabel}>บทสนทนาจากเรื่อง</p>
        <h2>{title}</h2>
        <p>คุยสบายๆ เหมือนซ้อมกับเพื่อน รีดี้จะช่วยชวนคุยและแก้ประโยคให้</p>
      </div>

      {/* Hero: the full Reedy is this screen's one Reedy; the status line under him is announced politely. */}
      <div className={styles.coachArea}>
        <Reedy state={state} level={volume} />
        {connected && (
          <div className={styles.liveWave} aria-hidden="true">
            {Array.from({ length: 9 }).map((_, index) => (
              <span
                key={index}
                style={{
                  transform: `scaleY(${(7 + volume * (16 + (index % 4) * 16)) / 40})`,
                }}
              />
            ))}
          </div>
        )}
      </div>

      <p
        className={styles.statusLine}
        role="status"
        data-live={connected || undefined}
      >
        <span className={styles.statusDot} aria-hidden="true" />
        {statusLabel}
      </p>
    </>
  );
}
