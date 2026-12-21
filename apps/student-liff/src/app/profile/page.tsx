"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Bell,
  BookOpen,
  Calendar,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  IdCard,
  LifeBuoy,
  Lock,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Palette,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  Volume2,
} from "lucide-react";
import type { StudentLearningHome } from "@tutor-advantage/api-client";
import { useSoundEffects } from "@tutor-advantage/ui/hooks/useSoundEffects";
import { useHaptics } from "@tutor-advantage/ui/hooks/useHaptics";
import {
  Chip,
  ConfirmSheet,
  IconTile,
  LevelChip,
  ListGroup,
  ListRow,
  PageHeader,
  Screen,
  SegmentedControl,
  type SegmentedControlItem,
  Skeleton,
  SwitchRow,
} from "@/components/mobile";
import { useLiff, type LiffProfile } from "@/components/providers/LiffProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { Button } from "@/components/ui/button";
import { useCachedResource } from "@/lib/cachedResource";
import { formatLevelLabel } from "@/lib/enrollmentStatus";
import { t } from "@/lib/i18n";
import { fetchStudentLearningHome, learningHomeResourceKey } from "@/lib/learningHome";
import { keepThaiWords } from "@/lib/thaiText";
import { copyTextToClipboard } from "../dashboard/_components/clipboard";
import { businessContact } from "@/lib/businessContact";
import { LiffErrorState } from "../dashboard/_components/LiffErrorState";
import { ProfileHero } from "./_components/ProfileHero";
import { ProfileSkeleton } from "./_components/ProfileSkeleton";
import { TrophyShelf } from "./_components/TrophyShelf";
import { useNotificationSound } from "./_components/useNotificationSound";

type ThemeChoice = "light" | "dark" | "system";

function NoBreakTail({ text }: { text: string }) {
  const cut = text.lastIndexOf(" ");
  if (cut <= 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, cut)} <span className="whitespace-nowrap">{text.slice(cut + 1)}</span>
    </>
  );
}

export default function ProfilePage() {
  const { isReady, profile: liffProfile, logout } = useLiff();
  const { theme, setTheme } = useTheme();
  const [soundOn, setSoundOn] = useNotificationSound();
  const sfx = useSoundEffects();
  const haptics = useHaptics();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOutAs, setLoggingOutAs] = useState<LiffProfile | null>(null);
  const loggingOut = loggingOutAs !== null;
  const profile = liffProfile ?? loggingOutAs;

  const { data: home, isLoading: homeLoading } = useCachedResource<StudentLearningHome>(
    liffProfile ? learningHomeResourceKey(liffProfile.userId) : null,
    () => fetchStudentLearningHome(),
    { enabled: isReady, staleTime: 60_000, revalidateOnFocus: false },
  );

  if (!isReady) return <ProfileSkeleton />;

  if (!profile) {
    return (
      <Screen>
        <PageHeader title={t("profile.title")} />
        <div className="px-4 pt-2 pb-6">
          <LiffErrorState card />
        </div>
      </Screen>
    );
  }

  const name = profile.displayName || t("dashboard.defaultName");
  const primaryClass = home?.primaryClass ?? null;
  const levelLabel = formatLevelLabel(
    primaryClass ? { bookName: primaryClass.bookName, seriesCefr: primaryClass.seriesCefr } : null,
  );
  const shortUserId = profile.userId.length > 10 ? `${profile.userId.slice(0, 8)}…` : profile.userId;

  const stars = home?.rewards.stars ?? 0;
  const weekStreak = home?.rewards.weekStreak ?? 0;
  const completedCount = home?.adventurePath.completedCount ?? 0;
  const totalCount = home?.adventurePath.totalCount ?? 0;
  const percent = home?.adventurePath.percent ?? 0;
  const badges = home?.rewards.badges ?? [];

  const progressSummaryLine =
    totalCount > 0
      ? `เรียนแล้ว ${completedCount} จาก ${totalCount} ${home?.adventurePath.isStorytime ? "กิจกรรม" : "บท"} (${percent}%)`
      : t("profile.parentProgressSub");

  const copyUserId = async () => {
    try {
      await copyTextToClipboard(profile.userId);
      toast.success(t("profile.userIdCopied"));
    } catch {
      toast.error(t("dashboard.copyFailed"));
    }
  };

  const confirmAndLogout = () => {
    if (loggingOut) return;
    setLoggingOutAs(profile);
    logout();
  };

  const themeItems: SegmentedControlItem<ThemeChoice>[] = [
    { value: "light", label: t("profile.themeLight"), icon: Sun },
    { value: "dark", label: t("profile.themeDark"), icon: Moon },
    { value: "system", label: t("profile.themeSystem"), icon: Monitor },
  ];

  const level = homeLoading ? (
    <Skeleton className="h-8 w-40 rounded-full" />
  ) : levelLabel ? (
    primaryClass?.seriesCefr ? (
      <LevelChip cefr={primaryClass.seriesCefr} size="md" className="ring-[1.5px] ring-hero-ring">
        {levelLabel}
      </LevelChip>
    ) : (
      <Chip tone="paper" size="md" icon={BookOpen}>
        {levelLabel}
      </Chip>
    )
  ) : null;

  const statItems = [
    { label: t("profile.starsLabel"), value: stars, tone: "brand" as const },
    ...(weekStreak > 0
      ? [{ label: t("profile.streakLabel"), value: weekStreak, tone: "brand" as const }]
      : []),
    {
      label: t("profile.completedLabel"),
      value: totalCount > 0 ? `${completedCount}/${totalCount}` : completedCount,
      tone: "brand" as const,
    },
  ];

  return (
    <Screen>
      <ProfileHero name={name} pictureUrl={profile.pictureUrl} level={level} />

      <div className="flex flex-col gap-6 px-4 pt-5 pb-6">
        {/* ═══ TOP HALF: Kid Trophy Shelf & Personal Settings ═══ */}
        <section
          aria-label="สรุปดาวและบทเรียน"
          className={
            statItems.length === 3
              ? "grid grid-cols-3 divide-x divide-hairline overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface shadow-[var(--shadow-card)]"
              : "grid grid-cols-2 divide-x divide-hairline overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface shadow-[var(--shadow-card)]"
          }
        >
          {statItems.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col items-center justify-center px-2 py-3.5 text-center">
              <span className="font-sans text-[22px] leading-[1.2] font-bold text-fg tabular-nums">
                {item.value}
              </span>
              <span className="mt-1 text-[12px] leading-[1.35] font-medium text-fg-muted [text-wrap:balance]">
                {item.label}
              </span>
            </div>
          ))}
        </section>

        <TrophyShelf badges={badges} />

        <ListGroup header={t("profile.appSettings")}>
          <SwitchRow
            leading={<IconTile icon={Sparkles} tone="brand" size="sm" />}
            title={t("profile.sfxLabel")}
            subtitle={<span className="block text-balance">{t("profile.sfxSub")}</span>}
            checked={!sfx.muted}
            onCheckedChange={(checked) => {
              sfx.setMuted(!checked);
              if (checked) sfx.play("tap");
            }}
          />
          {haptics.supported ? (
            <SwitchRow
              leading={<IconTile icon={Smartphone} tone="teal" size="sm" />}
              title={t("profile.hapticsLabel")}
              subtitle={<span className="block text-balance">{t("profile.hapticsSub")}</span>}
              checked={haptics.enabled}
              onCheckedChange={(checked) => {
                haptics.setEnabled(checked);
                if (checked) haptics.impact("light");
              }}
            />
          ) : null}
          <SwitchRow
            leading={<IconTile icon={Volume2} tone="pink" size="sm" />}
            title={t("profile.notificationSound")}
            subtitle={<span className="block text-balance">{keepThaiWords(t("profile.notificationSoundSub"))}</span>}
            checked={soundOn}
            onCheckedChange={(checked) => setSoundOn(checked)}
          />
          <ListRow
            href="/notifications"
            leading={<IconTile icon={Bell} tone="pink" size="sm" />}
            title={t("profile.notifications")}
          />
          <div className="list-row px-4 pt-3 pb-4" data-leading="">
            <div className="flex min-h-10 items-center gap-3.5">
              <IconTile icon={Palette} tone="orange" size="sm" />
              <span className="text-base leading-[1.5] font-semibold text-fg">{t("profile.theme")}</span>
            </div>
            <SegmentedControl<ThemeChoice>
              items={themeItems}
              value={theme}
              onChange={setTheme}
              aria-label={t("profile.themeAria")}
              size="compact"
              className="-mx-2 mt-3 w-[calc(100%+16px)]"
            />
          </div>
        </ListGroup>

        {/* ═══ BOTTOM HALF: Calm Parent Corner (มุมผู้ปกครอง) ═══ */}
        <section aria-labelledby="parent-corner-title" className="border-t-[1.5px] border-hairline pt-6">
          <div className="mb-3 px-0.5">
            <h2 id="parent-corner-title" className="t-section text-fg">
              {t("profile.parentCorner")}
            </h2>
            <p className="mt-0.5 text-[14px] leading-[1.6] text-fg-muted">
              {t("profile.parentCornerSub")}
            </p>
          </div>

          <div className="flex flex-col gap-5">
            <ListGroup header="สรุปและเอกสารสำคัญ">
              <ListRow
                href="/progress"
                leading={<IconTile icon={TrendingUp} tone="brand" size="sm" />}
                title={t("profile.parentProgress")}
                subtitle={progressSummaryLine}
              />
              <ListRow
                href="/schedule"
                leading={<IconTile icon={Calendar} tone="purple" size="sm" />}
                title={t("profile.parentSchedule")}
              />
              <ListRow
                href="/payment/history"
                leading={<IconTile icon={CreditCard} tone="amber" size="sm" />}
                title={t("profile.parentReceipts")}
              />
              <ListRow
                href="/guardian"
                leading={<IconTile icon={Users} tone="teal" size="sm" />}
                title={t("profile.parentGuardian")}
              />
              <ListRow
                href="/consent"
                leading={<IconTile icon={ShieldCheck} tone="teal" size="sm" />}
                title={t("profile.parentPdpa")}
              />
            </ListGroup>

            <ListGroup header={t("profile.help")}>
              <ListRow
                href="/support"
                leading={<IconTile icon={LifeBuoy} tone="blue" size="sm" />}
                title={t("profile.parentSupport")}
                subtitle={<span className="block text-balance">{t("profile.myRequestsSub")}</span>}
              />
              <ListRow
                href={businessContact.lineUrl}
                chevron={false}
                leading={<IconTile icon={MessageCircle} tone="blue" size="sm" />}
                title={t("profile.contactTeam")}
                subtitle={<span className="block text-balance">{t("profile.contactTeamSub")}</span>}
                trailing={<ExternalLink aria-hidden="true" className="size-5 text-fg-subtle" />}
              />
              <ListRow
                onClick={() => void copyUserId()}
                leading={<IconTile icon={IdCard} tone="neutral" size="sm" />}
                title={
                  <span className="flex flex-wrap items-center gap-x-2">
                    {t("profile.userId")}
                    <span className="rounded-full bg-surface-muted px-2 font-mono text-xs leading-[1.6] font-normal text-fg-muted">
                      {shortUserId}
                    </span>
                  </span>
                }
                subtitle={<NoBreakTail text={t("profile.userIdSub")} />}
                trailing={<Copy aria-hidden="true" className="size-5 text-fg-subtle" />}
              />
              <ListRow href="/terms" leading={<IconTile icon={FileText} tone="neutral" size="sm" />} title={t("profile.terms")} />
              <ListRow href="/privacy" leading={<IconTile icon={Lock} tone="neutral" size="sm" />} title={t("profile.privacy")} />
            </ListGroup>
          </div>
        </section>

        {/* Separated destructive sign-out */}
        <div className="flex flex-col items-center gap-3 pt-2">
          <Button
            variant="ghost"
            size="touch"
            className="w-full max-w-[360px] text-danger-fg hover:text-danger-fg"
            onClick={() => setConfirmLogout(true)}
          >
            <LogOut aria-hidden="true" />
            {t("profile.logout")}
          </Button>
          <p className="text-center text-xs leading-[1.6] text-fg-muted">
            {t("profile.footer")}
            <br />
            {t("profile.compliance")}
          </p>
        </div>
      </div>

      <ConfirmSheet
        open={confirmLogout}
        onOpenChange={setConfirmLogout}
        title={t("profile.logoutConfirmTitle")}
        description={t("profile.logoutConfirmDescription")}
        confirmLabel={t("profile.logout")}
        tone="danger"
        loading={loggingOut}
        onConfirm={confirmAndLogout}
      />
    </Screen>
  );
}
