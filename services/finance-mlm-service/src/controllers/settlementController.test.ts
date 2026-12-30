import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const serviceMock = vi.hoisted(() => {
  class SettlementStaleError extends Error {
    constructor(public readonly freshness: { changedTutorUserIds: string[] } & Record<string, unknown>) {
      super(`SETTLEMENT_STALE:${freshness.changedTutorUserIds.join(",")}`);
    }
  }
  return {
    SettlementStaleError,
    SettlementService: {
      previewSettlement: vi.fn(),
      refreshSettlementRun: vi.fn(),
      approveSettlement: vi.fn(),
      retryPayoutTransfer: vi.fn(),
      markPayoutPaidManually: vi.fn(),
      assertRunReadyForReview: vi.fn(),
      getRunFreshness: vi.fn(),
    },
    isDevMakerCheckerOverrideEnabled: vi.fn(() => false),
  };
});

vi.mock("../services/settlementService", () => serviceMock);
vi.mock("../services/omiseService", () => ({
  isOmiseConfigured: () => true,
  isOmiseAutoPayoutsEnabled: () => false,
}));

const prismaMock = vi.hoisted(() => ({
  settlementRun: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  payoutLine: { groupBy: vi.fn() },
  adjustment: { count: vi.fn(), groupBy: vi.fn() },
  user: { findMany: vi.fn() },
  auditEvent: { create: vi.fn() },
}));

vi.mock("@tutor-advantage/database", () => ({ prisma: prismaMock }));

import {
  approveSettlement,
  autoRunSettlement,
  getPreviousIctMonth,
  getSettlements,
  markPayoutPaidManually,
  previewSettlement,
  refreshSettlement,
  retryPayoutTransfer,
  submitSettlement,
} from "./settlementController";

function createResponse() {
  const res = {
    statusCode: 200,
    body: undefined as any,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return res;
}

function request(role: string, extra: Record<string, unknown> = {}) {
  return {
    id: "req-1",
    user: { userId: `${role.toLowerCase()}-1`, role },
    params: { snapshotId: "run-1" },
    body: {},
    query: {},
    ...extra,
  } as any;
}

const draftRun = {
  settlementRunId: "run-1",
  periodMonth: "2026-09",
  status: "DRAFT",
  previewPayload: {},
  createdBy: "admin-1",
  createdAt: new Date("2026-09-01T00:00:00.000Z"),
  approvedBy: null,
  approvedAt: null,
};

describe("settlementController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceMock.isDevMakerCheckerOverrideEnabled.mockReturnValue(false);
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.auditEvent.create.mockResolvedValue({});
    prismaMock.adjustment.count.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("refuses to submit a 0-line run (F-2)", async () => {
    prismaMock.settlementRun.findUnique.mockResolvedValue(draftRun);
    serviceMock.SettlementService.assertRunReadyForReview.mockRejectedValue(new Error("SETTLEMENT_EMPTY"));

    const res = createResponse() as any;
    await submitSettlement(request("ADMIN"), res);

    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe("SETTLEMENT_EMPTY");
    expect(prismaMock.settlementRun.updateMany).not.toHaveBeenCalled();
  });

  it("refuses to submit a stale run and names the affected tutors (F-3)", async () => {
    prismaMock.settlementRun.findUnique.mockResolvedValue({ ...draftRun, previewPayload: { previewedAt: "x" } });
    serviceMock.SettlementService.assertRunReadyForReview.mockRejectedValue(
      new serviceMock.SettlementStaleError({
        previewed: true,
        lineCount: 2,
        stale: true,
        reasons: ["ADJUSTMENTS_CHANGED"],
        changedTutorUserIds: ["5eed0000-0000-4000-8000-000000000104"],
        checkedAt: "",
      }),
    );
    prismaMock.user.findMany.mockResolvedValue([
      { userId: "5eed0000-0000-4000-8000-000000000104", displayName: "ครูสมหญิง", email: null },
    ]);

    const res = createResponse() as any;
    await submitSettlement(request("ADMIN"), res);

    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe("SETTLEMENT_STALE");
    expect(res.body.error.details.changedTutors).toEqual([
      { userId: "5eed0000-0000-4000-8000-000000000104", name: "ครูสมหญิง" },
    ]);
    expect(prismaMock.settlementRun.updateMany).not.toHaveBeenCalled();
  });

  it("submits a fresh run and records who submitted it", async () => {
    prismaMock.settlementRun.findUnique.mockResolvedValue({ ...draftRun, previewPayload: { previewedAt: "x" } });
    serviceMock.SettlementService.assertRunReadyForReview.mockResolvedValue({ lineCount: 2 });
    prismaMock.settlementRun.updateMany.mockResolvedValue({ count: 1 });

    const res = createResponse() as any;
    await submitSettlement(request("ADMIN"), res);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "SUBMIT", entityType: "SettlementRun", entityId: "run-1" }),
    });
  });

  it("keeps maker-checker: an ADMIN cannot approve without the explicit dev override (F-10)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = createResponse() as any;
    await approveSettlement(request("ADMIN"), res);

    expect(res.statusCode).toBe(403);
    expect(serviceMock.SettlementService.approveSettlement).not.toHaveBeenCalled();
  });

  it("allows the labelled dev override to approve a DRAFT directly and audits it", async () => {
    serviceMock.isDevMakerCheckerOverrideEnabled.mockReturnValue(true);
    prismaMock.settlementRun.findUnique.mockResolvedValue({ periodMonth: "2026-09", status: "DRAFT" });
    serviceMock.SettlementService.approveSettlement.mockResolvedValue({
      ...draftRun,
      status: "APPROVED",
      timezone: "Asia/Bangkok",
      payoutLines: [],
    });

    const res = createResponse() as any;
    await approveSettlement(request("ADMIN"), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.devOverride).toBe(true);
    expect(serviceMock.SettlementService.approveSettlement).toHaveBeenCalledWith("run-1", "admin-1", {
      allowDirectFromDraft: true,
    });
    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "APPROVE",
        payload: expect.objectContaining({ devOverride: true }),
      }),
    });
  });

  it("a checker may approve only SUBMITTED runs", async () => {
    serviceMock.isDevMakerCheckerOverrideEnabled.mockReturnValue(true);
    prismaMock.settlementRun.findUnique.mockResolvedValue({ periodMonth: "2026-09", status: "DRAFT" });

    const res = createResponse() as any;
    await approveSettlement(request("FINANCE_CHECKER"), res);

    expect(res.statusCode).toBe(400);
    expect(serviceMock.SettlementService.approveSettlement).not.toHaveBeenCalled();
  });

  it("maps a stale approval to 409 SETTLEMENT_STALE", async () => {
    prismaMock.settlementRun.findUnique.mockResolvedValue({ periodMonth: "2026-08", status: "SUBMITTED" });
    serviceMock.SettlementService.approveSettlement.mockRejectedValue(
      new serviceMock.SettlementStaleError({ changedTutorUserIds: [], reasons: ["LINES_CHANGED"] }),
    );

    const res = createResponse() as any;
    await approveSettlement(request("FINANCE_CHECKER"), res);

    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe("SETTLEMENT_STALE");
  });

  it("returns the existing run id with DRAFT_EXISTS so the UI can open it", async () => {
    serviceMock.SettlementService.previewSettlement.mockRejectedValue(
      Object.assign(new Error("DRAFT_EXISTS"), { existingRunId: "run-9", existingStatus: "SUBMITTED" }),
    );

    const res = createResponse() as any;
    await previewSettlement(request("ADMIN", { body: { periodMonth: "2026-09" } }), res);

    expect(res.statusCode).toBe(409);
    expect(res.body.error.details).toEqual({ snapshotId: "run-9", status: "SUBMITTED" });
  });

  it("recalculates a SUBMITTED run only when it is stale", async () => {
    prismaMock.settlementRun.findUnique.mockResolvedValue({ ...draftRun, status: "SUBMITTED" });
    serviceMock.SettlementService.getRunFreshness.mockResolvedValueOnce({ stale: false });

    const res1 = createResponse() as any;
    await refreshSettlement(request("ADMIN"), res1);
    expect(res1.statusCode).toBe(409);
    expect(res1.body.error.code).toBe("SETTLEMENT_NOT_STALE");

    serviceMock.SettlementService.getRunFreshness.mockResolvedValueOnce({ stale: true });
    serviceMock.SettlementService.refreshSettlementRun.mockResolvedValue({ refreshed: true, status: "DRAFT" });
    const res2 = createResponse() as any;
    await refreshSettlement(request("ADMIN"), res2);
    expect(res2.statusCode).toBe(200);
    expect(serviceMock.SettlementService.refreshSettlementRun).toHaveBeenCalledWith("run-1", {
      actorId: "admin-1",
      allowSubmitted: true,
    });
  });

  it("lists runs with grouped totals and pagination instead of loading every line", async () => {
    prismaMock.settlementRun.count.mockResolvedValue(3);
    prismaMock.settlementRun.findMany.mockResolvedValue([
      { ...draftRun, settlementRunId: "run-a", status: "APPROVED" },
    ]);
    prismaMock.settlementRun.groupBy.mockResolvedValue([{ status: "APPROVED", _count: { _all: 3 } }]);
    prismaMock.payoutLine.groupBy.mockResolvedValue([
      {
        settlementRunId: "run-a",
        _count: { _all: 2 },
        _sum: { payoutAmountMinor: 20_000n, withholdingTaxMinor: 600n, netPayoutMinor: 19_400n },
      },
    ]);
    prismaMock.adjustment.groupBy.mockResolvedValue([]);

    const res = createResponse() as any;
    await getSettlements(request("FINANCE_CHECKER", { query: { page: "2", pageSize: "1" } }), res);

    expect(res.statusCode).toBe(200);
    const findManyArgs = prismaMock.settlementRun.findMany.mock.calls[0][0];
    expect(findManyArgs).toMatchObject({ skip: 1, take: 1 });
    expect(findManyArgs.include).toBeUndefined();
    expect(res.body.settlements[0]).toMatchObject({
      snapshotId: "run-a",
      payoutLineCount: 2,
      totalNetPayoutSatang: 19_400,
      stale: null,
    });
    expect(res.body.pagination).toEqual({ total: 3, page: 2, pageSize: 1, totalPages: 3 });
    expect(serviceMock.SettlementService.getRunFreshness).not.toHaveBeenCalled();
  });
});

describe("getPreviousIctMonth & autoRunSettlement", () => {
  const INTERNAL_KEY = "test-scheduler-internal-key-secret";

  function internalRequest(key?: string | string[]) {
    return {
      headers: key === undefined ? {} : { "x-internal-key": key },
      body: {},
    } as any;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("INTERNAL_API_KEY", INTERNAL_KEY);
    prismaMock.settlementRun.findFirst.mockResolvedValue(null);
    prismaMock.auditEvent.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    ["Jan 1 00:05 ICT rolls back to previous year Dec", "2026-12-31T17:05:00.000Z", "2026-12"],
    ["Jan 1 00:00:00.000 ICT exact midnight boundary", "2026-12-31T17:00:00.000Z", "2026-12"],
    ["Dec 31 23:59:59.999 ICT stays in Dec -> returns Nov", "2026-12-31T16:59:59.999Z", "2026-11"],
    ["Jun 1 00:05 ICT returns May", "2026-05-31T17:05:00.000Z", "2026-05"],
    ["May 31 23:55 ICT returns April", "2026-05-31T16:55:00.000Z", "2026-04"],
    ["Leap year Mar 1 00:05 ICT returns Feb", "2028-02-29T17:05:00.000Z", "2028-02"],
    ["Leap year Feb 29 23:55 ICT returns Jan", "2028-02-29T16:55:00.000Z", "2028-01"],
  ])("computes previous ICT month accurately regardless of host TZ: %s", (_label, isoUtc, expected) => {
    expect(getPreviousIctMonth(new Date(isoUtc))).toBe(expected);
  });

  it("fails closed with 401 when INTERNAL_API_KEY is unset or header mismatches", async () => {
    vi.stubEnv("INTERNAL_API_KEY", "");
    const resUnset = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), resUnset);
    expect(resUnset.statusCode).toBe(401);
    expect(resUnset.body.error.code).toBe("UNAUTHORIZED");

    vi.stubEnv("INTERNAL_API_KEY", INTERNAL_KEY);
    for (const badKey of [undefined, "", "wrong-key", `${INTERNAL_KEY}1`, [INTERNAL_KEY, INTERNAL_KEY]]) {
      const res = createResponse() as any;
      await autoRunSettlement(internalRequest(badKey), res);
      expect(res.statusCode).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    }
    expect(prismaMock.settlementRun.findFirst).not.toHaveBeenCalled();
    expect(serviceMock.SettlementService.previewSettlement).not.toHaveBeenCalled();
  });

  it("creates a DRAFT-only run as SYSTEM_SCHEDULER on Jan 1 00:05 ICT and logs PREVIEW audit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T17:05:00.000Z")); // 2027-01-01 00:05:00 ICT
    serviceMock.SettlementService.previewSettlement.mockResolvedValue({
      snapshotId: "run-2026-12",
      periodMonth: "2026-12",
      status: "DRAFT",
      payoutLineCount: 4,
      totalPayoutSatang: 130_000,
      totalNetPayoutSatang: 126_100,
    });

    const res = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      message: "Settlement preview created successfully",
      periodMonth: "2026-12",
      settlementRunId: "run-2026-12",
      status: "DRAFT",
      skipped: false,
    });
    expect(serviceMock.SettlementService.previewSettlement).toHaveBeenCalledWith(
      "2026-12",
      "SYSTEM_SCHEDULER",
    );
    // Strict Maker-Checker invariant: auto-run NEVER submits or approves
    expect(serviceMock.SettlementService.approveSettlement).not.toHaveBeenCalled();
    expect(prismaMock.settlementRun.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({
      data: {
        actorId: "SYSTEM_SCHEDULER",
        action: "PREVIEW",
        entityType: "SettlementRun",
        entityId: "run-2026-12",
        payload: {
          periodMonth: "2026-12",
          payoutLineCount: 4,
          totalNetPayoutSatang: "126100",
          source: "auto-run",
        },
      },
    });
  });

  it.each(["DRAFT", "SUBMITTED", "APPROVED", "APPROVING", "REFRESHING"])(
    "skips idempotently with 200 when an existing %s run is present",
    async (status) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z")); // 2026-06-01 00:05 ICT -> 2026-05
      prismaMock.settlementRun.findFirst.mockResolvedValue({
        settlementRunId: `run-${status.toLowerCase()}`,
        periodMonth: "2026-05",
        status,
      });

      const res = createResponse() as any;
      await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({
        message: "Settlement run already exists for this period — skipped",
        periodMonth: "2026-05",
        settlementRunId: `run-${status.toLowerCase()}`,
        status,
        skipped: true,
      });
      expect(serviceMock.SettlementService.previewSettlement).not.toHaveBeenCalled();
      expect(prismaMock.auditEvent.create).not.toHaveBeenCalled();
    },
  );

  it.each(["ADJUSTMENT_PENDING", "REJECTED"])(
    "reuses and refreshes an existing %s run into DRAFT",
    async (existingStatus) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z")); // 2026-06-01 00:05 ICT -> 2026-05
      prismaMock.settlementRun.findFirst.mockResolvedValue({
        settlementRunId: "run-existing",
        periodMonth: "2026-05",
        status: existingStatus,
      });
      serviceMock.SettlementService.previewSettlement.mockResolvedValue({
        snapshotId: "run-existing",
        periodMonth: "2026-05",
        status: "DRAFT",
        payoutLineCount: 2,
        totalNetPayoutSatang: 50_000,
      });

      const res = createResponse() as any;
      await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

      expect(res.statusCode).toBe(201);
      expect(res.body).toMatchObject({
        periodMonth: "2026-05",
        settlementRunId: "run-existing",
        status: "DRAFT",
        skipped: false,
      });
      expect(serviceMock.SettlementService.previewSettlement).toHaveBeenCalledWith(
        "2026-05",
        "SYSTEM_SCHEDULER",
      );
      expect(prismaMock.auditEvent.create).toHaveBeenCalledTimes(1);
    },
  );

  it("treats concurrent DRAFT_EXISTS race (with metadata) as idempotent 200 skip", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z"));
    serviceMock.SettlementService.previewSettlement.mockRejectedValue(
      Object.assign(new Error("DRAFT_EXISTS"), {
        existingRunId: "run-raced",
        existingStatus: "DRAFT",
      }),
    );

    const res = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      message: "Settlement run already exists for this period — skipped",
      periodMonth: "2026-05",
      settlementRunId: "run-raced",
      status: "DRAFT",
      skipped: true,
    });
    expect(prismaMock.auditEvent.create).not.toHaveBeenCalled();
  });

  it("recovers raced run id on bare DRAFT_EXISTS (P2002 unique constraint race) and returns 200", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z"));
    prismaMock.settlementRun.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ settlementRunId: "run-p2002", status: "DRAFT" });
    serviceMock.SettlementService.previewSettlement.mockRejectedValue(
      new Error("DRAFT_EXISTS"),
    );

    const res = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      message: "Settlement run already exists for this period — skipped",
      periodMonth: "2026-05",
      settlementRunId: "run-p2002",
      status: "DRAFT",
      skipped: true,
    });
  });

  it("treats concurrent SETTLEMENT_ALREADY_CLAIMED resolved to DRAFT as idempotent 200 skip", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z"));
    prismaMock.settlementRun.findFirst
      .mockResolvedValueOnce({ settlementRunId: "run-adj", status: "ADJUSTMENT_PENDING" })
      .mockResolvedValueOnce({ settlementRunId: "run-adj", status: "DRAFT" });
    serviceMock.SettlementService.previewSettlement.mockRejectedValue(
      new Error("SETTLEMENT_ALREADY_CLAIMED"),
    );

    const res = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      message: "Settlement run already exists for this period — skipped",
      periodMonth: "2026-05",
      settlementRunId: "run-adj",
      status: "DRAFT",
      skipped: true,
    });
  });

  it("returns 500 on unexpected failure so Cloud Scheduler retries and monitoring alerts fire", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-31T17:05:00.000Z"));
    serviceMock.SettlementService.previewSettlement.mockRejectedValue(
      new Error("DB_CONNECTION_LOST"),
    );

    const res = createResponse() as any;
    await autoRunSettlement(internalRequest(INTERNAL_KEY), res);

    expect(res.statusCode).toBe(500);
    expect(res.body.error).toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Auto-run settlement failed",
      details: "DB_CONNECTION_LOST",
    });
  });
});

describe("manual payout recording and duplicate transfer protection (#149)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.auditEvent.create.mockResolvedValue({});
  });

  it("requires FINANCE_CHECKER, records manual payout, writes audit event, and blocks duplicate transfers", async () => {
    // Non-checker forbidden
    const forbiddenRes = createResponse() as any;
    await markPayoutPaidManually(
      {
        id: "mp-1",
        user: { userId: "admin-1", role: "ADMIN" },
        params: { snapshotId: "run-1", payoutLineId: "line-1" },
        body: { reference: "SLIP-1" },
      } as any,
      forbiddenRes,
    );
    expect(forbiddenRes.statusCode).toBe(403);
    expect(serviceMock.SettlementService.markPayoutPaidManually).not.toHaveBeenCalled();

    // Checker succeeds and writes audit log
    serviceMock.SettlementService.markPayoutPaidManually.mockResolvedValueOnce({
      payoutLineId: "line-1",
      tutorUserId: "tutor-1",
      provider: "manual",
      providerTransferId: null,
      transferStatus: "PAID_MANUAL",
      transferredAt: "2026-12-30T08:00:00.000Z",
      reference: "SLIP-1",
    });
    const okRes = createResponse() as any;
    await markPayoutPaidManually(
      {
        id: "mp-2",
        user: { userId: "checker-1", role: "FINANCE_CHECKER" },
        params: { snapshotId: "run-1", payoutLineId: "line-1" },
        body: { reference: "SLIP-1", note: "โอนผ่าน SCB แล้ว" },
      } as any,
      okRes,
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.transfer).toMatchObject({ transferStatus: "PAID_MANUAL", provider: "manual" });
    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "checker-1",
        action: "MARK_PAYOUT_PAID_MANUAL",
        entityType: "SettlementRun",
        entityId: "run-1",
      }),
    });

    // retryPayoutTransfer returns 409 PAYOUT_ALREADY_PAID_MANUAL when line was paid manually
    serviceMock.SettlementService.retryPayoutTransfer.mockRejectedValueOnce(
      new Error("PAYOUT_ALREADY_PAID_MANUAL"),
    );
    const conflictRes = createResponse() as any;
    await retryPayoutTransfer(
      {
        id: "mp-3",
        user: { userId: "checker-1", role: "FINANCE_CHECKER" },
        params: { snapshotId: "run-1", payoutLineId: "line-1" },
      } as any,
      conflictRes,
    );
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.body.error.code).toBe("PAYOUT_ALREADY_PAID_MANUAL");
  });
});

