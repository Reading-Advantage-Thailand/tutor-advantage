import { Check, Flame } from "lucide-react";
import { Chip, SurfaceCard } from "@tutor-advantage/ui";
import { cn } from "@/lib/utils";
import type { WeeklyGoalModel } from "../_lib/practiceModel";

const RING_SIZE = 80;
const RING_STROKE = 9;
const RING_RADIUS = (RING_SIZE - RING_STROKE - 4) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export interface WeeklyGoalCardProps {
  goal: WeeklyGoalModel;
}

/**
 * Gentle non-punitive weekly practice goal card.
 *
 * Houses the ONLY sunshine (`#ffc72c`) reward group on `/practice`
 * (`data-reward-group="sunshine"`): the progress ring and status pill.
 * Weekly activity bars use jade (`bg-brand-vivid`) and GPU `scaleY` only.
 */
export function WeeklyGoalCard({ goal }: WeeklyGoalCardProps) {
  const dashOffset = RING_CIRCUMFERENCE * (1 - goal.ringRatio);
  const badgeLabel = goal.isGoalMet
    ? "ครบเป้าแล้ว"
    : `${goal.activeDays} จาก ${goal.targetDays} วัน`;

  return (
    <SurfaceCard as="section" padding="md" aria-labelledby="practice-weekly-goal-title">
      <div className="flex items-center gap-3.5 sm:gap-4">
        {/* Single sunshine reward group on /practice */}
        <div
          data-reward-group="sunshine"
          className="relative flex size-[76px] shrink-0 items-center justify-center max-[340px]:size-[68px]"
          role="img"
          aria-label={`สัปดาห์นี้ฝึกแล้ว ${goal.activeDays} จากเป้าหมาย ${goal.targetDays} วัน`}
        >
          <svg
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            width="100%"
            height="100%"
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--track)"
              strokeWidth={RING_STROKE}
            />
            {goal.ringRatio > 0 ? (
              <>
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--accent-edge)"
                  strokeWidth={RING_STROKE + 1.5}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--accent-solid)"
                  strokeWidth={RING_STROKE - 1.5}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                />
              </>
            ) : null}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-none">
            <span className="font-sans text-[20px] font-bold text-fg tabular-nums max-[340px]:text-[18px]">
              {goal.activeDays}
            </span>
            <span className="mt-0.5 font-sans text-[12px] font-medium text-fg-subtle tabular-nums">
              /{goal.targetDays} วัน
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="practice-weekly-goal-title"
              className="font-heading text-[18px] leading-[1.35] font-bold text-fg text-balance"
            >
              เป้าหมายสัปดาห์นี้
            </h2>
            <Chip
              variant="sun"
              size="sm"
              icon={goal.isGoalMet ? Check : Flame}
            >
              {badgeLabel}
            </Chip>
          </div>
          <p className="mt-1.5 font-sans text-[14px] leading-[1.6] text-fg-muted text-balance">
            {goal.encouragement}
          </p>
        </div>
      </div>

      {/* 7-day ICT weekly activity bars (GPU transform: scaleY only, jade fill) */}
      <div className="mt-5 border-t border-hairline pt-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="font-sans text-[13px] font-semibold text-fg-muted">
            กิจกรรม 7 วันล่าสุด
          </span>
          <span className="font-sans text-[13px] font-semibold text-fg tabular-nums">
            รวม {goal.totalMinutes} นาที
          </span>
        </div>

        <ul className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {goal.bars.map((bar, index) => (
            <li
              key={`${bar.day}-${index}`}
              aria-label={`${bar.day} ${bar.minutes} นาที`}
              className="flex min-w-0 flex-col items-center gap-1"
            >
              <span
                aria-hidden="true"
                className="h-[18px] font-sans text-[12px] leading-[1.5] font-semibold text-brand-fg tabular-nums"
              >
                {bar.minutes > 0 ? bar.minutes : ""}
              </span>
              <span
                aria-hidden="true"
                className="relative flex h-14 w-full items-end overflow-hidden rounded-[10px] bg-fill-muted"
              >
                <span
                  style={{ transform: `scaleY(${bar.barRatio})` }}
                  className={cn(
                    "block h-full w-full origin-bottom rounded-[10px] transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none",
                    bar.active ? "bg-brand-vivid" : "bg-track",
                  )}
                />
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "font-sans text-[12px] leading-[1.5]",
                  bar.active ? "font-semibold text-fg" : "font-medium text-fg-muted",
                )}
              >
                {bar.day}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </SurfaceCard>
  );
}
