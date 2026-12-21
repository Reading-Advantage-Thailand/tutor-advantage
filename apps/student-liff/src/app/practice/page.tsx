"use client";

import { useMemo } from "react";
import { BarChart3, History } from "lucide-react";
import {
  ErrorState,
  IconTile,
  ListGroup,
  ListRow,
  PageHeader,
  Screen,
} from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { fetchWithAuth, studentApi } from "@/lib/api";
import { useCachedResource } from "@/lib/cachedResource";
import { fetchDashboardSummary } from "@/lib/resourceKeys";
import { LiffErrorState } from "../dashboard/_components/LiffErrorState";
import { ArcadeReviewSection } from "./_components/ArcadeReviewSection";
import { PracticeSkeleton } from "./_components/PracticeSkeleton";
import { StorytimePracticeCard } from "./_components/StorytimePracticeCard";
import { VoiceCoachCard } from "./_components/VoiceCoachCard";
import { WeeklyGoalCard } from "./_components/WeeklyGoalCard";
import {
  buildStorytimePracticeFromOutline,
  derivePracticeModelFromHome,
  derivePracticeModelFromLegacy,
  type LegacyDashboardInput,
  type LegacyProgressInput,
  type PracticeLearningHome,
  type StorytimeOutlineInput,
} from "./_lib/practiceModel";

type PracticePayload =
  | { source: "home"; home: PracticeLearningHome }
  | {
      source: "legacy";
      dashboard: LegacyDashboardInput | null;
      progress: LegacyProgressInput | null;
    };

async function fetchPracticeHome(): Promise<PracticePayload> {
  try {
    const home = (await fetchWithAuth("/student/learning-home")) as PracticeLearningHome;
    return { source: "home", home };
  } catch (primaryError) {
    // Graceful fallback for older backends or legacy mock suites.
    const [dashboardRes, progressRes] = await Promise.allSettled([
      fetchDashboardSummary(),
      studentApi.getStudentProgress(),
    ]);
    const dashboard =
      dashboardRes.status === "fulfilled"
        ? (dashboardRes.value as LegacyDashboardInput)
        : null;
    const progress =
      progressRes.status === "fulfilled"
        ? (progressRes.value as LegacyProgressInput)
        : null;

    if (!dashboard && !progress) {
      throw primaryError;
    }
    return { source: "legacy", dashboard, progress };
  }
}

export default function PracticePage() {
  const { isReady, profile, error: liffError } = useLiff();
  const resourceKey = profile ? `${profile.userId}:practice-home` : null;

  const { data, error, isLoading, isValidating, refetch } =
    useCachedResource<PracticePayload>(resourceKey, fetchPracticeHome, {
      enabled: isReady,
    });

  const model = useMemo(() => {
    if (!data) return null;
    return data.source === "home"
      ? derivePracticeModelFromHome(data.home)
      : derivePracticeModelFromLegacy(data.dashboard, data.progress);
  }, [data]);

  const storytimeClass = model?.storytimeClass ?? null;
  const needsStorytimeOutline = Boolean(storytimeClass && !model?.storytimeFromPath);
  const storytimeKey =
    profile && storytimeClass && needsStorytimeOutline
      ? `${profile.userId}:storytime:${storytimeClass.cycleId}`
      : null;

  const { data: storytimeOutline, refetch: refetchStorytime } =
    useCachedResource<StorytimeOutlineInput>(
      storytimeKey,
      () =>
        fetchWithAuth(
          `/book-cycles/${encodeURIComponent(storytimeClass!.cycleId)}/storytime`,
        ) as Promise<StorytimeOutlineInput>,
      { enabled: isReady && needsStorytimeOutline, staleTime: 0 },
    );

  const storytimePractice = useMemo(() => {
    if (model?.storytimeFromPath) return model.storytimeFromPath;
    if (storytimeOutline && storytimeClass) {
      return buildStorytimePracticeFromOutline(storytimeOutline, storytimeClass.className);
    }
    return null;
  }, [model?.storytimeFromPath, storytimeOutline, storytimeClass]);

  const header = (
    <PageHeader
      title="ฝึกฝน"
      subtitle="เลือกฝึกพูด ฟังนิทาน หรือทบทวนคำศัพท์ได้ทุกวัน"
    />
  );

  if (!isReady || isLoading) {
    return <PracticeSkeleton />;
  }

  if (!profile) {
    return (
      <Screen>
        {header}
        <div className="px-4 pb-8">
          <LiffErrorState card />
        </div>
      </Screen>
    );
  }

  if ((error && !data) || !model) {
    return (
      <Screen>
        {header}
        <div className="px-4 pb-8">
          {liffError ? (
            <LiffErrorState card />
          ) : (
            <ErrorState
              card
              onRetry={() => void refetch()}
              retrying={isValidating}
            />
          )}
        </div>
      </Screen>
    );
  }

  const refreshStorytime = async () => {
    await Promise.all([
      refetch(),
      needsStorytimeOutline ? refetchStorytime() : Promise.resolve(),
    ]);
  };

  return (
    <Screen>
      {header}
      <div className="flex flex-col gap-5 px-4 pb-8">
        <WeeklyGoalCard goal={model.weeklyGoal} />

        <VoiceCoachCard voice={model.voice} />

        {storytimePractice ? (
          <StorytimePracticeCard
            storytime={storytimePractice}
            userId={profile.userId}
            onRefresh={refreshStorytime}
          />
        ) : null}

        <ArcadeReviewSection arcade={model.arcade} />

        <ListGroup header="ประวัติและความก้าวหน้า">
          <ListRow
            href="/lesson/history"
            leading={<IconTile icon={History} tone="teal" size="sm" />}
            title="ดูประวัติการเรียนทั้งหมด"
            subtitle="ย้อนดูคะแนนและอันดับจากคาบที่ผ่านมา"
          />
          <ListRow
            href="/progress"
            leading={<IconTile icon={BarChart3} tone="orange" size="sm" />}
            title="ดูความก้าวหน้าและเวลาเรียน"
            subtitle="สรุปบทเรียนที่ผ่านแล้วและเวลาเรียนรายสัปดาห์"
          />
        </ListGroup>
      </div>
    </Screen>
  );
}
