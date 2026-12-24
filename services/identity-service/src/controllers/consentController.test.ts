import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_STATUS_GRANTED,
  GUARDIAN_CONSENT_TYPE,
} from "@tutor-advantage/shared-config";
import {
  getGuardianConsentStatus,
  submitGuardianConsent,
  submitUserConsent,
} from "./consentController";

const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  userConsent: { findFirst: vi.fn(), create: vi.fn() },
  guardianConsent: { create: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: "req-1",
    user: { userId: "student-1", role: "STUDENT" },
    body: {
      guardianName: "Parent One",
      guardianContact: "Mother",
      consentGiven: true,
    },
    ...overrides,
  };
}

describe("getGuardianConsentStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects requests without an authenticated userId", async () => {
    const res = response();

    await getGuardianConsentStatus({ user: undefined } as never, res as never);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "UNAUTHORIZED" }),
    });
    expect(prisma.userConsent.findFirst).not.toHaveBeenCalled();
  });

  it("returns hasConsent=true when a granted guardian consent record exists", async () => {
    prisma.userConsent.findFirst.mockResolvedValue({ userConsentId: "uc-1" });
    const res = response();

    await getGuardianConsentStatus(request() as never, res as never);

    expect(prisma.userConsent.findFirst).toHaveBeenCalledWith({
      where: {
        userId: "student-1",
        consentType: GUARDIAN_CONSENT_TYPE,
        status: CONSENT_STATUS_GRANTED,
      },
      select: { userConsentId: true },
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ hasConsent: true });
  });

  it("returns hasConsent=false when no granted guardian consent record exists", async () => {
    prisma.userConsent.findFirst.mockResolvedValue(null);
    const res = response();

    await getGuardianConsentStatus(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ hasConsent: false });
  });

  it("returns 500 when fetching guardian consent status fails", async () => {
    prisma.userConsent.findFirst.mockRejectedValue(new Error("db offline"));
    const res = response();

    await getGuardianConsentStatus(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
    });
  });
});

describe("submitGuardianConsent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("requires a date of birth before recording consent", async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: null,
    });
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "DATE_OF_BIRTH_REQUIRED" }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns the existing consent without creating duplicates", async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: new Date("2012-01-01T00:00:00.000Z"),
    });
    prisma.userConsent.findFirst.mockResolvedValue({
      userConsentId: "consent-1",
    });
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: "Consent already recorded",
      alreadyRecorded: true,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401 and requestId", async () => {
    const res = response();

    await submitGuardianConsent(request({ user: undefined }) as never, res as never);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "UNAUTHORIZED", requestId: "req-1" }),
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("rejects missing guardianName or non-boolean true consentGiven", async () => {
    for (const body of [
      { guardianName: "", guardianContact: "Mother", consentGiven: true },
      { guardianName: "Parent One", guardianContact: "Mother", consentGiven: false },
      { guardianName: "Parent One", guardianContact: "Mother", consentGiven: "true" },
    ]) {
      const res = response();

      await submitGuardianConsent(request({ body }) as never, res as never);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: expect.objectContaining({ code: "BAD_REQUEST", requestId: "req-1" }),
      });
    }
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("rejects guardian consent for adult students on the exact ICT 18th birthday boundary", async () => {
    vi.useFakeTimers();
    // 2026-07-02 00:00:00 ICT == 2026-07-01T17:00:00.000Z
    vi.setSystemTime(new Date("2026-07-01T17:00:00.000Z"));
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: new Date("2008-07-02T00:00:00.000Z"),
    });
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({
        code: "GUARDIAN_CONSENT_NOT_REQUIRED",
        requestId: "req-1",
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects guardian consent for non-STUDENT roles even if date of birth is under 18", async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: "TUTOR",
      dateOfBirth: new Date("2012-01-01T00:00:00.000Z"),
    });
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({
        code: "GUARDIAN_CONSENT_NOT_REQUIRED",
        requestId: "req-1",
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("records guardianConsent and PDPA userConsent atomically for an under-18 student in ICT", async () => {
    vi.useFakeTimers();
    // 1 second before 18th birthday in ICT: 2026-07-01 23:59:59 ICT == 2026-07-01T16:59:59.000Z
    vi.setSystemTime(new Date("2026-07-01T16:59:59.000Z"));
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: new Date("2008-07-02T00:00:00.000Z"),
    });
    prisma.userConsent.findFirst.mockResolvedValue(null);
    prisma.guardianConsent.create.mockResolvedValue({});
    prisma.userConsent.create.mockResolvedValue({});
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.guardianConsent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        studentUserId: "student-1",
        guardianName: "Parent One",
        relation: "Mother",
        consentedAt: expect.any(Date),
      }),
    });
    expect(prisma.userConsent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "student-1",
        consentType: GUARDIAN_CONSENT_TYPE,
        status: CONSENT_STATUS_GRANTED,
        effectiveAt: expect.any(Date),
      }),
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: "Consent recorded successfully",
      alreadyRecorded: false,
    });
  });

  it("falls back to 'Guardian' relation when guardianContact is omitted", async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: new Date("2012-05-10T00:00:00.000Z"),
    });
    prisma.userConsent.findFirst.mockResolvedValue(null);
    prisma.guardianConsent.create.mockResolvedValue({});
    prisma.userConsent.create.mockResolvedValue({});
    const res = response();

    await submitGuardianConsent(
      request({
        body: { guardianName: "Parent Two", consentGiven: true },
      }) as never,
      res as never,
    );

    expect(prisma.guardianConsent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        studentUserId: "student-1",
        guardianName: "Parent Two",
        relation: "Guardian",
      }),
    });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("returns 500 with error details when recording guardian consent fails", async () => {
    prisma.user.findUnique.mockResolvedValue({
      role: "STUDENT",
      dateOfBirth: new Date("2012-05-10T00:00:00.000Z"),
    });
    prisma.userConsent.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockRejectedValue(new Error("tx deadlock"));
    const res = response();

    await submitGuardianConsent(request() as never, res as never);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({
        code: "INTERNAL_SERVER_ERROR",
        details: "tx deadlock",
        requestId: "req-1",
      }),
    });
  });
});

describe("submitUserConsent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = response();

    await submitUserConsent(
      { user: undefined, body: { consentType: "TERMS_AND_PRIVACY" } } as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "UNAUTHORIZED" }),
    });
    expect(prisma.userConsent.create).not.toHaveBeenCalled();
  });

  it("rejects missing or non-TERMS_AND_PRIVACY consent types (cannot self-grant guardian consent)", async () => {
    for (const body of [{}, { consentType: GUARDIAN_CONSENT_TYPE }, { consentType: "MARKETING" }]) {
      const res = response();

      await submitUserConsent(
        { user: { userId: "student-1" }, body } as never,
        res as never,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: expect.objectContaining({ code: "BAD_REQUEST" }),
      });
    }
    expect(prisma.userConsent.create).not.toHaveBeenCalled();
  });

  it("records TERMS_AND_PRIVACY acceptance", async () => {
    prisma.userConsent.create.mockResolvedValue({ userConsentId: "uc-terms" });
    const res = response();

    await submitUserConsent(
      { user: { userId: "student-1" }, body: { consentType: "TERMS_AND_PRIVACY" } } as never,
      res as never,
    );

    expect(prisma.userConsent.create).toHaveBeenCalledWith({
      data: {
        userId: "student-1",
        consentType: "TERMS_AND_PRIVACY",
        status: "ACCEPTED",
        effectiveAt: expect.any(Date),
      },
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ message: "Consent recorded successfully" });
  });

  it("returns 500 when persisting user consent fails", async () => {
    prisma.userConsent.create.mockRejectedValue(new Error("write failed"));
    const res = response();

    await submitUserConsent(
      { user: { userId: "student-1" }, body: { consentType: "TERMS_AND_PRIVACY" } } as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
    });
  });
});
