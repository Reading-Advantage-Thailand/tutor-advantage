"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Calendar,
  Compass,
  MessageCircle,
  QrCode,
  Radio,
  ScanLine,
  School,
  SearchX,
} from "lucide-react";
import { toast } from "sonner";
import type { StudentLearningHome } from "@tutor-advantage/api-client";
import { StatusBadge } from "@tutor-advantage/ui/primitives/StatusBadge";
import { StarProgressBar } from "@tutor-advantage/ui/edtech/StarProgressBar";
import {
  EmptyState,
  ErrorState,
  FilterChip,
  HScroll,
  IconButton,
  IconTile,
  ListGroup,
  ListRow,
  ListRowSkeleton,
  LoadingAnnouncement,
  PageHeader,
  Screen,
  SearchField,
  SectionHeader,
  SegmentedControl,
  type SegmentedControlItem,
} from "@/components/mobile";
import { useLiff } from "@/components/providers/LiffProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { studentApi } from "@/lib/api";
import { prefetchResource, useCachedResource } from "@/lib/cachedResource";
import { CEFR_FILTER_LEVELS, cefrFilterChipId, getLevelTone, levelToneClass } from "@/lib/cefr";
import { classDetailResourceKey, classifyClassLoadError } from "@/lib/classAccess";
import { buildEnrollmentHref } from "@/lib/enrollmentStatus";
import { t } from "@/lib/i18n";
import { fetchStudentLearningHome, learningHomeResourceKey } from "@/lib/learningHome";
import { buildEnrollPathFromInviteText } from "@/lib/paymentFlow";
import { cn } from "@/lib/utils";
import { ConversationRow } from "@/app/chat/_components/ConversationRow";
import {
  conversationsResourceKey,
  filterConversations,
  type Conversation,
  type ConversationsResponse,
} from "@/app/chat/_lib/conversations";
import { useConversationListPolling } from "@/app/chat/_lib/useConversationListPolling";
import { ClassListSkeleton } from "./_components/ClassesSkeletons";
import { ClassRow } from "./_components/ClassRow";
import { InviteSheet } from "./_components/InviteSheet";
import { LiffStartupError } from "./_components/LiffStartupError";
import {
  classesResourceKey,
  isClassFilterActive,
  resolveSearchQuery,
  searchDebounceDelay,
  type ClassListResponse,
} from "./_components/classesList";
import { useDebouncedValue } from "./_components/useDebouncedValue";

type HubTab = "classes" | "chat";
const EMPTY_CONVERSATIONS: Conversation[] = [];

export default function ClassesPage() {
  const router = useRouter();
  const { liff, isReady, error: liffError, profile } = useLiff();
  const [hubTab, setHubTab] = useState<HubTab>("classes");
  const [searchQuery, setSearchQuery] = useState("");
  const [chatSearch, setChatSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const userId = profile?.userId;
  const debouncedQuery = useDebouncedValue(searchQuery, searchDebounceDelay(searchQuery));
  const query = resolveSearchQuery(searchQuery, debouncedQuery);

  const { data: homeData } = useCachedResource<StudentLearningHome>(
    userId ? learningHomeResourceKey(userId) : null,
    () => fetchStudentLearningHome(),
    { enabled: isReady, staleTime: 60_000, revalidateOnFocus: false },
  );

  const { data, error, isLoading, isValidating, isPreviousData, refetch } =
    useCachedResource<ClassListResponse>(
      userId ? classesResourceKey(userId, query, activeFilter) : null,
      () =>
        studentApi.getAvailableClasses({
          q: query || undefined,
          cefr: activeFilter ?? undefined,
        }),
      { enabled: isReady && hubTab === "classes", keepPreviousData: true },
    );

  const conversationsRes = useCachedResource<ConversationsResponse>(
    userId ? conversationsResourceKey(userId) : null,
    () => studentApi.getConversations(),
    { enabled: isReady && Boolean(userId) },
  );

  useConversationListPolling(conversationsRes.refetch, {
    enabled: isReady && Boolean(userId) && hubTab === "chat",
  });

  const conversations = conversationsRes.data?.conversations ?? EMPTY_CONVERSATIONS;
  const unreadMessages =
    homeData?.unreadMessages ??
    conversations.reduce((sum, c) => sum + (c.unreadCount > 0 ? c.unreadCount : 0), 0);

  const filteredConversations = useMemo(
    () => filterConversations(conversations, chatSearch),
    [conversations, chatSearch],
  );

  const myClasses = homeData?.classes ?? [];
  const classes = data?.classes ?? [];
  const filtered = isClassFilterActive(searchQuery, activeFilter);

  const goToEnroll = (enrollPath: string) => {
    setInviteOpen(false);
    router.push(enrollPath);
  };

  const handleScanQr = async () => {
    if (!isReady || !liff) return;
    try {
      if (liffError) {
        toast.error(t("classes.liffNotReady"));
        return;
      }
      if (!liff.isInClient()) {
        toast.info(t("classes.qrLineOnly"));
        return;
      }
      let scannedText = "";
      if (liff.scanCodeV2) {
        const result = await liff.scanCodeV2();
        scannedText = result.value || "";
      } else if ("scanCode" in liff) {
        const result = await (liff as { scanCode: () => Promise<{ value: string }> }).scanCode();
        scannedText = result.value || "";
      } else {
        toast.warning(t("classes.qrUnsupported"));
        return;
      }
      if (scannedText) {
        const enrollPath = buildEnrollPathFromInviteText(scannedText);
        if (enrollPath) {
          goToEnroll(enrollPath);
        } else {
          toast.error(t("classes.qrInvalid"));
        }
      }
    } catch {
      toast.error(t("classes.qrScanError"));
    }
  };

  const prefetchClass = (classId: string) => {
    if (!profile) return;
    void prefetchResource(classDetailResourceKey(profile.userId, classId), () =>
      studentApi.getClassDetails(classId),
    );
  };

  const clearFilters = () => {
    setSearchQuery("");
    setActiveFilter(null);
  };

  const tabItems: SegmentedControlItem<HubTab>[] = [
    { value: "classes", label: "คลาสเรียน", icon: BookOpen },
    {
      value: "chat",
      label: unreadMessages > 0 ? `แชท (${unreadMessages > 99 ? "99+" : unreadMessages})` : "แชท",
      icon: MessageCircle,
    },
  ];

  let catalogContent: ReactNode;
  if (!isReady || isLoading || (isPreviousData && classes.length === 0)) {
    catalogContent = <ClassListSkeleton />;
  } else if (liffError || !profile) {
    catalogContent = <LiffStartupError card />;
  } else if (error && (!data || isPreviousData)) {
    catalogContent = (
      <ErrorState
        card
        title={t("classes.loadErrorTitle")}
        kind={classifyClassLoadError(error) === "offline" ? "offline" : "error"}
        onRetry={() => void refetch()}
        retrying={isValidating}
      />
    );
  } else if (classes.length === 0) {
    catalogContent = filtered ? (
      <EmptyState
        card
        icon={SearchX}
        tone="neutral"
        title={t("classes.emptySearchTitle")}
        description={t("classes.emptySearchDescription")}
        action={
          <Button variant="brandSoft" size="touch" onClick={clearFilters}>
            {t("classes.clearFilters")}
          </Button>
        }
      />
    ) : (
      <EmptyState
        card
        icon={School}
        title={t("classes.emptyOpenTitle")}
        description={t("classes.emptyOpenDescription")}
        action={
          <Button variant="brand" size="touch" onClick={() => setInviteOpen(true)}>
            <QrCode aria-hidden="true" />
            {t("classes.invite.openAction")}
          </Button>
        }
      />
    );
  } else {
    catalogContent = (
      <div
        aria-busy={isPreviousData || undefined}
        className={cn("transition-opacity duration-200", isPreviousData && "opacity-50")}
      >
        {isPreviousData ? <LoadingAnnouncement label={t("classes.updating")} /> : null}
        <ListGroup aria-label={t("classes.title")}>
          {classes.map((cls) => (
            <ClassRow key={cls.id} cls={cls} onPressStart={prefetchClass} />
          ))}
        </ListGroup>
      </div>
    );
  }

  return (
    <Screen>
      <PageHeader
        title="คลาส & แชท"
        subtitle="จัดการคลาสเรียน ตารางเรียน และข้อความจากครู"
        actions={
          <IconButton
            icon={ScanLine}
            label={t("classes.scanQrTitle")}
            variant="tonal"
            onClick={handleScanQr}
          />
        }
      >
        <SegmentedControl<HubTab>
          items={tabItems}
          value={hubTab}
          onChange={setHubTab}
          aria-label="สลับระหว่างคลาสเรียนและแชท"
          className="mb-3"
        />

        {hubTab === "classes" ? (
          <>
            <SearchField
              id="input-search-classes"
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t("classes.searchPlaceholder")}
            />
            <HScroll aria-label={t("classes.filterAria")} className="mt-3">
              {[null, ...CEFR_FILTER_LEVELS].map((level) => (
                <span
                  key={level ?? "all"}
                  id={cefrFilterChipId(level, t("classes.allFilter"))}
                  className="inline-flex shrink-0"
                >
                  <FilterChip
                    selected={activeFilter === level}
                    onClick={() => setActiveFilter(level)}
                  >
                    {level ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 shrink-0 rounded-full",
                          levelToneClass[getLevelTone(level)].solid,
                          activeFilter === level && "ring-2 ring-surface",
                        )}
                      />
                    ) : null}
                    {level ?? t("classes.allFilter")}
                  </FilterChip>
                </span>
              ))}
            </HScroll>
          </>
        ) : (
          <SearchField
            value={chatSearch}
            onChange={setChatSearch}
            placeholder={t("chat.searchPlaceholder")}
          />
        )}
      </PageHeader>

      {hubTab === "classes" ? (
        <div className="flex flex-col gap-5 px-4 pb-6">
          {/* Quick hub rows: Tutor Chat (with unread badge), Schedule preview, QR Invite */}
          <ListGroup>
            <ListRow
              href="/chat"
              leading={<IconTile icon={MessageCircle} tone="blue" />}
              title="แชทกับติวเตอร์"
              subtitle={
                unreadMessages > 0
                  ? `มีข้อความใหม่ ${unreadMessages > 99 ? "99+" : unreadMessages} ข้อความ`
                  : "เปิดห้องแชทส่วนตัวและแชทกลุ่มห้องเรียน"
              }
              trailing={
                unreadMessages > 0 ? (
                  <span className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded-full bg-danger-solid px-2 text-[12px] font-semibold text-on-danger tabular-nums">
                    {unreadMessages > 99 ? "99+" : unreadMessages}
                  </span>
                ) : undefined
              }
              chevron
            />
            <ListRow
              href="/schedule"
              leading={<IconTile icon={Calendar} tone="purple" />}
              title="ตารางเรียน"
              subtitle={
                homeData?.primaryClass?.nextSession && homeData.primaryClass.nextSession !== "-"
                  ? `คาบถัดไป: ${homeData.primaryClass.nextSession}`
                  : "ดูตารางเรียนทั้งหมดของคุณ"
              }
              chevron
            />
            <ListRow
              onClick={() => setInviteOpen(true)}
              leading={<IconTile icon={QrCode} tone="teal" />}
              title={t("classes.invite.rowTitle")}
              subtitle={t("classes.invite.rowSubtitle")}
              chevron
            />
          </ListGroup>

          {/* My Enrolled Classes */}
          {myClasses.length > 0 ? (
            <section className="flex flex-col gap-2">
              <SectionHeader title="คลาสของฉัน" count={myClasses.length} />
              <div className="flex flex-col gap-3">
                {myClasses.map((cls) => {
                  const href = buildEnrollmentHref({
                    id: cls.classId,
                    cycleId: cls.activeCycleId ?? undefined,
                    status: cls.status,
                    bookCode: cls.bookCode,
                  });
                  return (
                    <Link
                      key={cls.classId}
                      href={href}
                      className="tap flex flex-col gap-3 rounded-[var(--radius-card)] border-[1.5px] border-clay-rim bg-surface p-4 focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="t-row truncate text-fg">{cls.name}</p>
                          <p className="mt-0.5 text-[14px] leading-[1.55] text-fg-muted">
                            {cls.tutorName ? `ครู${cls.tutorName}` : cls.bookName ?? "คลาสเรียน"}
                            {cls.nextSession && cls.nextSession !== "-" ? ` · ${cls.nextSession}` : ""}
                          </p>
                        </div>
                        {cls.isLive ? (
                          <StatusBadge tone="danger" icon={Radio} label="สดตอนนี้" size="sm" />
                        ) : (
                          <StatusBadge tone="success" label="ใช้งานอยู่" size="sm" />
                        )}
                      </div>
                      <StarProgressBar
                        value={cls.progressPercent}
                        max={100}
                        label={`ความก้าวหน้า ${cls.name}`}
                        size="sm"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Browse Catalog */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="t-section">ค้นหาคลาสเรียนเพิ่ม</h2>
              <Link href="/courses" className="link inline-flex items-center gap-1 text-[14px]">
                <Compass aria-hidden="true" className="size-4" />
                ดูทั้งหมด
              </Link>
            </div>
            {catalogContent}
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-5 px-4 pb-6">
          {!isReady || conversationsRes.isLoading ? (
            <ListGroup>
              <ListRowSkeleton count={3} />
            </ListGroup>
          ) : liffError || !profile ? (
            <LiffStartupError card />
          ) : conversationsRes.error && !conversationsRes.data ? (
            <ErrorState
              card
              description={t("chat.loadConversationsFailed")}
              onRetry={() => void conversationsRes.refetch()}
              retrying={conversationsRes.isValidating}
            />
          ) : filteredConversations.length === 0 ? (
            <EmptyState
              card
              icon={MessageCircle}
              tone="blue"
              title={chatSearch.trim() ? t("common.noResultsTitle") : t("chat.emptyTitle")}
              description={
                chatSearch.trim() ? t("common.noResultsDescription") : t("chat.emptyDescription")
              }
              action={
                <Link
                  href="/chat"
                  className={buttonVariants({ variant: "brandSoft", size: "touch" })}
                >
                  เปิดหน้าแชทเต็ม
                </Link>
              }
            />
          ) : (
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <SectionHeader title={t("chat.recentSection")} count={filteredConversations.length} />
                <Link href="/chat" className="link text-[14px]">
                  เริ่มแชทใหม่ →
                </Link>
              </div>
              <ListGroup>
                {filteredConversations.map((conversation) => (
                  <ConversationRow key={conversation.id} conversation={conversation} now={new Date()} />
                ))}
              </ListGroup>
            </section>
          )}
        </div>
      )}

      <InviteSheet
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        onScan={handleScanQr}
        onNavigate={goToEnroll}
      />
    </Screen>
  );
}
