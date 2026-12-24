import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCommissionClawback,
  estimateCommissionClawbacks,
  reverseCommissionClawback,
} from "./clawbackService";
import { calculateCommissionInfo, calculatePayoutMinor } from "./commissionService";

const prisma = vi.hoisted(() => ({
  payoutLine: { findMany: vi.fn() },
  adjustment: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  user: { findUnique: vi.fn() },
  settlementRun: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));

function expectedPayoutAtVolume(volumeMinor: bigint): bigint {
  if (volumeMinor <= 0n) return 0n;
  const rate = calculateCommissionInfo(Number(volumeMinor) / 100).rate;
  return calculatePayoutMinor(volumeMinor, rate);
}

describe("estimateCommissionClawbacks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty array without DB calls when lossMinor is zero or negative", async () => {
    await expect(
      estimateCommissionClawbacks({
        settlementRunId: "run-1",
        earningTutorUserId: "tutor-1",
        lossMinor: 0n,
      }),
    ).resolves.toEqual([]);

    await expect(
      estimateCommissionClawbacks({
        settlementRunId: "run-1",
        earningTutorUserId: "tutor-1",
        lossMinor: -50000n,
      }),
    ).resolves.toEqual([]);

    expect(prisma.payoutLine.findMany).not.toHaveBeenCalled();
  });

  it("returns empty array when earning tutor had no payout line in the settlement run", async () => {
    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "other-tutor",
        grossVolumeMinor: 1_000_000n,
        payoutAmountMinor: expectedPayoutAtVolume(1_000_000n),
        badgeBonusMinor: 0n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([]);

    const items = await estimateCommissionClawbacks({
      settlementRunId: "run-1",
      earningTutorUserId: "tutor-missing",
      lossMinor: 250_000n,
    });

    expect(items).toEqual([]);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("computes exact integer satang clawback for a single-tier tutor", async () => {
    const gv = 1_000_000n; // 10,000 THB
    const loss = 250_000n; // 2,500 THB
    const oldPayout = expectedPayoutAtVolume(gv);
    const newPayout = expectedPayoutAtVolume(gv - loss);

    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-1",
        grossVolumeMinor: gv,
        payoutAmountMinor: oldPayout,
        badgeBonusMinor: 0n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue({ sponsorTutorId: null });

    const items = await estimateCommissionClawbacks({
      settlementRunId: "run-1",
      earningTutorUserId: "tutor-1",
      lossMinor: loss,
    });

    expect(items).toEqual([
      { tutorUserId: "tutor-1", amountMinor: oldPayout - newPayout },
    ]);
    // Verify exact satang math: 10,000 THB @ 45% = 450,000 satang; 7,500 THB @ 43.75% = 328,125 satang
    expect(items[0].amountMinor).toBe(121_875n);
  });

  it("reclaims differential override commission up a multi-tier sponsor chain and handles cycles safely", async () => {
    // Downline: 10,000 THB; Upline: 30,000 THB (own 20k + downline 10k); intermediate sponsor skipped (not in run)
    const childGv = 1_000_000n;
    const uplineGv = 3_000_000n;
    const loss = 500_000n;

    const childOldBase = expectedPayoutAtVolume(childGv);
    const uplineOrgOld = expectedPayoutAtVolume(uplineGv);
    const uplineOldBase = uplineOrgOld - childOldBase;

    const childNewBase = expectedPayoutAtVolume(childGv - loss);
    const uplineOrgNew = expectedPayoutAtVolume(uplineGv - loss);
    const uplineNewBase = uplineOrgNew - childNewBase;

    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-child",
        grossVolumeMinor: childGv,
        payoutAmountMinor: childOldBase,
        badgeBonusMinor: 0n,
      },
      {
        tutorUserId: "tutor-upline",
        grossVolumeMinor: uplineGv,
        payoutAmountMinor: uplineOldBase,
        badgeBonusMinor: 0n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([]);
    // Sponsor chain: tutor-child -> tutor-inactive (not in run) -> tutor-upline -> tutor-child (cycle!)
    prisma.user.findUnique.mockImplementation(async ({ where }: { where: { userId: string } }) => {
      if (where.userId === "tutor-child") return { sponsorTutorId: "tutor-inactive" };
      if (where.userId === "tutor-inactive") return { sponsorTutorId: "tutor-upline" };
      if (where.userId === "tutor-upline") return { sponsorTutorId: "tutor-child" };
      return null;
    });

    const items = await estimateCommissionClawbacks({
      settlementRunId: "run-1",
      earningTutorUserId: "tutor-child",
      lossMinor: loss,
    });

    expect(items).toEqual([
      { tutorUserId: "tutor-child", amountMinor: childOldBase - childNewBase },
      { tutorUserId: "tutor-upline", amountMinor: uplineOldBase - uplineNewBase },
    ]);
    // Combined clawback must equal total organization commission reduction (no leaked override!)
    expect(items[0].amountMinor + items[1].amountMinor).toBe(uplineOrgOld - uplineOrgNew);
  });

  it("strips prior approved adjustments and badge bonus and never charges an unpaid tutor", async () => {
    // Tutor had payoutAmountMinor = 50,000n entirely from adjustments (30k) + badgeBonus (20k) -> oldBase = 0n
    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-unpaid",
        grossVolumeMinor: 500_000n,
        payoutAmountMinor: 50_000n,
        badgeBonusMinor: 20_000n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([
      { tutorUserId: "tutor-unpaid", amountMinor: 10_000n },
      { tutorUserId: "tutor-unpaid", amountMinor: 20_000n },
    ]);
    prisma.user.findUnique.mockResolvedValue({ sponsorTutorId: null });

    const items = await estimateCommissionClawbacks({
      settlementRunId: "run-1",
      earningTutorUserId: "tutor-unpaid",
      lossMinor: 500_000n,
    });

    expect(items).toEqual([]);
  });

  it("clamps clawback to paid commission when loss exceeds gross volume", async () => {
    const gv = 200_000n;
    const commission = expectedPayoutAtVolume(gv);
    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-1",
        grossVolumeMinor: gv,
        payoutAmountMinor: commission + 15_000n, // +15k prior positive adjustment
        badgeBonusMinor: null,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([
      { tutorUserId: "tutor-1", amountMinor: 15_000n },
    ]);
    prisma.user.findUnique.mockResolvedValue({ sponsorTutorId: null });

    const items = await estimateCommissionClawbacks({
      settlementRunId: "run-1",
      earningTutorUserId: "tutor-1",
      lossMinor: 999_999n, // exceeds gv -> newGv clamped to 0n
    });

    // Only the earned commission is reclaimed; prior adjustment is untouched
    expect(items).toEqual([{ tutorUserId: "tutor-1", amountMinor: commission }]);
  });
});

describe("createCommissionClawback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  it("is idempotent and returns empty array when clawback for (kind, paymentIntentId, eventRef) already exists", async () => {
    prisma.adjustment.findFirst.mockResolvedValue({ adjustmentId: "adj-existing" });

    const created = await createCommissionClawback({
      kind: "chargeback",
      paymentIntentId: "pi-1",
      eventRef: "dspt_1",
      settlementRunId: "run-paid",
      earningTutorUserId: "tutor-1",
      lossMinor: 250_000n,
    });

    expect(created).toEqual([]);
    expect(prisma.payoutLine.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns empty array without loading settlement run when estimated clawback is empty", async () => {
    prisma.adjustment.findFirst.mockResolvedValue(null);

    const created = await createCommissionClawback({
      kind: "refund",
      paymentIntentId: "pi-1",
      eventRef: "rfnd_1",
      settlementRunId: "run-paid",
      earningTutorUserId: "tutor-1",
      lossMinor: 0n,
    });

    expect(created).toEqual([]);
    expect(prisma.settlementRun.findUnique).not.toHaveBeenCalled();
  });

  it("throws SETTLEMENT_RUN_NOT_FOUND when the paid settlement run cannot be found", async () => {
    const gv = 1_000_000n;
    prisma.adjustment.findFirst.mockResolvedValue(null);
    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-1",
        grossVolumeMinor: gv,
        payoutAmountMinor: expectedPayoutAtVolume(gv),
        badgeBonusMinor: 0n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue({ sponsorTutorId: null });
    prisma.settlementRun.findUnique.mockResolvedValue(null);

    await expect(
      createCommissionClawback({
        kind: "refund",
        paymentIntentId: "pi-1",
        eventRef: "rfnd_1",
        settlementRunId: "run-missing",
        earningTutorUserId: "tutor-1",
        lossMinor: 250_000n,
      }),
    ).rejects.toThrow("SETTLEMENT_RUN_NOT_FOUND");
  });

  it("creates negative APPROVED adjustments with zero volumeMinor in the following ICT month (including Dec -> Jan year rollover)", async () => {
    const gv = 1_000_000n;
    prisma.adjustment.findFirst.mockResolvedValue(null);
    prisma.payoutLine.findMany.mockResolvedValue([
      {
        tutorUserId: "tutor-1",
        grossVolumeMinor: gv,
        payoutAmountMinor: expectedPayoutAtVolume(gv),
        badgeBonusMinor: 0n,
      },
    ]);
    prisma.adjustment.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue({ sponsorTutorId: null });
    prisma.settlementRun.findUnique.mockResolvedValue({ periodMonth: "2026-12" });
    // 2027-01 already APPROVED (locked), so findOrCreateMutableRun advances to 2027-02 and creates ADJUSTMENT_PENDING
    prisma.settlementRun.findFirst
      .mockResolvedValueOnce({ settlementRunId: "run-2027-01", status: "APPROVED" })
      .mockResolvedValueOnce(null);
    prisma.settlementRun.create.mockResolvedValue({
      settlementRunId: "run-2027-02",
      periodMonth: "2027-02",
      status: "ADJUSTMENT_PENDING",
    });
    prisma.adjustment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      adjustmentId: "adj-new-1",
      ...data,
    }));

    const created = await createCommissionClawback({
      kind: "chargeback",
      paymentIntentId: "pi-dec",
      eventRef: "dspt_99",
      settlementRunId: "run-2026-12",
      earningTutorUserId: "tutor-1",
      lossMinor: 250_000n,
    });

    expect(prisma.settlementRun.create).toHaveBeenCalledWith({
      data: {
        periodMonth: "2027-02",
        status: "ADJUSTMENT_PENDING",
        createdBy: "payment-webhook",
        previewPayload: {},
      },
    });
    expect(created).toHaveLength(1);
    expect(prisma.adjustment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        settlementRunId: "run-2027-02",
        tutorUserId: "tutor-1",
        amountMinor: -121_875n,
        volumeMinor: 0n,
        reason: "chargeback:pi-dec:dspt_99:tutor-1",
        status: "APPROVED",
        createdBy: "SYSTEM:payment-risk",
        approvedBy: "SYSTEM:payment-risk",
        approvedAt: expect.any(Date),
      }),
    });
  });
});

describe("reverseCommissionClawback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  it("returns empty array when no approved chargeback clawbacks exist or reversal already recorded", async () => {
    prisma.adjustment.findMany.mockResolvedValueOnce([]);
    prisma.adjustment.findFirst.mockResolvedValueOnce(null);
    await expect(
      reverseCommissionClawback({ paymentIntentId: "pi-1", eventRef: "dspt_1" }),
    ).resolves.toEqual([]);

    prisma.adjustment.findMany.mockResolvedValueOnce([
      { tutorUserId: "tutor-1", amountMinor: -121_875n, settlementRunId: "run-2" },
    ]);
    prisma.adjustment.findFirst.mockResolvedValueOnce({ adjustmentId: "adj-rev-1" });
    await expect(
      reverseCommissionClawback({ paymentIntentId: "pi-1", eventRef: "dspt_1" }),
    ).resolves.toEqual([]);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("creates PENDING positive credit adjustments (Maker-Checker enforced) when a dispute is won", async () => {
    prisma.adjustment.findMany.mockResolvedValue([
      { tutorUserId: "tutor-child", amountMinor: -100_000n, settlementRunId: "run-2026-09" },
      { tutorUserId: "tutor-upline", amountMinor: -25_000n, settlementRunId: "run-2026-09" },
    ]);
    prisma.adjustment.findFirst.mockResolvedValue(null);
    prisma.settlementRun.findUnique.mockResolvedValue({ periodMonth: "2026-09" });
    prisma.settlementRun.findFirst.mockResolvedValue({
      settlementRunId: "run-2026-09",
      status: "DRAFT",
    });
    prisma.adjustment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      adjustmentId: `rev-${data.tutorUserId}`,
      ...data,
    }));

    const created = await reverseCommissionClawback({
      paymentIntentId: "pi-won",
      eventRef: "dspt_won",
    });

    expect(created).toHaveLength(2);
    expect(prisma.adjustment.create).toHaveBeenNthCalledWith(1, {
      data: {
        settlementRunId: "run-2026-09",
        tutorUserId: "tutor-child",
        amountMinor: 100_000n,
        volumeMinor: 0n,
        reason: "chargeback-reversal:pi-won:dspt_won:tutor-child",
        status: "PENDING",
        createdBy: "SYSTEM:payment-risk",
      },
    });
    expect(prisma.adjustment.create).toHaveBeenNthCalledWith(2, {
      data: {
        settlementRunId: "run-2026-09",
        tutorUserId: "tutor-upline",
        amountMinor: 25_000n,
        volumeMinor: 0n,
        reason: "chargeback-reversal:pi-won:dspt_won:tutor-upline",
        status: "PENDING",
        createdBy: "SYSTEM:payment-risk",
      },
    });
    // Ensure Maker-Checker: reversal credits must never be self-approved
    for (const call of prisma.adjustment.create.mock.calls) {
      expect(call[0].data).not.toHaveProperty("approvedBy");
      expect(call[0].data.status).toBe("PENDING");
    }
  });

  it("falls back to current UTC year-month if the original clawback settlement run record is absent", async () => {
    prisma.adjustment.findMany.mockResolvedValue([
      { tutorUserId: "tutor-1", amountMinor: -50_000n, settlementRunId: "run-deleted" },
    ]);
    prisma.adjustment.findFirst.mockResolvedValue(null);
    prisma.settlementRun.findUnique.mockResolvedValue(null);
    prisma.settlementRun.findFirst.mockResolvedValue({
      settlementRunId: "run-current",
      status: "ADJUSTMENT_PENDING",
    });
    prisma.adjustment.create.mockResolvedValue({ adjustmentId: "rev-1" });

    const created = await reverseCommissionClawback({
      paymentIntentId: "pi-fallback",
      eventRef: "dspt_fallback",
    });

    expect(created).toHaveLength(1);
    expect(prisma.settlementRun.findFirst).toHaveBeenCalledWith({
      where: { periodMonth: expect.stringMatching(/^\d{4}-\d{2}$/) },
      orderBy: { createdAt: "desc" },
    });
  });
});
