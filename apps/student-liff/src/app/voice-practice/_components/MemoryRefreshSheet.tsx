import { BookOpenCheck, ChevronDown, ChevronRight } from "lucide-react";
import { BottomSheet } from "@/components/mobile";
import type { ArticleReview } from "../_lib/voicePractice";
import styles from "../voice-practice.module.css";

export function MemoryRefreshSheet({
  connected,
  readingOpen,
  reviewExpanded,
  onReviewExpandedChange,
  fullPassageExpanded,
  onToggleFullPassage,
  reviewSummary,
  reviewKeyPoints,
  reviewWords,
  reviewQuestions,
  articleReview,
}: {
  connected: boolean;
  readingOpen: boolean;
  reviewExpanded: boolean;
  onReviewExpandedChange: (open: boolean) => void;
  fullPassageExpanded: boolean;
  onToggleFullPassage: () => void;
  reviewSummary: string;
  reviewKeyPoints: string[];
  reviewWords: Array<{ text: string; meaning: string }>;
  reviewQuestions: string[];
  articleReview: ArticleReview | null;
}) {
  return (
    <>
      {!connected && !readingOpen && (
        <section className={styles.memoryCard}>
          <button
            type="button"
            className={styles.memoryHeader}
            onClick={() => onReviewExpandedChange(!reviewExpanded)}
            aria-haspopup="dialog"
            aria-expanded={reviewExpanded}
          >
            <span className={styles.memoryIcon} aria-hidden="true">
              <BookOpenCheck size={22} />
            </span>
            <span>
              <small>MEMORY REFRESH</small>
              <strong>
                <span className="whitespace-nowrap">ทบทวนสั้น ๆ</span>{" "}
                <span className="whitespace-nowrap">ก่อนคุย</span>
              </strong>
            </span>
            <ChevronRight
              className={styles.memoryChevron}
              size={20}
              aria-hidden="true"
            />
          </button>
        </section>
      )}

      <BottomSheet
        open={!connected && reviewExpanded}
        onOpenChange={onReviewExpandedChange}
        title={
          <span className={styles.sheetHeader}>
            <span className={styles.memoryIcon} aria-hidden="true">
              <BookOpenCheck size={22} />
            </span>
            <span>
              <small aria-hidden="true">MEMORY REFRESH</small>
              <strong>
                <span className="whitespace-nowrap">ทบทวนสั้น ๆ</span>{" "}
                <span className="whitespace-nowrap">ก่อนคุย</span>
              </strong>
            </span>
          </span>
        }
      >
        <section className={styles.memoryOverview}>
          <small>เรื่องนี้พูดถึงอะไร</small>
          <p>{reviewSummary}</p>
        </section>
        {reviewKeyPoints.length > 0 && (
          <section className={styles.keyPoints}>
            <small>ภาพรวมตั้งแต่ต้นถึงท้ายบท</small>
            <ol>
              {reviewKeyPoints.map((sentence) => (
                <li key={sentence} lang="en">
                  {sentence}
                </li>
              ))}
            </ol>
          </section>
        )}
        {reviewWords.length > 0 && (
          <section className={styles.vocabularySection}>
            <small>คำศัพท์ช่วยจำ</small>
            <div className={styles.memoryWords}>
              {reviewWords.map((word) => (
                <span key={word.text}>
                  <strong lang="en">{word.text}</strong>
                  {word.meaning && <small>{word.meaning}</small>}
                </span>
              ))}
            </div>
          </section>
        )}
        {reviewQuestions.length > 0 && (
          <section className={styles.recallQuestions}>
            <small>ลองนึกคำตอบก่อนคุย</small>
            {reviewQuestions.map((question) => (
              <p key={question} lang="en">
                {question}
              </p>
            ))}
          </section>
        )}
        <div className={styles.sentenceStarter}>
          <small>ถ้ายังนึกไม่ออก เริ่มด้วย</small>
          <strong lang="en">“I remember that…”</strong>
        </div>
        {articleReview?.passage?.trim() && (
          <>
            <button
              type="button"
              className={styles.fullPassageButton}
              onClick={onToggleFullPassage}
              aria-expanded={fullPassageExpanded}
            >
              <span>
                {fullPassageExpanded ? "ซ่อนบทความเต็ม" : "เปิดดูบทความเต็ม"}
              </span>
              <ChevronDown size={20} aria-hidden="true" />
            </button>
            {fullPassageExpanded && (
              <section className={styles.fullPassage}>
                <small>บทความเต็ม</small>
                <p lang="en">{articleReview.passage}</p>
              </section>
            )}
          </>
        )}
        <p className={styles.memoryReassurance}>
          จำไม่ได้ไม่เป็นไร รีดี้จะช่วยใบ้ทีละขั้น
        </p>
      </BottomSheet>
    </>
  );
}
