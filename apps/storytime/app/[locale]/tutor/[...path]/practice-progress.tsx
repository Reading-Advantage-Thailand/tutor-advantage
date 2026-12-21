"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { CelebrationOverlay } from "@tutor-advantage/ui";
import { PartCompletion } from "../../../../lib/part-completion";

const CELEBRATION_TITLES = {
  th: {
    book: "อ่านจบแล้ว เก่งมาก!",
    decodable: "ฝึกผสมเสียงจบแล้ว!",
    song: "ร้องเพลงจบแล้ว!",
  },
  en: {
    book: "Story finished! Great job!",
    decodable: "Phonics finished! Great job!",
    song: "Song finished! Great job!",
  },
} as const;

/** Persists student completions, celebrates saved milestones, and retries failures honestly. */
export function PracticeProgress({ userId, cycleId, week, part, completed, locale, backHref, children }: {
  userId: string; cycleId: string; week: number; part: string; completed: boolean;
  locale: string; backHref: string; children: ReactNode;
}) {
  const router = useRouter();
  const canSave = useRef(!completed);
  const [failure, setFailure] = useState<"retry" | "return" | null>(null);
  const [celebrating, setCelebrating] = useState(false);

  const record = useCallback((key: string | undefined) => {
    if (key !== part || !canSave.current) return;
    canSave.current = false;
    setFailure(null);
    void fetch("/api/tutor/complete", {
      method: "POST", credentials: "same-origin", cache: "no-store", keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, cycleId, week, part }),
    }).then(response => {
      if (response.status === 401 || response.status === 403) {
        setFailure("return");
        return;
      }
      if (!response.ok) throw new Error();
      setCelebrating(true);
      router.refresh();
    }).catch(() => {
      canSave.current = true;
      setFailure("retry");
    });
  }, [userId, cycleId, week, part, router]);

  const thai = locale === "th";
  const partKey = part === "book" || part === "decodable" || part === "song" ? part : "book";
  const celebrationTitle = thai ? CELEBRATION_TITLES.th[partKey] : CELEBRATION_TITLES.en[partKey];

  return (
    <PartCompletion.Provider value={record}>
      {children}
      {celebrating && !failure && (
        <CelebrationOverlay
          open={celebrating}
          variant="banner"
          mood="cheer"
          title={celebrationTitle}
          subtitle={thai ? `บันทึกความคืบหน้าสัปดาห์ที่ ${week} แล้ว` : `Week ${week} progress saved.`}
          rewardChip={thai ? "+1 ดาว" : "+1 Star"}
          primaryAction={{
            label: thai ? "เก่งมาก ไปต่อเลย" : "Keep going",
            onClick: () => setCelebrating(false),
          }}
          secondaryAction={{
            label: thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class",
            onClick: () => window.location.assign(backHref),
          }}
          onDismiss={() => setCelebrating(false)}
          className="mt-2"
        />
      )}
      {failure && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[var(--radius-card)] border-[1.5px] border-warning-border bg-warning-bg px-4 py-3 text-warning-fg"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-[15px] leading-[1.6]">
              {thai ? "ยังบันทึกผลไม่ได้" : "Your progress could not be saved."}{" "}
              {failure === "return" && (thai ? "กรุณาเปิดกิจกรรมนี้จากคลาสอีกครั้ง" : "Open this activity again from your class.")}
            </p>
            {failure === "return"
              ? <a className="inline-flex min-h-12 w-fit items-center font-semibold underline underline-offset-4" href={backHref}>
                  {thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class"}
                </a>
              : <button className="inline-flex min-h-12 w-fit items-center font-semibold underline underline-offset-4" type="button" onClick={() => record(part)}>
                  {thai ? "ลองอีกครั้ง" : "Retry"}
                </button>}
          </div>
        </div>
      )}
    </PartCompletion.Provider>
  );
}
