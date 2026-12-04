"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PartCompletion } from "../../../../lib/part-completion";

/** Persists student completions and retries failed writes without marking them as saved. */
export function PracticeProgress({ userId, cycleId, week, part, completed, locale, backHref, children }: {
  userId: string; cycleId: string; week: number; part: string; completed: boolean;
  locale: string; backHref: string; children: ReactNode;
}) {
  const router = useRouter();
  const canSave = useRef(!completed);
  const [failure, setFailure] = useState<"retry" | "return" | null>(null);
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
      router.refresh();
    }).catch(() => {
      canSave.current = true;
      setFailure("retry");
    });
  }, [userId, cycleId, week, part, router]);
  const thai = locale === "th";
  return (
    <PartCompletion.Provider value={record}>
      {children}
      {failure && <div role="alert" className="rounded-xl bg-[#fffaf0] px-4 py-2 text-[#3b1d0a]">
        <p>{thai ? "ยังบันทึกผลไม่ได้" : "Your progress could not be saved."}{" "}
          {failure === "return" && (thai ? "กรุณาเปิดกิจกรรมนี้จากคลาสอีกครั้ง" : "Open this activity again from your class.")}
        </p>
        {failure === "return"
          ? <a className="inline-flex min-h-11 items-center font-semibold underline" href={backHref}>
              {thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class"}
            </a>
          : <button className="min-h-11 font-semibold underline" type="button" onClick={() => record(part)}>
              {thai ? "ลองอีกครั้ง" : "Retry"}
            </button>}
      </div>}
    </PartCompletion.Provider>
  );
}
