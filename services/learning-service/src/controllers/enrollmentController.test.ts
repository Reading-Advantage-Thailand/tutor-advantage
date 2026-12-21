import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORYTIME_BOOK_CODE } from "@tutor-advantage/shared-config";
import { directEnroll } from "./enrollmentController";

const prisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  user: {
    findUnique: vi.fn(),
  },
  class: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  enrollment: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  enrollmentPackage: {
    updateMany: vi.fn(),
    upsert: vi.fn(),
  },
  classBookCycle: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  referral: {
    findUnique: vi.fn(),
  },
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

function request(userId: string, role: string, referralToken?: string) {
  return {
    id: "req-1",
    user: { userId, role },
    body: { classId: "class-1", ...(referralToken ? { referralToken } : {}) },
  };
}

describe("direct enrollment safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) => callback(prisma));
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.class.findUnique.mockResolvedValue({
      classId: "class-1",
      tutorUserId: "tutor-1",
      status: "OPEN",
      enrolledCount: 0,
      capacity: 1,
      isDemo: false,
      expiresAt: null,
      packagePriceMinor: 250000n,
      freeHours: 0,
      bookId: "book-1",
    });
    prisma.user.findUnique.mockResolvedValue({
      role: "TUTOR",
      isActive: true,
      tutorApprovalStatus: "APPROVED",
    });
    prisma.enrollment.findMany.mockResolvedValue([]);
    prisma.enrollment.findFirst.mockResolvedValue(null);
    prisma.enrollment.updateMany.mockResolvedValue({ count: 0 });
    prisma.enrollmentPackage.updateMany.mockResolvedValue({ count: 0 });
    prisma.class.findMany.mockResolvedValue([]);
    prisma.class.update.mockImplementation(({ data }: { data: any }) =>
      Promise.resolve({
        classId: "class-1",
        tutorUserId: "tutor-1",
        status: "OPEN",
        enrolledCount: data.enrolledCount ?? 1,
        capacity: 1,
        isDemo: false,
        packagePriceMinor: 250000n,
        freeHours: 0,
        bookId: "book-1",
      }),
    );
    prisma.enrollment.create.mockResolvedValue({
      enrollmentId: "enrollment-1",
      classId: "class-1",
      studentUserId: "student-1",
      status: "PENDING_PAYMENT",
      paymentTransactionId: null,
    });
    prisma.classBookCycle.findFirst.mockResolvedValue({ classBookCycleId: "cycle-1" });
    prisma.enrollmentPackage.upsert.mockResolvedValue({});
    prisma.referral.findUnique.mockResolvedValue(null);
  });

  it("refuses a new Storytime seat when catalog sales are off", async () => {
    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "false");
    try {
      prisma.class.findUnique.mockResolvedValueOnce({ bookId: "pre-existing-catalog-id", book: { bookCode: STORYTIME_BOOK_CODE }, classId: "class-1" });
      const res = response();
      await directEnroll(request("student-1", "STUDENT") as never, res as never);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.enrollment.create).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("rejects non-student accounts before reserving a seat", async () => {
    const res = response();

    await directEnroll(request("tutor-1", "TUTOR") as never, res as never);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "STUDENT_ROLE_REQUIRED" }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects enrollment when the class tutor is not approved", async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      role: "TUTOR",
      isActive: true,
      tutorApprovalStatus: "PENDING",
    });
    const res = response();
    await directEnroll(request("student-1", "STUDENT") as never, res as never);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "TUTOR_NOT_APPROVED" }),
    });
    expect(prisma.enrollment.create).not.toHaveBeenCalled();
  });

  it("rejects a student who tries to enroll in their own class", async () => {
    prisma.class.findUnique.mockResolvedValue({
      classId: "class-1",
      tutorUserId: "student-1",
      status: "OPEN",
      enrolledCount: 0,
      capacity: 1,
      isDemo: false,
      expiresAt: null,
      packagePriceMinor: 250000n,
      freeHours: 0,
      bookId: "book-1",
    });
    const res = response();

    await directEnroll(request("student-1", "STUDENT") as never, res as never);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "TUTOR_CANNOT_ENROLL_OWN_CLASS" }),
    });
    expect(prisma.enrollment.create).not.toHaveBeenCalled();
  });

  it("releases an expired unpaid seat before admitting the next student", async () => {
    prisma.class.findUnique.mockResolvedValue({
      classId: "class-1",
      tutorUserId: "tutor-1",
      status: "OPEN",
      enrolledCount: 1,
      capacity: 1,
      isDemo: false,
      expiresAt: null,
      packagePriceMinor: 250000n,
      freeHours: 0,
      bookId: "book-1",
    });
    prisma.enrollment.findMany.mockResolvedValue([{ enrollmentId: "expired-1" }]);
    prisma.enrollment.updateMany.mockResolvedValue({ count: 1 });
    const res = response();

    await directEnroll(request("student-1", "STUDENT") as never, res as never);

    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.enrollment.updateMany).toHaveBeenCalledWith({
      where: { enrollmentId: { in: ["expired-1"] }, status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED", paymentExpiresAt: null },
    });
    expect(prisma.enrollmentPackage.updateMany).toHaveBeenCalledWith({
      where: { enrollmentId: { in: ["expired-1"] }, status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED" },
    });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("rejects a direct enrollment with an unknown referral token", async () => {
    const res = response();

    await directEnroll(
      request("student-1", "STUDENT", "unknown-referral") as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "REFERRAL_INVALID" }),
    });
    expect(prisma.class.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an expired referral token", async () => {
    prisma.referral.findUnique.mockResolvedValue({
      token: "expired-referral",
      classId: "class-1",
      status: "ACTIVE",
      expiresAt: new Date(Date.now() - 60_000),
    });
    const res = response();

    await directEnroll(
      request("student-1", "STUDENT", "expired-referral") as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "REFERRAL_INVALID" }),
    });
    expect(prisma.class.findUnique).not.toHaveBeenCalled();
  });

  it("stores only an active referral belonging to the requested class", async () => {
    prisma.referral.findUnique.mockResolvedValue({
      token: "valid-referral",
      classId: "class-1",
      status: "ACTIVE",
      expiresAt: new Date(Date.now() + 60_000),
    });
    const res = response();

    await directEnroll(
      request("student-1", "STUDENT", "valid-referral") as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(prisma.enrollment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ referralToken: "valid-referral" }),
    });
  });
});
