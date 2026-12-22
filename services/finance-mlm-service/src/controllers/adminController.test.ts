import path from "node:path";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  createOpenApiMiddleware,
  getJwtSecret,
  openApiValidationErrorHandler,
} from "@tutor-advantage/shared-config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  settlementRun: { count: vi.fn(), findFirst: vi.fn() },
  adjustment: { count: vi.fn(), findFirst: vi.fn() },
  user: { count: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  exception: { count: vi.fn(), findFirst: vi.fn() },
  fraudFlag: { count: vi.fn(), findFirst: vi.fn() },
  auditEvent: { findMany: vi.fn() },
  paymentIntent: { aggregate: vi.fn() },
  payoutLine: { aggregate: vi.fn() },
  supportTicket: { count: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@tutor-advantage/database", () => ({ prisma: prismaMock }));

import {
  bangkokDailyWindow,
  buildDailyPaymentsSeries,
  DAILY_PAYMENTS_DAYS,
  getAdminOverview,
  toBangkokDateKey,
} from "./adminController";
import { buildUserListWhere } from "./userController";
import { authMiddleware, requireRoles } from "../middlewares/authMiddleware";

function createResponse() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
    setHeader: vi.fn((key: string, value: string) => {
      res.headers[key.toLowerCase()] = value;
      return res;
    }),
  };
  return res;
}

describe("bangkokDailyWindow & buildDailyPaymentsSeries (ICT UTC+7 invariants)", () => {
  it("buckets instants around Asia/Bangkok midnight (16:59:59.999Z vs 17:00:00.000Z) identically in any host TZ", () => {
    expect(toBangkokDateKey(new Date("2026-10-01T16:59:59.999Z"))).toBe("2026-10-01");
    expect(toBangkokDateKey(new Date("2026-10-01T17:00:00.000Z"))).toBe("2026-10-02");
  });

  it("uses Asia/Bangkok calendar today even when UTC and Asia/Tokyo disagree on the calendar date", () => {
    // 2026-10-01T15:30:00Z -> UTC: Oct 1, Bangkok (UTC+7): Oct 1 22:30, Tokyo (UTC+9): Oct 2 00:30
    const beforeBangkokMidnight = Date.parse("2026-10-01T15:30:00.000Z");
    const win1 = bangkokDailyWindow(beforeBangkokMidnight);
    expect(win1.dates).toHaveLength(DAILY_PAYMENTS_DAYS);
    expect(win1.dates[0]).toBe("2026-09-02");
    expect(win1.dates[29]).toBe("2026-10-01");
    expect(win1.windowStartUtc.toISOString()).toBe("2026-09-01T17:00:00.000Z");
    expect(win1.windowEndUtc.toISOString()).toBe("2026-10-01T17:00:00.000Z");

    // 2026-10-01T18:30:00Z -> UTC: Oct 1, Bangkok (UTC+7): Oct 2 01:30, Tokyo (UTC+9): Oct 2 03:30
    const afterBangkokMidnight = Date.parse("2026-10-01T18:30:00.000Z");
    const win2 = bangkokDailyWindow(afterBangkokMidnight);
    expect(win2.dates).toHaveLength(DAILY_PAYMENTS_DAYS);
    expect(win2.dates[0]).toBe("2026-09-03");
    expect(win2.dates[29]).toBe("2026-10-02");
    expect(win2.windowStartUtc.toISOString()).toBe("2026-09-02T17:00:00.000Z");
    expect(win2.windowEndUtc.toISOString()).toBe("2026-10-02T17:00:00.000Z");
  });

  it("handles month-end and leap-year boundaries across 30 consecutive ICT days", () => {
    // Non-leap 2026-03-01 00:05 ICT = 2026-02-28T17:05:00Z
    const nonLeap = bangkokDailyWindow(Date.parse("2026-02-28T17:05:00.000Z"));
    expect(nonLeap.dates).toHaveLength(30);
    expect(nonLeap.dates[0]).toBe("2026-01-31");
    expect(nonLeap.dates[28]).toBe("2026-02-28");
    expect(nonLeap.dates[29]).toBe("2026-03-01");

    // Leap year 2028-03-01 00:05 ICT = 2028-02-29T17:05:00Z
    const leap = bangkokDailyWindow(Date.parse("2028-02-29T17:05:00.000Z"));
    expect(leap.dates).toHaveLength(30);
    expect(leap.dates[0]).toBe("2028-02-01");
    expect(leap.dates[28]).toBe("2028-02-29");
    expect(leap.dates[29]).toBe("2028-03-01");
  });

  it("zero-fills all 30 days, folds BigInt satang without float drift, and ignores out-of-window rows", () => {
    const nowMs = Date.parse("2026-10-01T18:30:00.000Z"); // ICT today = 2026-10-02
    const series = buildDailyPaymentsSeries(
      [
        { day: "2026-09-02", count: 9n, amount_minor: 999900n }, // outside window (too old)
        { day: "2026-09-03", count: 2n, amount_minor: 600000n }, // first day in window
        { day: "2026-10-01", count: 1n, amount_minor: 500_000_000_000n },
        { day: "2026-10-01", count: 2n, amount_minor: 123_456n },
        { day: "2026-10-02", count: 3n, amount_minor: 900000n }, // last day in window
        { day: "2026-10-03", count: 4n, amount_minor: 100000n }, // outside window (future)
      ],
      nowMs,
    );

    expect(series).toHaveLength(30);
    expect(series[0]).toEqual({ date: "2026-09-03", count: 2, amountSatang: 600000 });
    expect(series[1]).toEqual({ date: "2026-09-04", count: 0, amountSatang: 0 });
    expect(series[28]).toEqual({ date: "2026-10-01", count: 3, amountSatang: 500000123456 });
    expect(series[29]).toEqual({ date: "2026-10-02", count: 3, amountSatang: 900000 });

    for (let i = 1; i < series.length; i += 1) {
      expect(series[i].date > series[i - 1].date).toBe(true);
      expect(Number.isInteger(series[i].count)).toBe(true);
      expect(Number.isInteger(series[i].amountSatang)).toBe(true);
      expect(series[i].count).toBeGreaterThanOrEqual(0);
      expect(series[i].amountSatang).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("getAdminOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T18:30:00.000Z")); // 2026-10-02 01:30 ICT

    prismaMock.settlementRun.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
    prismaMock.adjustment.count.mockResolvedValue(2);
    prismaMock.user.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);
    prismaMock.exception.count.mockResolvedValue(5);
    prismaMock.fraudFlag.count.mockResolvedValueOnce(6).mockResolvedValueOnce(2);
    prismaMock.auditEvent.findMany.mockResolvedValue([
      {
        auditEventId: "e1",
        actorId: "ad000000-1111-4000-8000-000000000001",
        action: "SUBMIT",
        entityType: "SettlementRun",
        entityId: "r1",
        payload: { periodMonth: "2026-08" },
        createdAt: new Date("2026-10-01T00:00:00Z"),
      },
    ]);
    prismaMock.user.findMany.mockResolvedValue([
      { userId: "ad000000-1111-4000-8000-000000000001", displayName: "Finance Admin", email: "a@x" },
    ]);
    prismaMock.paymentIntent.aggregate.mockResolvedValue({
      _count: { _all: 7 },
      _sum: { amountMinor: 1234500n },
    });
    prismaMock.payoutLine.aggregate.mockResolvedValue({
      _count: { _all: 3 },
      _sum: { netPayoutMinor: 99900n },
    });
    prismaMock.settlementRun.findFirst.mockResolvedValue({
      createdAt: new Date("2026-09-01T00:00:00Z"),
      periodMonth: "2026-08",
    });
    prismaMock.adjustment.findFirst.mockResolvedValue(null);
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.exception.findFirst.mockResolvedValue(null);
    prismaMock.fraudFlag.findFirst.mockResolvedValue(null);
    prismaMock.supportTicket.count.mockResolvedValue(8);
    prismaMock.$queryRaw.mockResolvedValue([
      { day: "2026-10-01", count: 4n, amount_minor: 800000n },
      { day: "2026-10-02", count: 3n, amount_minor: 434500n },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns queues, KPIs, named activity, and 30-day ICT dailyPayments with Cache-Control: no-store", async () => {
    const res = createResponse();
    await getAdminOverview({ id: "r" } as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toMatchObject({
      stats: {
        totalSettlementsLast30Days: 3,
        pendingApprovals: 1,
        pendingAdjustments: 2,
        pendingVerificationUsers: 4,
        pendingTutorApprovals: 9,
        unresolvedExceptions: 5,
        activeFraudFlags: 6,
      },
      workQueues: {
        settlements: 1,
        adjustments: 2,
        verifications: 4,
        tutorApprovals: 9,
        exceptions: 5,
        fraudFlags: 6,
        tickets: 8,
      },
      kpis: {
        paymentsLast30Days: { count: 7, amountSatang: 1234500 },
        awaitingApproval: {
          runs: 1,
          payoutLines: 3,
          netPayoutSatang: 99900,
          oldestPeriodMonth: "2026-08",
        },
        settlementsLast30Days: 3,
        highSeverityFraudFlags: 2,
      },
      queueOldest: { settlements: "2026-09-01T00:00:00.000Z", adjustments: null },
      recentActivity: [{ actionType: "SUBMIT", actorName: "Finance Admin", periodMonth: "2026-08" }],
      health: { api: "ok", database: "ok" },
      generatedAt: "2026-10-01T18:30:00.000Z",
    });

    const body = res.body as { dailyPayments: Array<{ date: string; count: number; amountSatang: number }> };
    expect(body.dailyPayments).toHaveLength(30);
    expect(body.dailyPayments[0]).toEqual({ date: "2026-09-03", count: 0, amountSatang: 0 });
    expect(body.dailyPayments[28]).toEqual({ date: "2026-10-01", count: 4, amountSatang: 800000 });
    expect(body.dailyPayments[29]).toEqual({ date: "2026-10-02", count: 3, amountSatang: 434500 });

    // Parameterized $queryRaw uses Asia/Bangkok timezone and exact UTC window bounds.
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
    const [sqlStrings, startParam, endParam] = prismaMock.$queryRaw.mock.calls[0];
    const sqlText = Array.isArray(sqlStrings) ? sqlStrings.join("?") : String(sqlStrings);
    expect(sqlText).toContain("AT TIME ZONE 'Asia/Bangkok'");
    expect(sqlText).toContain("finance_mlm.payment_intents");
    expect(sqlText).toContain("status = 'SUCCESS'");
    expect((startParam as Date).toISOString()).toBe("2026-09-02T17:00:00.000Z");
    expect((endParam as Date).toISOString()).toBe("2026-10-02T17:00:00.000Z");

    // Verification queue = tutors with any field PENDING, the same rule as the
    // /users?role=TUTOR&verification=REVIEW list the queue links to.
    const reviewWhere = buildUserListWhere({ role: "TUTOR", verification: "REVIEW" });
    expect(prismaMock.user.count).toHaveBeenCalledWith({ where: reviewWhere });
    expect(prismaMock.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: reviewWhere }));
    expect(JSON.stringify(reviewWhere)).toContain('"role":"TUTOR"');
    expect(JSON.stringify(reviewWhere)).toContain('"path":["verification","idCard","status"],"equals":"PENDING"');
    // Ticket badge = unresolved tickets waiting on the support team.
    expect(prismaMock.supportTicket.count).toHaveBeenCalledWith({
      where: { status: { not: "RESOLVED" }, awaitingSupport: true },
    });
  });

  it("enforces RBAC and OpenAPI response contract on GET /v1/admin/overview (401 unauth, 403 STUDENT/TUTOR, 200 ADMIN/FINANCE_CHECKER)", async () => {
    const specPath = path.resolve(
      __dirname,
      "../../../../packages/contracts/openapi/finance-mlm.v1.yaml",
    );
    const app = express();
    app.use((req, _res, next) => {
      (req as { id?: string }).id = "req-overview";
      next();
    });
    app.use(createOpenApiMiddleware(specPath));
    app.get("/v1/admin/overview", authMiddleware, requireRoles("ADMIN", "FINANCE_CHECKER"), getAdminOverview);
    app.use(openApiValidationErrorHandler);

    await request(app).get("/v1/admin/overview").expect(401);

    for (const role of ["STUDENT", "TUTOR", "FINANCE_MAKER"]) {
      const token = jwt.sign({ userId: `u-${role}` }, getJwtSecret());
      prismaMock.user.findUnique.mockResolvedValueOnce({ userId: `u-${role}`, role, isActive: true });
      await request(app)
        .get("/v1/admin/overview")
        .set("Authorization", `Bearer ${token}`)
        .expect(403);
    }

    for (const role of ["ADMIN", "FINANCE_CHECKER"]) {
      prismaMock.settlementRun.count.mockReset();
      prismaMock.settlementRun.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
      prismaMock.user.count.mockReset();
      prismaMock.user.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);
      prismaMock.fraudFlag.count.mockReset();
      prismaMock.fraudFlag.count.mockResolvedValueOnce(6).mockResolvedValueOnce(2);
      const token = jwt.sign({ userId: `u-${role}` }, getJwtSecret());
      prismaMock.user.findUnique.mockResolvedValueOnce({ userId: `u-${role}`, role, isActive: true });
      const res = await request(app)
        .get("/v1/admin/overview")
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.dailyPayments).toHaveLength(30);
    }
  });
});
