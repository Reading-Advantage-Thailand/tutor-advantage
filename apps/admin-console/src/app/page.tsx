"use client";

import Link from "next/link";
import { StatStrip, type StatStripItem } from "@tutor-advantage/ui";
import {
  AlertTriangle,
  AudioLines,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  FilePenLine,
  History,
  Info,
  LifeBuoy,
  ReceiptText,
  RefreshCw,
  School,
  SearchCheck,
  ShieldAlert,
  UserCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import {
  Chip,
  EmptyState,
  ErrorState,
  IconTile,
  ListRow,
  ListSkeleton,
  LoadingAnnouncement,
  nowrapPhrases,
  Page,
  PageHeader,
  SectionHeader,
  Skeleton,
  StatGridSkeleton,
  useAdminSession,
  type AdminOverview,
  type DailyPaymentPoint,
  type TileTone,
  type Tone,
} from "@/components/app";
import { useAdminOverview } from "@/components/app/AdminSummary";
import { useRefreshAdminSummary } from "@/components/app/adminSummaryContext";
import { DailyPaymentsChart } from "@/components/app/DailyPaymentsChart";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/lib/api";
import {
  formatListTimestamp,
  formatNumber,
  formatPeriodMonth,
  formatRelativeDay,
  formatSatang,
  formatThaiTime,
} from "@/lib/format";
import { t } from "@/lib/i18n";
import type { NavBadgeKey } from "@/lib/routes";
import { keepThaiWords, thaiCopy } from "@/lib/thaiText";
import { cn } from "@/lib/utils";
import {
  AUDIT_CATEGORIES,
  AUDIT_CATEGORY_DOT,
  auditActionLabel,
  auditCategory,
  auditCategoryLabel,
  auditEntityLabel,
} from "./audit/auditLabels";
import "@/locales/th/audit";
import "@/locales/th/dashboard";

/** Fields added to /v1/admin/overview by G1 (older responses simply lack them). */
interface OverviewExtras {
  queueOldest?: Partial<Record<NavBadgeKey, string | null>>;
  kpis?: {
    paymentsLast30Days: { count: number; amountSatang: number };
    awaitingApproval: { runs: number; oldestPeriodMonth: string | null; payoutLines: number; netPayoutSatang: number };
    settlementsLast30Days: number;
    highSeverityFraudFlags: number;
  };
  generatedAt?: string;
  dailyPayments?: DailyPaymentPoint[];
  recentActivity: (AdminOverview["recentActivity"][number] & { actorName?: string | null })[];
}

interface QueueDef {
  key: NavBadgeKey;
  title: string;
  hint: string;
  /** Pre-filtered list (the owning page reads these URL params). */
  href: string;
  icon: LucideIcon;
  tone: TileTone;
  /** Count chip tone while items wait (risk reads as danger, the rest as warning). */
  chipTone?: Tone;
  adminOnly?: boolean;
}

/**
 * Priority Triage Queue ordered strictly by operational urgency:
 * Fraud/Risk -> Settlement Approvals -> Adjustments -> Exceptions -> KYC -> Support Tickets.
 */
const QUEUES: QueueDef[] = [
  {
    key: "fraudFlags",
    title: t("shell.navFraud"),
    hint: t("dashboard.queueFraudHint"),
    href: "/fraud?status=ACTIVE",
    icon: ShieldAlert,
    tone: "red",
    chipTone: "danger",
  },
  {
    key: "settlements",
    title: t("dashboard.queueApprovalsTitle"),
    hint: t("dashboard.queueApprovalsHint"),
    href: "/settlements?status=SUBMITTED",
    icon: ReceiptText,
    tone: "brand",
  },
  {
    key: "adjustments",
    title: t("dashboard.queueAdjustmentsTitle"),
    hint: t("dashboard.queueAdjustmentsHint"),
    href: "/adjustments?status=PENDING",
    icon: FilePenLine,
    tone: "blue",
  },
  {
    key: "exceptions",
    title: t("shell.navExceptions"),
    hint: t("dashboard.queueExceptionsHint"),
    href: "/operations/exceptions?status=UNRESOLVED",
    icon: AlertTriangle,
    tone: "amber",
  },
  {
    key: "tutorApprovals",
    title: t("dashboard.queueTutorApprovalsTitle"),
    hint: t("dashboard.queueTutorApprovalsHint"),
    href: "/users?role=TUTOR&tutorApproval=PENDING",
    icon: UserCheck,
    tone: "brand",
    adminOnly: true,
  },
  {
    key: "verifications",
    title: t("dashboard.queueVerificationsTitle"),
    hint: t("dashboard.queueVerificationsHint"),
    href: "/users?role=TUTOR&verification=REVIEW",
    icon: UserCheck,
    tone: "teal",
    adminOnly: true,
  },
  {
    key: "tickets",
    title: t("dashboard.queueTicketsTitle"),
    hint: t("dashboard.queueTicketsHint"),
    href: "/support/tickets",
    icon: LifeBuoy,
    tone: "purple",
    adminOnly: true,
  },
];

function waitingSince(iso: string | null | undefined) {
  if (!iso) return null;
  return t("dashboard.waitingSince", { when: formatRelativeDay(iso) });
}

/** Two columns from 1280px (queue 1.25fr : activity 1fr), stacked below. */
const COLUMNS = "grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]";

function OverviewSkeleton() {
  return (
    <>
      <LoadingAnnouncement />
      <StatGridSkeleton count={4} />
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-5 w-48" />
        <div className="card p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-7 w-36" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
            <Skeleton className="h-14 w-full rounded-(--radius-ctl) lg:w-64" />
          </div>
          <Skeleton className="mt-4 h-[156px] w-full rounded-(--radius-ctl-sm) sm:h-[180px]" />
        </div>
      </div>
      <div aria-hidden="true" className={COLUMNS}>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-40" />
          <ListSkeleton rows={6} leading />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-32" />
          <ListSkeleton rows={6} leading={false} />
        </div>
      </div>
    </>
  );
}

export default function OverviewPage() {
  const me = useAdminSession();
  const isAdmin = me?.role === "ADMIN";
  const overview = useAdminOverview();
  const refreshSummary = useRefreshAdminSummary();
  const [refreshing, setRefreshing] = useState(false);
  const data = overview.data as (Pick<AdminOverview, "stats" | "workQueues"> & OverviewExtras) | undefined;

  const queues = QUEUES.filter((q) => isAdmin || !q.adminOnly).map((q) => ({
    ...q,
    count: data?.workQueues?.[q.key] ?? 0,
    oldest: data?.queueOldest?.[q.key] ?? null,
  }));
  const openQueues = queues.filter((q) => q.count > 0);
  const openItems = openQueues.reduce((sum, q) => sum + q.count, 0);
  const kpis = data?.kpis;
  const awaiting = kpis?.awaitingApproval;
  const highRisk = kpis?.highSeverityFraudFlags ?? 0;
  const openRisk = data?.workQueues?.fraudFlags ?? 0;

  const kpiItems: StatStripItem[] = [
    {
      label: t("dashboard.kpiAwaiting"),
      value: awaiting ? formatSatang(awaiting.netPayoutSatang, { fractionDigits: 2 }) : "–",
      icon: Wallet,
      href: "/settlements?status=SUBMITTED",
      hint:
        awaiting && awaiting.runs > 0
          ? t("dashboard.kpiAwaitingHint", { runs: formatNumber(awaiting.runs), lines: formatNumber(awaiting.payoutLines) })
          : t("dashboard.kpiAwaitingNone"),
    },
    {
      label: t("dashboard.kpiPayments"),
      value: kpis ? formatSatang(kpis.paymentsLast30Days.amountSatang, { fractionDigits: 2 }) : "–",
      icon: CheckCircle2,
      href: "/reconciliation",
      hint: kpis ? t("dashboard.kpiPaymentsHint", { count: formatNumber(kpis.paymentsLast30Days.count) }) : undefined,
    },
    {
      label: t("dashboard.kpiFraudHigh"),
      value: formatNumber(highRisk),
      icon: ShieldAlert,
      href: "/fraud?status=ACTIVE",
      risk: highRisk > 0,
      hint: t("dashboard.kpiFraudHint", { count: formatNumber(openRisk) }),
      microBar:
        openRisk > 0
          ? {
              segments: [{ pct: (Math.min(highRisk, openRisk) / openRisk) * 100, colorVar: "var(--danger-solid)" }],
              ariaLabel: t("dashboard.kpiFraudBar", { high: formatNumber(highRisk), total: formatNumber(openRisk) }),
            }
          : undefined,
    },
    {
      label: t("dashboard.kpiRuns"),
      value: formatNumber(kpis?.settlementsLast30Days ?? data?.stats.totalSettlementsLast30Days ?? 0),
      icon: ReceiptText,
      href: "/settlements",
      hint: t("dashboard.kpiRunsHint"),
    },
  ];

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshSummary();
    } finally {
      setRefreshing(false);
    }
  };

  const activity = data?.recentActivity ?? [];
  const legend = AUDIT_CATEGORIES.map((c) => c.id).filter((id) => activity.some((event) => auditCategory(event.actionType) === id));

  return (
    <Page>
      <PageHeader
        title={t("dashboard.pageTitle")}
        description={isAdmin ? t("dashboard.pageDescriptionAdmin") : t("dashboard.pageDescriptionChecker")}
        actions={
          <div className="flex items-center gap-2">
            {data?.generatedAt ? (
              <span className="text-[0.8125rem] whitespace-nowrap text-fg-muted tabular">
                {t("dashboard.updatedAt", { time: formatThaiTime(data.generatedAt, { suffix: true }) })}
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("dashboard.refreshAria")}
              title={t("dashboard.refreshAria")}
              aria-busy={refreshing || undefined}
              aria-disabled={refreshing || undefined}
              onClick={() => void refresh()}
            >
              <RefreshCw aria-hidden="true" className={cn(refreshing && "motion-safe:animate-spin")} />
            </Button>
          </div>
        }
      />

      {overview.error && !data ? (
        <ErrorState
          title={t("dashboard.loadError")}
          description={errorMessage(overview.error)}
          onRetry={overview.refetch}
          digest={overview.error instanceof ApiError ? (overview.error.requestId ?? undefined) : undefined}
        />
      ) : !data ? (
        <OverviewSkeleton />
      ) : (
        <>
          <section aria-label={t("dashboard.kpiTitle")}>
            <StatStrip items={kpiItems} columns={4} className="border border-solid" />
          </section>

          {Array.isArray(data.dailyPayments) && data.dailyPayments.length > 0 ? (
            <DailyPaymentsChart points={data.dailyPayments} />
          ) : null}

          <div className={COLUMNS}>
            <div className="flex min-w-0 flex-col gap-5">
              <section aria-labelledby="overview-queues" className="flex min-w-0 flex-col gap-2">
                <SectionHeader
                  id="overview-queues"
                  title={t("dashboard.queuesTitle")}
                  className="min-h-9 items-center"
                  action={
                    <span className="text-[0.8125rem] text-fg-muted tabular">
                      {openQueues.length > 0
                        ? t("dashboard.queuesSummary", { count: formatNumber(openItems), queues: formatNumber(openQueues.length) })
                        : t("dashboard.queuesClear")}
                    </span>
                  }
                />
                <div className="card overflow-hidden">
                  {queues.map((q) => (
                    <ListRow
                      key={q.key}
                      href={q.href}
                      leading={<IconTile icon={q.icon} tone={q.count > 0 ? q.tone : "neutral"} size="sm" />}
                      title={keepThaiWords(q.title)}
                      subtitle={q.count > 0 ? (waitingSince(q.oldest) ?? q.hint) : q.hint}
                      subtitleClassName="text-balance"
                      trailing={
                        q.count > 0 ? (
                          <Chip tone={q.chipTone ?? "warning"} className="tabular">
                            {t("dashboard.countUnit", { count: formatNumber(q.count) })}
                          </Chip>
                        ) : (
                          <Chip tone="success" icon={CheckCircle2}>
                            {t("dashboard.queuesClear")}
                          </Chip>
                        )
                      }
                    />
                  ))}
                </div>
                {openQueues.length > 0 ? <p className="px-0.5 text-xs text-fg-muted">{t("dashboard.queuesDescription")}</p> : null}
              </section>

              <OpsHealthShortcuts id="overview-ops" isAdmin={isAdmin} className="hidden xl:flex" />
            </div>

            <section aria-labelledby="overview-activity" className="flex min-w-0 flex-col gap-2">
              <SectionHeader
                id="overview-activity"
                title={t("dashboard.activityTitleShort")}
                className="min-h-9 items-center"
                action={
                  <Link href="/audit" className={buttonVariants({ variant: "ghost", size: "sm", className: "-mr-2" })}>
                    {t("dashboard.viewAll")}
                    <ChevronRight aria-hidden="true" />
                  </Link>
                }
              />
              <div className="card overflow-hidden">
                {activity.length === 0 ? (
                  <EmptyState compact as="h3" icon={History} title={t("dashboard.activityEmpty")} />
                ) : (
                  <>
                    {activity.map((event) => {
                      const actor =
                        event.actorUserId === "SYSTEM" ? t("audit.systemActor") : (event.actorName ?? t("audit.unknownActor"));
                      const period = event.periodMonth ? ` · ${formatPeriodMonth(event.periodMonth, { short: true })}` : "";
                      const href =
                        event.entityType && event.targetId
                          ? `/audit?entityType=${encodeURIComponent(event.entityType)}&entityId=${encodeURIComponent(event.targetId)}`
                          : "/audit";
                      const category = auditCategory(event.actionType);
                      const title = auditActionLabel(event.actionType);
                      const context = `${auditEntityLabel(event.entityType)}${period} · ${actor}`;
                      return (
                        <ListRow
                          key={event.auditId}
                          href={href}
                          chevron={false}
                          className="items-start [--row-divider-inset:36px]"
                          leading={
                            <span className="flex h-5 w-2 items-center">
                              <span aria-hidden="true" className={cn("size-2 rounded-full", AUDIT_CATEGORY_DOT[category])} />
                              <span className="sr-only">{`${auditCategoryLabel(category)}: `}</span>
                            </span>
                          }
                          title={title}
                          subtitle={context}
                          trailing={
                            <span className="pt-px text-[0.8125rem] whitespace-nowrap text-fg-subtle tabular">
                              {formatListTimestamp(event.createdAt)}
                            </span>
                          }
                        />
                      );
                    })}
                    <ul
                      aria-label={t("dashboard.legendLabel")}
                      className="flex flex-wrap gap-x-3.5 gap-y-1.5 border-t border-hairline px-4 py-2.5 text-xs text-fg-muted"
                    >
                      {legend.map((id) => (
                        <li key={id} className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", AUDIT_CATEGORY_DOT[id])} />
                          {auditCategoryLabel(id)}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </section>

            <OpsHealthShortcuts id="overview-ops-stacked" isAdmin={isAdmin} className="flex xl:hidden" />
          </div>

          <p className="flex items-start gap-2 text-[0.8125rem] text-fg-muted">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
            <span>{thaiCopy(t("dashboard.manualSettlementNote"))}</span>
          </p>
        </>
      )}
    </Page>
  );
}

interface OpsShortcut {
  href: string;
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  hint: string;
  adminOnly?: boolean;
}

const OPS_SHORTCUTS: OpsShortcut[] = [
  {
    href: "/voice-operations",
    icon: AudioLines,
    tone: "teal",
    title: t("dashboard.opsVoiceTitle"),
    hint: t("dashboard.opsVoiceHint"),
    adminOnly: true,
  },
  {
    href: "/classes",
    icon: School,
    tone: "purple",
    title: t("dashboard.opsClassesTitle"),
    hint: t("dashboard.opsClassesHint"),
    adminOnly: true,
  },
  {
    href: "/reconciliation",
    icon: SearchCheck,
    tone: "brand",
    title: t("dashboard.linkReconciliation"),
    hint: t("dashboard.opsReconciliationHint"),
  },
  {
    href: "/audit",
    icon: History,
    tone: "neutral",
    title: t("dashboard.linkAudit"),
    hint: t("dashboard.opsAuditHint"),
  },
  {
    href: "/docs",
    icon: BookOpen,
    tone: "blue",
    title: t("dashboard.linkDocs"),
    hint: t("dashboard.opsDocsHint"),
  },
];

/**
 * Role-gated System Health & Ops Shortcuts (Voice Ops + Classes/Storytime visible to ADMIN only).
 */
function OpsHealthShortcuts({ id, isAdmin, className }: { id: string; isAdmin: boolean; className?: string }) {
  const shortcuts = OPS_SHORTCUTS.filter((s) => isAdmin || !s.adminOnly);
  return (
    <section aria-labelledby={id} className={cn("min-w-0 flex-col gap-2", className)}>
      <SectionHeader id={id} title={t("dashboard.opsHealthTitle")} description={t("dashboard.opsHealthDescription")} />
      <div className="card overflow-hidden">
        {shortcuts.map((item) => (
          <ListRow
            key={item.href}
            href={item.href}
            leading={<IconTile icon={item.icon} tone={item.tone} size="sm" />}
            title={keepThaiWords(item.title)}
            subtitle={nowrapPhrases(item.hint)}
            subtitleClassName="text-balance"
          />
        ))}
      </div>
    </section>
  );
}
