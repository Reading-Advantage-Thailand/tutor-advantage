import { X } from "lucide-react";
import { REEDY_READING_PREVIEW_EVENT } from "@/lib/reedy-preview";
import GuidedReading from "../GuidedReading";
import {
  getReviewWords,
  type ArticleReview,
  type ReadingIntentAction,
} from "../_lib/voicePractice";
import styles from "../voice-practice.module.css";

export function GuidedReadingOverlay({
  title,
  articleReview,
  readingPreview,
  readingOpen,
  readingOffered,
  readingQuote,
  coachSpeaking,
  connected,
  sendingReadingIntent,
  onSendIntent,
}: {
  title: string;
  articleReview: ArticleReview | null;
  readingPreview: "speaking" | "listening" | null;
  readingOpen: boolean;
  readingOffered: boolean;
  readingQuote: string;
  coachSpeaking: boolean;
  connected: boolean;
  sendingReadingIntent: boolean;
  onSendIntent: (action: ReadingIntentAction) => void;
}) {
  return (
    <>
      {readingPreview && (
        <button
          className={styles.previewBadge}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent(REEDY_READING_PREVIEW_EVENT, { detail: "reset" }),
            )
          }
        >
          DEV · จำลองหน้าอ่าน ไม่มีเสียง <X size={14} aria-hidden="true" />
        </button>
      )}

      {readingOpen && articleReview?.passage && (
        <>
          <GuidedReading
            title={title}
            passage={articleReview.passage}
            quote={readingQuote}
            words={getReviewWords(articleReview, Infinity)}
            speaking={readingPreview ? readingPreview === "speaking" : coachSpeaking}
            connected={connected || Boolean(readingPreview)}
          />
          {connected && (
            <button
              type="button"
              className={styles.readingFallback}
              disabled={sendingReadingIntent}
              onClick={() => onSendIntent("close")}
            >
              กลับไปคุยกับรีดี้
            </button>
          )}
        </>
      )}

      {readingOffered && !readingOpen && (
        <div className={styles.readingOffer} role="status">
          <strong>จำไม่ได้ก็ไม่เป็นไร ♡</strong>
          <p>เปิดบทความอ่านไปกับรีดี้ไหม?</p>
          <small>ตอบด้วยเสียงหรือแตะเลือกได้</small>
          {connected && (
            <div>
              <button
                type="button"
                disabled={sendingReadingIntent}
                onClick={() => onSendIntent("accept")}
              >
                เปิดอ่านด้วยกัน
              </button>
              <button
                type="button"
                disabled={sendingReadingIntent}
                onClick={() => onSendIntent("decline")}
              >
                คุยต่อ
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
