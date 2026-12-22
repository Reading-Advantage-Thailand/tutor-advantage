import { logger } from "@tutor-advantage/shared-config";
import { Response } from "express";
import { prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { tutorApprovalReviewWhere, tutorVerificationReviewWhere } from "./userController";

/** Fraud statuses that still need a decision (CLEARED is closed). */
export const ACTIVE_FRAUD_STATUSES = ["OPEN", "INVESTIGATING", "MONITORING", "FROZEN"];
const HIGH_FRAUD_SEVERITIES = ["HIGH", "CRITICAL"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
export const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
export const DAILY_PAYMENTS_DAYS = 30;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export interface DailyPaymentPoint {
  date: string;
  count: number;
  amountSatang: number;
}

export interface DailyPaymentBucketRow {
  day: string;
  count: bigint | number | string;
  amount_minor: bigint | number | string;
}

function toNumber(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "bigint" ? Number(value) : value;
}

function toBigInt(value: bigint | number | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new RangeError(`Expected integer satang value, got ${value}`);
    }
    return BigInt(value);
  }
  return BigInt(value);
}

function toNonNegativeSafeInt(value: bigint): number {
  if (value <= 0n) return 0;
  return Number(value > MAX_SAFE_BIGINT ? MAX_SAFE_BIGINT : value);
}

/** Format any UTC instant as its Asia/Bangkok (ICT, UTC+7) YYYY-MM-DD calendar date. */
export function toBangkokDateKey(instant: Date): string {
  return new Date(instant.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Compute [windowStartUtc, windowEndUtc) UTC instant bounds and the exact
 * chronologically ascending list of `days` Asia/Bangkok (ICT, UTC+7) calendar
 * dates ending on `nowMs`'s ICT calendar day (inclusive).
 *
 * Uses pure UTC+7 epoch math (zero local-timezone Date calls), producing
 * identical buckets regardless of host TZ (Asia/Bangkok, UTC, Asia/Tokyo).
 */
export function bangkokDailyWindow(
  nowMs: number,
  days = DAILY_PAYMENTS_DAYS,
): { windowStartUtc: Date; windowEndUtc: Date; dates: string[] } {
  const bangkokNow = new Date(nowMs + BANGKOK_OFFSET_MS);
  const todayStartUtcMs =
    Date.UTC(
      bangkokNow.getUTCFullYear(),
      bangkokNow.getUTCMonth(),
      bangkokNow.getUTCDate(),
    ) - BANGKOK_OFFSET_MS;
  const windowStartUtcMs = todayStartUtcMs - (days - 1) * DAY_MS;
  const windowEndUtcMs = todayStartUtcMs + DAY_MS;

  const dates: string[] = [];
  for (let i = 0; i < days; i += 1) {
    dates.push(toBangkokDateKey(new Date(windowStartUtcMs + i * DAY_MS)));
  }

  return {
    windowStartUtc: new Date(windowStartUtcMs),
    windowEndUtc: new Date(windowEndUtcMs),
    dates,
  };
}

/**
 * Fold pre-aggregated SQL day buckets into a contiguous, zero-filled,
 * chronologically ascending Asia/Bangkok daily series using integer BigInt math.
 */
export function buildDailyPaymentsSeries(
  rows: DailyPaymentBucketRow[],
  nowMs: number,
  days = DAILY_PAYMENTS_DAYS,
): DailyPaymentPoint[] {
  const { dates } = bangkokDailyWindow(nowMs, days);
  const buckets = new Map<string, { count: bigint; amountMinor: bigint }>();
  for (const date of dates) {
    buckets.set(date, { count: 0n, amountMinor: 0n });
  }

  for (const row of rows) {
    const entry = buckets.get(row.day);
    if (!entry) continue;
    entry.count += toBigInt(row.count);
    entry.amountMinor += toBigInt(row.amount_minor);
  }

  return dates.map((date) => {
    const entry = buckets.get(date)!;
    return {
      date,
      count: toNonNegativeSafeInt(entry.count),
      amountSatang: toNonNegativeSafeInt(entry.amountMinor),
    };
  });
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/**
 * GET /v1/admin/overview: ONE request feeds the shell's nav badges and the
 * overview page (polled by the admin shell every 60 s, visibility-aware).
 *
 * Backward-compatible shape: `stats`, `workQueues`, `recentActivity`, `health`
 * are unchanged; `kpis` and `queueOldest` were added for the overview page.
 *
 * Queue definitions (keep the linked admin lists filtering the same way):
 *  - settlements:   settlement runs with status SUBMITTED (awaiting checker approval)
 *  - adjustments:   adjustments with status PENDING
 *  - verifications: TUTOR users with any verification field PENDING
 *                   (= /users?role=TUTOR&verification=REVIEW, tutorVerificationReviewWhere)
 *  - exceptions:    exceptions with status UNRESOLVED
 *  - fraudFlags:    fraud flags with status OPEN/INVESTIGATING/MONITORING/FROZEN
 *  - tickets:       support tickets not RESOLVED with awaitingSupport=true
 *                   (learning-service /v1/admin/tickets counts.awaitingSupport)
 */
export async function getAdminOverview(req: AuthenticatedRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const now = Date.now();
    const thirtyDaysAgo = new Date(now - 30 * DAY_MS);
    const { windowStartUtc, windowEndUtc } = bangkokDailyWindow(now, DAILY_PAYMENTS_DAYS);
    const verificationWhere = tutorVerificationReviewWhere();
    const tutorApprovalWhere = tutorApprovalReviewWhere();
    const fraudWhere = { status: { in: ACTIVE_FRAUD_STATUSES } };

    const [
      totalSettlementsLast30Days,
      pendingApprovals,
      pendingAdjustments,
      pendingVerificationUsers,
      pendingTutorApprovals,
      unresolvedExceptions,
      activeFraudFlags,
      highSeverityFraudFlags,
      recentAuditEvents,
      payments30d,
      submittedTotals,
      oldestSubmittedRun,
      oldestAdjustment,
      oldestVerification,
      oldestTutorApproval,
      oldestException,
      oldestFraudFlag,
      awaitingSupportTickets,
      dailyPaymentRows,
    ] = await Promise.all([
      prisma.settlementRun.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
      prisma.settlementRun.count({ where: { status: "SUBMITTED" } }),
      prisma.adjustment.count({ where: { status: "PENDING" } }),
      prisma.user.count({ where: verificationWhere }),
      prisma.user.count({ where: tutorApprovalWhere }),
      prisma.exception.count({ where: { status: "UNRESOLVED" } }),
      prisma.fraudFlag.count({ where: fraudWhere }),
      prisma.fraudFlag.count({ where: { ...fraudWhere, severity: { in: HIGH_FRAUD_SEVERITIES } } }),
      prisma.auditEvent.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.paymentIntent.aggregate({
        where: { status: "SUCCESS", paidAt: { gte: thirtyDaysAgo } },
        _count: { _all: true },
        _sum: { amountMinor: true },
      }),
      prisma.payoutLine.aggregate({
        where: { settlementRun: { status: "SUBMITTED" } },
        _sum: { netPayoutMinor: true },
        _count: { _all: true },
      }),
      prisma.settlementRun.findFirst({
        where: { status: "SUBMITTED" },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, periodMonth: true },
      }),
      prisma.adjustment.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.user.findFirst({ where: verificationWhere, orderBy: { updatedAt: "asc" }, select: { updatedAt: true } }),
      prisma.user.findFirst({ where: tutorApprovalWhere, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.exception.findFirst({ where: { status: "UNRESOLVED" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.fraudFlag.findFirst({ where: fraudWhere, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.supportTicket.count({ where: { status: { not: "RESOLVED" }, awaitingSupport: true } }),
      prisma.$queryRaw<DailyPaymentBucketRow[]>`
        SELECT
          to_char(paid_at AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD') AS day,
          COUNT(*)::bigint AS count,
          COALESCE(SUM(amount_minor), 0)::bigint AS amount_minor
        FROM finance_mlm.payment_intents
        WHERE status = 'SUCCESS'
          AND paid_at >= ${windowStartUtc}
          AND paid_at < ${windowEndUtc}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
    ]);

    const dailyPayments = buildDailyPaymentsSeries(dailyPaymentRows, now, DAILY_PAYMENTS_DAYS);

    const actorIds = [...new Set(recentAuditEvents.map((e) => e.actorId))].filter((id) => UUID_RE.test(id));
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { userId: { in: actorIds } },
          select: { userId: true, displayName: true, email: true },
        })
      : [];
    const actorName = new Map(actors.map((a) => [a.userId, a.displayName ?? a.email ?? null]));

    return res.status(200).json({
      stats: {
        totalSettlementsLast30Days,
        pendingApprovals,
        pendingAdjustments,
        pendingVerificationUsers,
        pendingTutorApprovals,
        unresolvedExceptions,
        activeFraudFlags,
      },
      workQueues: {
        settlements: pendingApprovals,
        adjustments: pendingAdjustments,
        verifications: pendingVerificationUsers,
        tutorApprovals: pendingTutorApprovals,
        exceptions: unresolvedExceptions,
        fraudFlags: activeFraudFlags,
        tickets: awaitingSupportTickets,
      },
      /** Oldest waiting item per queue (ISO), for "waiting since" hints. */
      queueOldest: {
        settlements: iso(oldestSubmittedRun?.createdAt),
        adjustments: iso(oldestAdjustment?.createdAt),
        verifications: iso(oldestVerification?.updatedAt),
        tutorApprovals: iso(oldestTutorApproval?.createdAt),
        exceptions: iso(oldestException?.createdAt),
        fraudFlags: iso(oldestFraudFlag?.createdAt),
      },
      kpis: {
        paymentsLast30Days: {
          count: payments30d._count._all,
          amountSatang: toNumber(payments30d._sum.amountMinor),
        },
        awaitingApproval: {
          runs: pendingApprovals,
          oldestPeriodMonth: oldestSubmittedRun?.periodMonth ?? null,
          payoutLines: submittedTotals._count._all,
          netPayoutSatang: toNumber(submittedTotals._sum.netPayoutMinor),
        },
        settlementsLast30Days: totalSettlementsLast30Days,
        highSeverityFraudFlags,
      },
      recentActivity: recentAuditEvents.map((event) => {
        const payload =
          event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
            ? (event.payload as Record<string, unknown>)
            : {};
        return {
          auditId: event.auditEventId,
          actionType: event.action,
          actorUserId: event.actorId,
          actorName: actorName.get(event.actorId) ?? (event.actorId === "SYSTEM" ? "SYSTEM" : null),
          targetId: event.entityId,
          entityType: event.entityType,
          periodMonth: typeof payload.periodMonth === "string" ? payload.periodMonth : "",
          createdAt: event.createdAt,
        };
      }),
      dailyPayments,
      // The queries above already hit the database, so reaching here means it is up.
      health: { api: "ok", database: "ok" },
      generatedAt: new Date(now).toISOString(),
    });
  } catch (error) {
    logger.error("Admin Overview Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch admin overview",
        requestId: req.id ?? "",
      },
    });
  }
}
