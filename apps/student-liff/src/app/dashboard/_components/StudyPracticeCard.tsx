import Link from "next/link";
import { Brain, Check, CheckCircle2, Gamepad2, Sparkles } from "lucide-react";
import { Chip, IconTile } from "@/components/mobile";
import { buttonVariants } from "@/components/ui/button";
import type { StudentStudySummary } from "@/lib/enrollmentStatus";
import { t, type I18nKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { buildStudyHref } from "./dashboardModel";

const cardClass =
  "rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface px-[18px] pt-[18px] pb-5 shadow-[var(--shadow-card)]";

const WEEKDAY_KEYS: readonly I18nKey[] = [
  "dashboard.studyDayMon",
  "dashboard.studyDayTue",
  "dashboard.studyDayWed",
  "dashboard.studyDayThu",
  "dashboard.studyDayFri",
  "dashboard.studyDaySat",
  "dashboard.studyDaySun",
];

export interface StudyPracticeCardProps {
  summary: StudentStudySummary;
}

/**
 * Between-class Guided Loop entry card on Home:
 * - One clear tap into `/study/[articleId]` (Smart Review + Solo Arcade)
 * - Gentle 7-day Mon–Sun weekly tracker (non-punishing, target 3 days/week)
 * - Real persisted counters (due, mastered, solo plays) with tabular numerals
 * - Uses tonal `brandSoft` CTA so NextUpCard stays the screen's single primary button
 */
export function StudyPracticeCard({ summary }: StudyPracticeCardProps) {
  const href = buildStudyHref(summary);
  const weekDays = summary.weekDays.length === 7 ? summary.weekDays : Array<boolean>(7).fill(false);
  const goal = summary.weeklyGoal || 3;
  const reachedGoal = summary.activeDaysThisWeek >= goal;

  const title = summary.practicedToday ? t("dashboard.studyCardDoneTitle") : t("dashboard.studyCardTitle");
  const subtitle =
    summary.needsReviewCount > 0 ? t("dashboard.studyCardSubtitleDue") : t("dashboard.studyCardSubtitleFresh");
  const ctaLabel = summary.practicedToday ? t("dashboard.studyCtaPlayMore") : t("dashboard.studyCtaStart");

  return (
    <section aria-labelledby="study-practice-heading" className={cardClass}>
      <div className="flex items-start gap-3.5">
        <IconTile icon={Brain} tone="purple" size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone={reachedGoal || summary.practicedToday ? "brand" : "neutral"} size="sm">
              {reachedGoal || summary.practicedToday ? (
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="tabular-nums">
                {t("dashboard.studyWeeklyGoalPrefix")} {summary.activeDaysThisWeek}/{goal}{" "}
                {t("dashboard.studyWeeklyDaysUnit")}
              </span>
            </Chip>
          </div>
          <h2 id="study-practice-heading" className="t-title-m mt-1.5 text-fg">
            {title}
          </h2>
          <p className="t-body-s mt-0.5 text-fg-muted">{subtitle}</p>
        </div>
      </div>

      {/* Gentle 7-day Mon–Sun tracker: neutral clay for unpracticed days, never red */}
      <div
        className="mt-4 grid grid-cols-7 gap-1.5 rounded-[14px] border border-clay-rim bg-app px-2.5 py-2.5"
        role="list"
        aria-label={`${t("dashboard.studyWeeklyGoalPrefix")} ${summary.activeDaysThisWeek}/${goal} ${t("dashboard.studyWeeklyDaysUnit")}`}
      >
        {WEEKDAY_KEYS.map((dayKey, index) => {
          const done = Boolean(weekDays[index]);
          const isToday = index === summary.todayIndex;
          return (
            <div key={dayKey} role="listitem" className="flex flex-col items-center gap-1.5">
              <span
                className={cn(
                  "text-xs leading-none font-semibold",
                  isToday ? "text-brand-fg" : "text-fg-muted",
                )}
              >
                {t(dayKey)}
              </span>
              <span
                aria-label={`${t(dayKey)}: ${done ? t("common.done") : "-"}`}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-[1.5px] transition-colors duration-200",
                  done
                    ? "border-brand-solid bg-brand-solid text-on-brand"
                    : isToday
                      ? "border-brand-solid bg-surface text-brand-fg"
                      : "border-clay-rim bg-surface text-fg-muted",
                )}
              >
                {done ? (
                  <Check className="size-3.5 stroke-[2.6]" aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn("size-1.5 rounded-full", isToday ? "bg-brand-solid" : "bg-clay-rim")}
                  />
                )}
              </span>
            </div>
          );
        })}
      </div>

      {/* Compact persisted stats */}
      <dl className="mt-3 grid grid-cols-3 divide-x divide-clay-rim rounded-[14px] border border-clay-rim bg-app py-2 text-center">
        <div className="px-2">
          <dt className="text-xs leading-[1.4] text-fg-muted">{t("dashboard.studyStatDue")}</dt>
          <dd className="mt-0.5 font-heading text-base font-bold text-fg tabular-nums">
            {summary.needsReviewCount}
          </dd>
        </div>
        <div className="px-2">
          <dt className="text-xs leading-[1.4] text-fg-muted">{t("dashboard.studyStatMastered")}</dt>
          <dd className="mt-0.5 font-heading text-base font-bold text-brand-fg tabular-nums">
            {summary.masteredCount}
          </dd>
        </div>
        <div className="px-2">
          <dt className="text-xs leading-[1.4] text-fg-muted">{t("dashboard.studyStatSolo")}</dt>
          <dd className="mt-0.5 font-heading text-base font-bold text-fg tabular-nums">
            {summary.totalSoloPlays}
          </dd>
        </div>
      </dl>

      <Link
        href={href}
        id="dashboard-study-cta"
        className={cn(buttonVariants({ variant: "brandSoft", size: "cta" }), "mt-4 w-full cursor-pointer")}
      >
        {summary.practicedToday ? <Gamepad2 aria-hidden="true" /> : <Brain aria-hidden="true" />}
        {ctaLabel}
      </Link>
    </section>
  );
}
