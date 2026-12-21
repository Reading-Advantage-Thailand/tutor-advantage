"use client";

import { useState, type ReactNode } from "react";

/** Only the phone that played this round still has the 3D celebration to show. */
export function WizardClassStage({ savedResult, leaderboard, children }: {
  savedResult: ReactNode; leaderboard: ReactNode; children: ReactNode;
}) {
  const [enteredWithResult] = useState(Boolean(savedResult));
  if (enteredWithResult) return savedResult;

  return (
    <div data-motion="full" className="phase-enter fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-background">
      {children}
      {savedResult && (
        <details className="max-h-[45%] shrink-0 overflow-auto border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)]">
          <summary className="min-h-11 cursor-pointer content-center px-4 text-sm font-semibold text-fg">
            รอคุณครูไปหน้าถัดไป · ดูอันดับ
          </summary>
          {leaderboard}
        </details>
      )}
    </div>
  );
}
