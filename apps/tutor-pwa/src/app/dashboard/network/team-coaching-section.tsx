import { AlertTriangle, CheckCircle2, GraduationCap, Sparkles } from "lucide-react";
import { Chip, Section, Surface, UserAvatar } from "@/components/app";
import { formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { TeamCoachingReason, TeamCoachingResponse, TeamCoachingStatus } from "./network-data";

const REASON_KEY: Record<TeamCoachingReason, Parameters<typeof t>[0]> = {
  low_rating: "dashboardNetwork.coachingReasonLowRating",
  low_accuracy: "dashboardNetwork.coachingReasonLowAccuracy",
  no_recent_sessions: "dashboardNetwork.coachingReasonNoRecentSessions",
  no_active_classes: "dashboardNetwork.coachingReasonNoActiveClasses",
};

function StatusBadge({ status }: { status: TeamCoachingStatus }) {
  if (status === "needs_support") {
    return (
      <Chip tone="warning" size="sm">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
        {t("dashboardNetwork.coachingStatusNeedsSupport")}
      </Chip>
    );
  }
  if (status === "new_tutor") {
    return (
      <Chip tone="neutral" size="sm">
        <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
        {t("dashboardNetwork.coachingStatusNewTutor")}
      </Chip>
    );
  }
  return (
    <Chip tone="brand" size="sm">
      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
      {t("dashboardNetwork.coachingStatusOnTrack")}
    </Chip>
  );
}

/**
 * Upline coaching section (FR-013): surfaces direct trainees' teaching
 * consistency, student accuracy, and ratings so uplines can coach effectively.
 */
export function TeamCoachingSection({ coaching }: { coaching: TeamCoachingResponse }) {
  return (
    <Section title={t("dashboardNetwork.coachingTitle")}>
      <Surface as="div" padding="none" className="overflow-hidden">
        <div className="border-b border-hairline px-4 py-3.5 md:px-5">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-(--radius-tile) bg-tile-brand text-icon-brand">
              <GraduationCap className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm leading-[1.6] text-fg-muted">{t("dashboardNetwork.coachingDescription")}</p>
          </div>

          <dl className="ds-well mt-3.5 grid grid-cols-3 divide-x divide-hairline text-center">
            <div className="px-2.5 py-2.5">
              <dt className="text-xs leading-[1.4] text-fg-muted">{t("dashboardNetwork.coachingTeamCount")}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                {formatNumber(coaching.teamSize)} {t("dashboardNetwork.coachingPersonsUnit")}
              </dd>
            </div>
            <div className="px-2.5 py-2.5">
              <dt className="text-xs leading-[1.4] text-fg-muted">{t("dashboardNetwork.coachingActive30d")}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-semibold text-brand-fg tabular">
                {formatNumber(coaching.activeTraineesCount)} {t("dashboardNetwork.coachingPersonsUnit")}
              </dd>
            </div>
            <div className="px-2.5 py-2.5">
              <dt className="text-xs leading-[1.4] text-fg-muted">
                {t("dashboardNetwork.coachingNeedsSupportCount")}
              </dt>
              <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                {formatNumber(coaching.needsCoachingCount)} {t("dashboardNetwork.coachingPersonsUnit")}
              </dd>
            </div>
          </dl>
        </div>

        <ul className="divide-y divide-hairline">
          {coaching.trainees.map((trainee) => (
            <li key={trainee.userId} className="flex min-w-0 gap-3 px-4 py-3.5 md:px-5">
              <UserAvatar name={trainee.displayName} toneKey={trainee.userId} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base leading-normal font-semibold text-fg" title={trainee.displayName}>
                      {trainee.displayName}
                    </p>
                    <p className="mt-0.5 text-sm leading-[1.5] text-fg-muted tabular">
                      {t("dashboardNetwork.coachingMetricClasses")} {formatNumber(trainee.activeClassesCount)} ·{" "}
                      {t("dashboardNetwork.coachingMetricStudents")} {formatNumber(trainee.activeStudentsCount)} ·{" "}
                      {t("dashboardNetwork.coachingMetricSessions30d")} {formatNumber(trainee.sessionsLast30Days)}
                    </p>
                  </div>
                  <StatusBadge status={trainee.coachingStatus} />
                </div>

                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-[1.5] text-fg-muted tabular">
                  <span>
                    {t("dashboardNetwork.coachingMetricAccuracy")}:{" "}
                    <strong className="font-semibold text-fg">
                      {trainee.studentAccuracyPct !== null
                        ? `${trainee.studentAccuracyPct}%`
                        : t("dashboardNetwork.coachingNoData")}
                    </strong>
                  </span>
                  <span>
                    {t("dashboardNetwork.coachingMetricRating")}:{" "}
                    <strong className="font-semibold text-fg">
                      {trainee.avgRating !== null
                        ? `${formatNumber(trainee.avgRating, 1)}/5 (${trainee.reviewCount})`
                        : t("dashboardNetwork.coachingNoData")}
                    </strong>
                  </span>
                </div>

                {trainee.coachingReason ? (
                  <p className="mt-2 rounded-(--radius-ctl) bg-warning-bg px-3 py-2 text-xs leading-[1.6] text-warning-fg">
                    {t(REASON_KEY[trainee.coachingReason])}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Surface>
    </Section>
  );
}
