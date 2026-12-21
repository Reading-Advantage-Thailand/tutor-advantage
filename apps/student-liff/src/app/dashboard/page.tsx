"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import type { AdventurePathNode, StudentLearningHome } from "@tutor-advantage/api-client";
import { AdventurePathMap } from "@tutor-advantage/ui/edtech/AdventurePathMap";
import { ReedyMascot } from "@tutor-advantage/ui/edtech/ReedyMascot";
import type { PathNodeData } from "@tutor-advantage/ui/edtech/PathNode";
import { EmptyState, ErrorState, FilterChip, HScroll, Screen } from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { buttonVariants } from "@/components/ui/button";
import { mutateResource, useCachedResource } from "@/lib/cachedResource";
import { formatLevelLabel, type DashboardSummary, type Enrollment } from "@/lib/enrollmentStatus";
import { dashboardResourceKey } from "@/lib/resourceKeys";
import { t } from "@/lib/i18n";
import {
  fetchStudentLearningHome,
  learningHomeResourceKey,
} from "@/lib/learningHome";
import {
  buildAdventureUnits,
  buildClassChipLabel,
  findCurrentUnlockedNode,
  getAdventureMascotLine,
} from "./_components/adventurePathModel";
import { DashboardHero } from "./_components/DashboardHero";
import { DashboardSkeleton } from "./_components/DashboardSkeleton";
import { InviteFriendCard } from "./_components/InviteFriendCard";
import { LessonActionSheet } from "./_components/LessonActionSheet";
import { LiffErrorState } from "./_components/LiffErrorState";
import { NextUpCard } from "./_components/NextUpCard";
import { PendingPaymentNotice } from "./_components/PendingPaymentNotice";
import { StudyPracticeCard } from "./_components/StudyPracticeCard";
import { TodayHistory } from "./_components/TodayHistory";
import { useUnreadChime } from "./_components/useUnreadChime";
import { fetchDashboardSummary } from "@/lib/resourceKeys";

const overlapClass = "relative z-[3] -mt-[30px] flex flex-col gap-5 px-4 pb-6";

function toEnrollment(cls: StudentLearningHome["classes"][number]): Enrollment {
  return {
    id: cls.classId,
    cycleId: cls.activeCycleId ?? undefined,
    name: cls.name,
    tutorName: cls.tutorName,
    status: cls.status,
    nextSession: cls.nextSession,
    progress: cls.progressPercent,
    bookName: cls.bookName,
    bookCode: cls.bookCode,
    seriesCefr: cls.seriesCefr,
    isLive: cls.isLive,
  };
}

function toPendingEnrollment(p: StudentLearningHome["pendingPayments"][number]): Enrollment {
  return {
    id: p.classId,
    cycleId: p.cycleId ?? undefined,
    name: p.name,
    tutorName: p.tutorName,
    status: p.status,
    nextSession: p.nextSession,
    progress: 0,
    bookName: p.bookName,
    bookCode: p.bookCode,
    seriesCefr: p.seriesCefr,
    price: p.priceThb,
  };
}

export default function DashboardPage() {
  const { isReady, profile, error: liffError } = useLiff();
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [sheetNode, setSheetNode] = useState<AdventurePathNode | null>(null);

  const resourceKey = profile
    ? learningHomeResourceKey(profile.userId, selectedClassId, selectedCycleId)
    : null;

  const { data, error, isLoading, isValidating, refetch } =
    useCachedResource<StudentLearningHome>(
      resourceKey,
      () =>
        fetchStudentLearningHome({
          classId: selectedClassId ?? undefined,
          cycleId: selectedCycleId ?? undefined,
        }),
      { enabled: isReady, keepPreviousData: true },
    );

  useUnreadChime(resourceKey, data ? data.unreadMessages : undefined);

  // Keep TabBar badge (unread chat + live pulse) in sync without extra network fetches.
  useEffect(() => {
    if (!profile || !data) return;
    mutateResource<DashboardSummary>(dashboardResourceKey(profile.userId), {
      unreadMessages: data.unreadMessages,
      weekStreak: data.rewards.weekStreak,
      activeEnrollments: data.activeEnrollments,
      recentClasses: data.classes.map(toEnrollment),
      shareableClasses: data.classes.filter((c) => Boolean(c.classId)).map(toEnrollment),
      todayHistory: data.todayHistory as unknown as DashboardSummary["todayHistory"],
    });
  }, [profile, data]);

  const { data: studyFallback } = useCachedResource<DashboardSummary>(
    profile && data && data.classes.length > 0 ? `${profile.userId}:dashboard-study-summary` : null,
    fetchDashboardSummary,
    { enabled: isReady, staleTime: 60_000, revalidateOnFocus: false },
  );

  const units = useMemo(() => buildAdventureUnits(data), [data]);
  const mascotLine = useMemo(() => getAdventureMascotLine(data), [data]);

  if (!isReady) return <DashboardSkeleton />;

  if (!profile) {
    return (
      <Screen>
        <LiffErrorState headingLevel="h1" className="flex-1 justify-center" />
      </Screen>
    );
  }

  const name = profile.displayName || t("dashboard.defaultName");
  const primary = data?.primaryClass ?? null;
  const levelLabel = formatLevelLabel(
    primary ? { bookName: primary.bookName, seriesCefr: primary.seriesCefr } : null,
  );
  const weekStreak = data?.rewards.weekStreak ?? 0;
  const stars = data?.rewards.stars ?? 0;

  const heroProps = {
    name,
    pictureUrl: profile.pictureUrl,
    levelLabel,
    weekStreak,
    stars,
    chipsLoading: isLoading,
  };

  if (isLoading && !data) {
    return <DashboardSkeleton hero={<DashboardHero {...heroProps} reedy={null} />} />;
  }

  if (error && !data) {
    return (
      <Screen>
        <DashboardHero {...heroProps} reedy={null} />
        <div className={overlapClass}>
          {liffError ? (
            <LiffErrorState card />
          ) : (
            <ErrorState card onRetry={() => void refetch()} retrying={isValidating} />
          )}
        </div>
      </Screen>
    );
  }

  const isEmpty = Boolean(data && data.classes.length === 0 && data.pendingPayments.length === 0);
  const pendingEnrollments = (data?.pendingPayments ?? []).map(toPendingEnrollment);
  const shareableEnrollments = (data?.classes ?? []).filter((c) => Boolean(c.classId)).map(toEnrollment);
  const todayHistory = (data?.todayHistory ?? []) as unknown as Array<{
    sessionId: string;
    date: string;
    rank: number;
    totalParticipants: number;
    articleTitle: string;
    tutorName: string;
    score: number;
  }>;

  const handleSelectPathNode = (nodeData: PathNodeData) => {
    const raw = data?.adventurePath.nodes.find((n) => n.nodeId === nodeData.id) ?? null;
    if (raw) setSheetNode(raw);
  };

  const handleJumpToCurrent = () => {
    if (!data) return;
    const current = findCurrentUnlockedNode(data.adventurePath.nodes);
    if (!current) return;
    const el = document.querySelector(`[data-path-node="${current.nodeId}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setSheetNode(current);
  };

  const activeNodeIndex =
    data?.adventurePath.nodes.findIndex((n) => n.state === "current") ?? -1;
  const activeNodeId =
    activeNodeIndex >= 0 ? data?.adventurePath.nodes[activeNodeIndex]?.nodeId : undefined;
  // AdventurePathMap wave offsets cycle [0, +48, 0, -48]: flip Reedy left when the active node shifts right.
  const placeMascotLeft = activeNodeIndex >= 0 && activeNodeIndex % 4 === 1;

  // Compact Reedy companion anchored beside the current Adventure Path node on the roomy side.
  // Hides the floating speech bubble on ultra-narrow (<360px) screens so nothing clips.
  const mascotSlot = (
    <div
      className={
        placeMascotLeft
          ? "relative flex -translate-x-[calc(100%+96px)] flex-col items-center"
          : "relative flex flex-col items-center"
      }
    >
      <p className="bubble mb-1.5 hidden w-[112px] px-2.5 py-1.5 text-center font-sans text-[12px] font-semibold leading-[1.35] text-balance min-[390px]:block sm:w-[136px]">
        {mascotLine}
      </p>
      <ReedyMascot mood="happy" size="sm" float decorative className="max-[359px]:hidden" />
    </div>
  );

  return (
    <Screen>
      {/* Keep single Reedy inside AdventurePathMap (or Empty/Error card) — never duplicate in hero */}
      <DashboardHero {...heroProps} reedy={null} />

      <div className={overlapClass}>
        {primary && primary.isLive ? (
          <NextUpCard enrollment={toEnrollment(primary)} kind="live" needsPayment={false} />
        ) : null}

        <PendingPaymentNotice pending={pendingEnrollments} />

        {studyFallback?.studySummary ? <StudyPracticeCard summary={studyFallback.studySummary} /> : null}

        {isEmpty ? (
          <EmptyState
            card
            icon={Sparkles}
            mascot="calm"
            title={t("dashboard.noClasses")}
            description={t("dashboard.noClassesSub")}
            action={
              <Link href="/courses" className={buttonVariants({ variant: "brand", size: "cta" })}>
                {t("dashboard.pathBrowseCourses")}
              </Link>
            }
          />
        ) : null}

        {/* Compact Class / Book Switcher */}
        {data && (data.classes.length > 1 || (primary && primary.cycles.length > 1)) ? (
          <div className="flex flex-col gap-2">
            {data.classes.length > 1 ? (
              <HScroll aria-label={t("dashboard.pathSwitchClass")}>
                {data.classes.map((cls) => (
                  <FilterChip
                    key={cls.classId}
                    selected={primary?.classId === cls.classId}
                    onClick={() => {
                      setSelectedClassId(cls.classId);
                      setSelectedCycleId(null);
                    }}
                  >
                    {buildClassChipLabel(cls)}
                  </FilterChip>
                ))}
              </HScroll>
            ) : null}
            {primary && primary.cycles.length > 1 ? (
              <HScroll aria-label={t("dashboard.pathSwitchBook")}>
                {primary.cycles.map((cyc) => (
                  <FilterChip
                    key={cyc.id}
                    selected={(data.selectedCycleId ?? primary.activeCycleId) === cyc.id}
                    onClick={() => setSelectedCycleId(cyc.id)}
                  >
                    {cyc.title}
                  </FilterChip>
                ))}
              </HScroll>
            ) : null}
          </div>
        ) : null}

        {/* Winding Adventure Learning Path */}
        {units.length > 0 ? (
          <section aria-label={t("dashboard.pathTitle")} className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="t-section">{t("dashboard.pathTitle")}</h2>
              <Link href="/practice" className="link text-[14px]">
                {t("app.navPractice")} →
              </Link>
            </div>
            <p className="px-1 text-[13px] font-medium leading-[1.5] text-fg-muted min-[390px]:hidden">
              {mascotLine}
            </p>
            <div className="rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface px-3 py-5 shadow-[var(--shadow-card)] overflow-x-clip">
              <AdventurePathMap
                units={units}
                activeNodeId={activeNodeId}
                onNodeSelect={handleSelectPathNode}
                mascotSlot={mascotSlot}
              />
            </div>
          </section>
        ) : null}

        <InviteFriendCard shareable={shareableEnrollments} />

        <TodayHistory items={todayHistory} />
      </div>

      <LessonActionSheet
        open={sheetNode !== null}
        onOpenChange={(open) => {
          if (!open) setSheetNode(null);
        }}
        node={sheetNode}
        allNodes={data?.adventurePath.nodes ?? []}
        primaryClass={primary}
        cycleId={data?.adventurePath.cycleId ?? primary?.activeCycleId ?? null}
        voiceEligible={Boolean(data?.voice.enabled && data.voice.remainingSeconds > 0)}
        onJumpToCurrent={handleJumpToCurrent}
      />
    </Screen>
  );
}
