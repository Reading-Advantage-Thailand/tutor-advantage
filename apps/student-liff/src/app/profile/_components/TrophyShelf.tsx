import {
  Award,
  BookCheck,
  Compass,
  Flame,
  Footprints,
  Mic,
  Music,
  Radio,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { StudentBadge, StudentBadgeCode } from "@tutor-advantage/api-client";
import { cn } from "@/lib/utils";

interface BadgeMeta {
  code: StudentBadgeCode;
  label: string;
  hint: string;
  icon: LucideIcon;
}

const BADGE_CATALOG: readonly BadgeMeta[] = [
  { code: "FIRST_STEP", label: "ก้าวแรก", hint: "เรียนจบกิจกรรมแรก", icon: Footprints },
  { code: "VOICE_BUDDY", label: "เพื่อนฝึกพูด", hint: "ฝึกพูดกับรีดี้ครบ 30 วิ", icon: Mic },
  { code: "LIVE_STAR", label: "ดาวห้องสด", hint: "ร่วมเรียนห้องสดครั้งแรก", icon: Radio },
  { code: "TRIO_WEEK", label: "ครบ 3 กิจกรรม", hint: "ทำครบทั้งนิทาน ผสมเสียง เพลง", icon: Music },
  { code: "HALFWAY_EXPLORER", label: "นักสำรวจครึ่งทาง", hint: "เรียนเกิน 50% ของเล่ม", icon: Compass },
  { code: "BOOK_FINISHER", label: "พิชิตเล่มแรก", hint: "เรียนจบ 100% ของเล่ม", icon: BookCheck },
  { code: "STEADY_READER", label: "นักอ่านสม่ำเสมอ", hint: "เรียนต่อเนื่อง 3 สัปดาห์", icon: Flame },
  { code: "WEEK8_REVIEWER", label: "นักทบทวนยอดเยี่ยม", hint: "ครบ 7 สัปดาห์ Storytime", icon: Award },
];

export interface TrophyShelfProps {
  badges: StudentBadge[];
}

/**
 * Safe-V1 Kid Trophy Shelf (deterministic earned badges only; calm silhouettes for unearned).
 * Zero emoji as UI icons — Lucide outline/filled reward icons only.
 */
export function TrophyShelf({ badges }: TrophyShelfProps) {
  const unlockedSet = new Set(badges.map((b) => b.code));
  const unlockedCount = unlockedSet.size;

  return (
    <section aria-labelledby="trophy-shelf-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 id="trophy-shelf-title" className="t-section flex items-center gap-2">
          <Trophy aria-hidden="true" className="size-5 text-icon-amber" strokeWidth={2.2} />
          ชั้นถ้วยรางวัลของฉัน
        </h2>
        <span className="text-[13px] font-semibold text-fg-muted tabular-nums">
          {unlockedCount}/{BADGE_CATALOG.length}
        </span>
      </div>

      {unlockedCount === 0 ? (
        <p className="rounded-[18px] border-[1.5px] border-clay-rim bg-surface-muted px-4 py-3 text-[14px] leading-[1.6] text-fg-muted">
          ยังไม่มีรางวัล รีดี้รอฉลองชิ้นแรกอยู่นะ — ทำกิจกรรมต่อเพื่อสะสมเพิ่มนะ
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {BADGE_CATALOG.map((item) => {
          const unlocked = unlockedSet.has(item.code);
          const Icon = item.icon;
          return (
            <div
              key={item.code}
              data-badge-code={item.code}
              data-unlocked={unlocked ? "true" : "false"}
              className={cn(
                "flex min-h-[108px] flex-col items-center justify-center gap-1.5 rounded-[20px] border-[1.5px] px-2.5 py-3 text-center",
                unlocked
                  ? "border-brand-soft-border bg-brand-soft/60 text-fg"
                  : "border-clay-rim bg-surface-muted/70 text-fg-subtle",
              )}
            >
              <span
                className={cn(
                  "flex size-10 items-center justify-center rounded-full",
                  unlocked
                    ? "bg-brand-solid text-on-brand"
                    : "bg-tile-neutral text-icon-neutral opacity-65",
                )}
              >
                <Icon aria-hidden="true" className="size-5" strokeWidth={2.2} />
              </span>
              <span className="text-[13px] font-semibold leading-[1.35] [text-wrap:balance]">
                {item.label}
              </span>
              <span className="text-[12px] leading-[1.35] opacity-85 [text-wrap:balance]">
                {unlocked ? "ปลดล็อกแล้ว" : item.hint}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
