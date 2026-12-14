import { AlertCircle, Brain, CheckCircle2, Clock } from "lucide-react";
import { Chip, EmptyState, UserAvatar } from "@/components/app";
import { formatThaiDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { PanelCard } from "./PanelCard";

export interface ClassTrickyTerm {
  termKey: string;
  label: string;
  kind: "VOCAB" | "SENTENCE";
  studentCount: number;
  missCount: number;
}

export interface ClassStudyStudent {
  userId: string;
  displayName: string | null;
  practicedThisWeek: boolean;
  masteredCount: number;
  needsReviewCount: number;
  reviewCount: number;
  soloPlayCount: number;
  lastActivityAt: string | null;
  topMissedTerms: string[];
}

export interface ClassStudySummary {
  classId: string;
  totals: {
    activeStudents: number;
    practicedThisWeekCount: number;
    totalReviews: number;
    totalSoloPlays: number;
    masteredTerms: number;
  };
  trickyTerms: ClassTrickyTerm[];
  students: ClassStudyStudent[];
}

/**
 * Between-class independent study visibility for tutors (Smart Review + Solo Arcade + tricky words).
 * Server component, matching VoicePracticeSection and PanelCard conventions.
 */
export function StudyPracticeSection({ summary }: { summary: ClassStudySummary | null }) {
  const hasAnyActivity =
    Boolean(summary) &&
    ((summary?.totals.totalReviews ?? 0) > 0 ||
      (summary?.totals.totalSoloPlays ?? 0) > 0 ||
      (summary?.trickyTerms.length ?? 0) > 0 ||
      (summary?.students.some((s) => Boolean(s.lastActivityAt)) ?? false));

  return (
    <PanelCard
      id="class-study-title"
      icon={Brain}
      tone="purple"
      title={t("tutorClass.study.title")}
      description={t("tutorClass.study.description")}
      flush
    >
      {!summary || summary.students.length === 0 || !hasAnyActivity ? (
        <EmptyState
          compact
          icon={Brain}
          title={t("tutorClass.study.empty")}
          description={t("tutorClass.study.emptyDescription")}
        />
      ) : (
        <div>
          {/* 4-metric overview */}
          <div className="border-b border-hairline px-4 py-3.5 md:px-5">
            <dl className="ds-well grid grid-cols-2 divide-y divide-hairline sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="min-w-0 px-3 py-2.5">
                <dt className="text-[0.8125rem] leading-[1.45] text-fg-muted">
                  {t("tutorClass.study.practicedThisWeek")}
                </dt>
                <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                  {summary.totals.practicedThisWeekCount}/{summary.totals.activeStudents}{" "}
                  {t("tutorClass.study.studentsUnit")}
                </dd>
              </div>
              <div className="min-w-0 px-3 py-2.5">
                <dt className="text-[0.8125rem] leading-[1.45] text-fg-muted">
                  {t("tutorClass.study.masteredWords")}
                </dt>
                <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                  {summary.totals.masteredTerms} {t("tutorClass.study.wordsUnit")}
                </dd>
              </div>
              <div className="min-w-0 px-3 py-2.5">
                <dt className="text-[0.8125rem] leading-[1.45] text-fg-muted">
                  {t("tutorClass.study.reviewRuns")}
                </dt>
                <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                  {summary.totals.totalReviews} {t("tutorClass.study.timesUnit")}
                </dd>
              </div>
              <div className="min-w-0 px-3 py-2.5">
                <dt className="text-[0.8125rem] leading-[1.45] text-fg-muted">
                  {t("tutorClass.study.soloPlays")}
                </dt>
                <dd className="mt-0.5 text-[0.9375rem] font-semibold text-fg tabular">
                  {summary.totals.totalSoloPlays} {t("tutorClass.study.roundsUnit")}
                </dd>
              </div>
            </dl>

            {/* Class-wide tricky words to review in the next live class */}
            {summary.trickyTerms.length > 0 ? (
              <div className="mt-3.5 rounded-(--radius-ctl) bg-warning-bg px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-warning-fg">
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    {t("tutorClass.study.trickyHeading")}
                  </span>
                  <span className="text-xs leading-[1.5] text-warning-fg/90">
                    {t("tutorClass.study.trickyHint")}
                  </span>
                </div>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {summary.trickyTerms.map((item) => (
                    <li
                      key={item.termKey}
                      className="inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-surface px-2.5 py-1 text-xs leading-none font-medium text-fg"
                    >
                      <span lang="en" className="font-semibold">
                        {item.label}
                      </span>
                      <span className="text-fg-muted tabular">
                        {item.studentCount} {t("tutorClass.study.studentsUnit")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Per-student practice list */}
          <ul className="divide-y divide-hairline">
            {summary.students.map((student) => {
              const name = student.displayName || t("tutorClass.students.unnamed");
              const lastDate = student.lastActivityAt ? formatThaiDate(student.lastActivityAt) : null;
              return (
                <li key={student.userId} className="flex min-w-0 gap-3 px-4 py-3.5 md:px-5">
                  <UserAvatar name={student.displayName} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-base leading-normal font-semibold text-fg" title={name}>
                          {name}
                        </p>
                        <p className="mt-0.5 text-sm leading-[1.5] text-fg-muted tabular">
                          {t("tutorClass.study.masteredWords")} {student.masteredCount} ·{" "}
                          {t("tutorClass.study.dueLabel")} {student.needsReviewCount} ·{" "}
                          {t("tutorClass.study.soloPlays")} {student.soloPlayCount} {t("tutorClass.study.roundsUnit")}
                        </p>
                      </div>
                      <Chip tone={student.practicedThisWeek ? "brand" : "neutral"} size="sm">
                        {student.practicedThisWeek ? (
                          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {student.practicedThisWeek
                          ? t("tutorClass.study.statusPracticed")
                          : t("tutorClass.study.statusNotYet")}
                      </Chip>
                    </div>
                    <p className="mt-1 text-xs leading-[1.5] text-fg-muted">
                      {lastDate
                        ? `${t("tutorClass.study.lastActivePrefix")} ${lastDate}`
                        : t("tutorClass.study.noActivityYet")}
                    </p>
                    {student.topMissedTerms.length > 0 ? (
                      <p className="mt-1.5 text-xs leading-[1.6] text-fg-muted">
                        <strong className="font-semibold text-fg">{t("tutorClass.study.studentTrickyPrefix")}</strong>{" "}
                        <span lang="en">{student.topMissedTerms.slice(0, 3).join(", ")}</span>
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </PanelCard>
  );
}
