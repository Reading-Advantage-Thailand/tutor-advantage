import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computePromptPayExpiresAt,
  confirmMockPayment,
  createPaymentIntent,
  fulfillPaymentIntentTx,
  getPaymentConfig,
  getPaymentHistory,
  getPaymentStatus,
  getPromptPayQrCode,
  handleWebhook,
  markPaymentIntentFailed,
} from "./paymentController";

const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  userConsent: { findFirst: vi.fn() },
  paymentIntent: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
  },
  paymentEvent: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  paymentReceipt: { upsert: vi.fn() },
  enrollment: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  enrollmentPackage: {
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  class: { update: vi.fn() },
  exception: { create: vi.fn() },
  fraudFlag: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  auditEvent: { create: vi.fn() },
  $transaction: vi.fn(),
}));

const omiseMock = vi.hoisted(() => {
  class OmiseApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
      public readonly code?: string,
    ) {
      super(message);
      this.name = "OmiseApiError";
    }
  }
  return {
    OmiseApiError,
    createOmiseCharge: vi.fn(),
    downloadOmiseDocumentAsDataUri: vi.fn(),
    findOmiseChargeByRef: vi.fn(),
    getOmisePublicKey: vi.fn(),
    isOmiseConfigured: vi.fn(),
    retrieveOmiseCharge: vi.fn(),
    retrieveOmiseToken: vi.fn(),
    retrieveOmiseDispute: vi.fn(),
    listOmiseDisputes: vi.fn(),
    listOmiseRefunds: vi.fn(),
    omiseRefId: (ref: unknown) =>
      typeof ref === "string" ? ref : (ref as { id?: string } | null)?.id ?? null,
  };
});

const fraudMock = vi.hoisted(() => ({
  checkCardPaymentRisk: vi.fn(),
  recordCardChargeSignals: vi.fn(),
  flagDispute: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));
vi.mock("../services/omiseService", () => omiseMock);
vi.mock("../services/fraudRules", () => fraudMock);

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
}

function makeIntent(overrides: Record<string, unknown> = {}) {
  return {
    paymentIntentId: "pi-1",
    enrollmentId: "enr-1",
    enrollmentPackageId: null,
    studentUserId: "student-1",
    amountMinor: 250_000n,
    refundedAmountMinor: 0n,
    currency: "THB",
    method: "promptpay",
    status: "PENDING",
    idempotencyKey: null,
    providerRef: "chrg_1",
    paidAt: null,
    createdAt: new Date("2026-08-13T00:00:00.000Z"),
    updatedAt: new Date("2026-08-13T00:00:00.000Z"),
    ...overrides,
  };
}

function makeEnrollment(overrides: Record<string, unknown> = {}) {
  return {
    enrollmentId: "enr-1",
    studentUserId: "student-1",
    status: "PENDING_PAYMENT",
    class: {
      tutorUserId: "tutor-1",
      packagePriceMinor: 250_000n,
      book: { bookCode: "L1-B1" },
    },
    ...overrides,
  };
}

describe("createPaymentIntent security, ownership, and satang invariants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    omiseMock.isOmiseConfigured.mockReturnValue(true);
    fraudMock.checkCardPaymentRisk.mockResolvedValue(null);
    fraudMock.recordCardChargeSignals.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects missing auth, missing fields, non-integer satang, price mismatch, and zero/negative amounts", async () => {
    // 401 unauthenticated
    let res = response();
    await createPaymentIntent({ id: "r1", body: {}, headers: {} } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(401);

    // 400 missing enrollmentId or non-number amountSatang
    res = response();
    await createPaymentIntent(
      { id: "r2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: "250000" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);

    // 404 enrollment not found
    prisma.enrollment.findUnique.mockResolvedValueOnce(null);
    res = response();
    await createPaymentIntent(
      { id: "r3", user: { userId: "student-1" }, body: { enrollmentId: "missing", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(404);

    // 403 foreign enrollment ownership
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment({ studentUserId: "other-student" }));
    res = response();
    await createPaymentIntent(
      { id: "r4", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(403);

    // 400 non-PENDING_PAYMENT enrollment
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment({ status: "ACTIVE" }));
    res = response();
    await createPaymentIntent(
      { id: "r5", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INVALID_STATUS" }),
    });

    // 400 fractional satang rejected
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
    res = response();
    await createPaymentIntent(
      { id: "r6", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000.5 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INVALID_AMOUNT" }),
    });

    // 400 mismatched package price rejected
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
    res = response();
    await createPaymentIntent(
      { id: "r7", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 100000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INVALID_AMOUNT" }),
    });

    // 400 amountSatang <= 0 rejected even if packagePriceMinor is 0n
    prisma.enrollment.findUnique.mockResolvedValueOnce(
      makeEnrollment({ class: { tutorUserId: "tutor-1", packagePriceMinor: 0n, book: { bookCode: "L1-B1" } } }),
    );
    prisma.user.findUnique
      .mockResolvedValueOnce({ dateOfBirth: new Date("2000-01-01T00:00:00.000Z") })
      .mockResolvedValueOnce({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" });
    res = response();
    await createPaymentIntent(
      { id: "r8", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 0 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "INVALID_AMOUNT" }),
    });

    expect(omiseMock.createOmiseCharge).not.toHaveBeenCalled();
  });

  it("enforces enrollmentPackage ownership, status, gateway config, method, card token, and idempotency key type", async () => {
    // Package not found -> 404
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
    prisma.enrollmentPackage.findUnique.mockResolvedValueOnce(null);
    let res = response();
    await createPaymentIntent(
      { id: "p1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", enrollmentPackageId: "pkg-missing", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(404);

    // Package belongs to another student -> 403
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
    prisma.enrollmentPackage.findUnique.mockResolvedValueOnce({
      enrollmentPackageId: "pkg-1",
      enrollmentId: "enr-1",
      studentUserId: "other-student",
      status: "PENDING_PAYMENT",
      classBookCycle: { packagePriceMinor: 250_000n, book: { bookCode: "L1-B1" } },
    });
    res = response();
    await createPaymentIntent(
      { id: "p2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", enrollmentPackageId: "pkg-1", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(403);

    // Package not PENDING_PAYMENT -> 400
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
    prisma.enrollmentPackage.findUnique.mockResolvedValueOnce({
      enrollmentPackageId: "pkg-1",
      enrollmentId: "enr-1",
      studentUserId: "student-1",
      status: "ACTIVE",
      classBookCycle: { packagePriceMinor: 250_000n, book: { bookCode: "L1-B1" } },
    });
    res = response();
    await createPaymentIntent(
      { id: "p3", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", enrollmentPackageId: "pkg-1", amountSatang: 250000 }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);

    // Invalid method -> 400
    const setupAdultApproved = () => {
      prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
      prisma.user.findUnique
        .mockResolvedValueOnce({ dateOfBirth: new Date("2000-01-01T00:00:00.000Z") })
        .mockResolvedValueOnce({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" });
    };

    setupAdultApproved();
    res = response();
    await createPaymentIntent(
      { id: "p4", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "bank_wire" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "INVALID_METHOD" }) });

    // Omise not configured -> 503
    setupAdultApproved();
    omiseMock.isOmiseConfigured.mockReturnValueOnce(false);
    res = response();
    await createPaymentIntent(
      { id: "p5", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(503);

    // Card method without omiseToken -> 400
    setupAdultApproved();
    res = response();
    await createPaymentIntent(
      { id: "p6", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "card" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "OMISE_TOKEN_REQUIRED" }) });

    // Non-string idempotency key header -> 400
    setupAdultApproved();
    res = response();
    await createPaymentIntent(
      { id: "p7", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: { "idempotency-key": ["k1", "k2"] } } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "INVALID_IDEMPOTENCY_KEY" }) });
  });

  it("returns matching idempotency intent, blocks cross-method conflict, and enforces card fraud refusal", async () => {
    const setupAdultApproved = () => {
      prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
      prisma.user.findUnique
        .mockResolvedValueOnce({ dateOfBirth: new Date("2000-01-01T00:00:00.000Z") })
        .mockResolvedValueOnce({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" });
    };

    // Matching idempotency key -> 200 without creating a second charge
    setupAdultApproved();
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(
      makeIntent({ idempotencyKey: "idem-1", providerRef: "chrg_idem" }),
    );
    omiseMock.retrieveOmiseCharge.mockResolvedValueOnce({
      id: "chrg_idem",
      status: "pending",
      paid: false,
      source: { scannable_code: { image: { download_uri: "https://omise.test/qr" } } },
    });
    let res = response();
    await createPaymentIntent(
      { id: "i1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: { "x-idempotency-key": "idem-1" } } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(omiseMock.createOmiseCharge).not.toHaveBeenCalled();

    // Pending intent with another method -> 409 PAYMENT_IN_PROGRESS
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(makeIntent({ status: "PENDING", method: "card" }));
    res = response();
    await createPaymentIntent(
      { id: "i2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "PAYMENT_IN_PROGRESS" }) });

    // Card risk refusal -> 403 CARD_NOT_ACCEPTED before calling createOmiseCharge
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    omiseMock.retrieveOmiseToken.mockResolvedValueOnce({ card: { fingerprint: "fp_blocked" } });
    fraudMock.checkCardPaymentRisk.mockResolvedValueOnce({
      status: 403,
      code: "CARD_NOT_ACCEPTED",
      message: "This card cannot be used. Please pay with PromptPay.",
    });
    res = response();
    await createPaymentIntent(
      { id: "i3", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "card", omiseToken: "tok_bad" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "CARD_NOT_ACCEPTED" }) });
    expect(omiseMock.createOmiseCharge).not.toHaveBeenCalled();
  });

  it("reconciles a prior FAILED intent before creating a new charge and creates a 201 card charge when safe", async () => {
    const setupAdultApproved = () => {
      prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment());
      prisma.user.findUnique
        .mockResolvedValueOnce({ dateOfBirth: new Date("2000-01-01T00:00:00.000Z") })
        .mockResolvedValueOnce({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" });
    };

    // Reconcile error -> 409 PAYMENT_IN_PROGRESS
    setupAdultApproved();
    prisma.paymentIntent.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeIntent({ status: "FAILED", providerRef: "chrg_old" }));
    omiseMock.retrieveOmiseCharge.mockRejectedValueOnce(new Error("timeout"));
    let res = response();
    await createPaymentIntent(
      { id: "f1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(409);

    // Non-terminal failed charge -> 409 PAYMENT_IN_PROGRESS
    setupAdultApproved();
    prisma.paymentIntent.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeIntent({ status: "FAILED", providerRef: "chrg_old" }));
    omiseMock.retrieveOmiseCharge.mockResolvedValueOnce({ id: "chrg_old", status: "pending", paid: false });
    res = response();
    await createPaymentIntent(
      { id: "f2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(409);

    // Happy path: card charge succeeds immediately -> 201, fulfills intent, records card signals & returnUri
    setupAdultApproved();
    prisma.paymentIntent.findFirst
      .mockResolvedValueOnce(null) // no pending/paid
      .mockResolvedValueOnce(null) // no failed
      .mockResolvedValueOnce(null); // no duplicate success in fulfillPaymentIntentTx
    omiseMock.retrieveOmiseToken.mockRejectedValueOnce(new Error("token lookup failed"));
    const createdIntent = makeIntent({ method: "card", providerRef: null });
    const updatedIntent = makeIntent({ method: "card", providerRef: "chrg_new" });
    const paidIntent = makeIntent({ method: "card", providerRef: "chrg_new", status: "SUCCESS", paidAt: new Date() });
    prisma.paymentIntent.create.mockResolvedValueOnce(createdIntent);
    omiseMock.createOmiseCharge.mockResolvedValueOnce({
      id: "chrg_new",
      status: "successful",
      paid: true,
      card: { fingerprint: "fp_clean" },
      authorize_uri: "https://omise.test/3ds",
    });
    prisma.paymentIntent.update.mockResolvedValueOnce(updatedIntent).mockResolvedValueOnce(paidIntent);
    prisma.paymentEvent.create.mockResolvedValueOnce({});
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(updatedIntent);
    prisma.enrollment.findUnique.mockResolvedValueOnce({
      status: "PENDING_PAYMENT",
      classId: "class-1",
      class: { tutorUserId: "tutor-1" },
    });
    prisma.enrollment.update.mockResolvedValueOnce({});
    prisma.enrollmentPackage.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.paymentReceipt.upsert.mockResolvedValueOnce({});

    res = response();
    await createPaymentIntent(
      {
        id: "f3",
        user: { userId: "student-1" },
        body: {
          enrollmentId: "enr-1",
          amountSatang: 250000,
          method: "card",
          omiseToken: "tok_ok",
          returnUri: "https://student.example.test/checkout",
        },
        headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
      } as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(201);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 250000,
        currency: "THB",
        method: "card",
        cardToken: "tok_ok",
        ip: "203.0.113.5",
        returnUri: "https://student.example.test/checkout?paymentIntentId=pi-1&paymentReturn=omise",
      }),
    );
    expect(fraudMock.recordCardChargeSignals).toHaveBeenCalledOnce();
    expect(prisma.paymentReceipt.upsert).toHaveBeenCalledOnce();

    // P2002 race returns 409 PAYMENT_IN_PROGRESS
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    prisma.paymentIntent.create.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }));
    res = response();
    await createPaymentIntent(
      { id: "f4", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(409);
  });
});

describe("payment config, status, QR, mock guard, history, and webhook security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns Omise public configuration", async () => {
    omiseMock.getOmisePublicKey.mockReturnValue("pkey_test_123");
    omiseMock.isOmiseConfigured.mockReturnValue(true);
    const res = response();

    await getPaymentConfig({} as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      provider: "omise",
      publicKey: "pkey_test_123",
      configured: true,
    });
  });

  it("enforces ownership on getPaymentStatus and cancels enrollment on expired PromptPay charge", async () => {
    // 401, 404, 403
    let res = response();
    await getPaymentStatus({ params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(401);

    prisma.paymentIntent.findUnique.mockResolvedValueOnce(null);
    res = response();
    await getPaymentStatus({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(404);

    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent({ studentUserId: "other" }));
    res = response();
    await getPaymentStatus({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(403);

    // PENDING -> FAILED when Omise reports expired
    const pendingIntent = makeIntent({ status: "PENDING" });
    const failedIntent = makeIntent({ status: "FAILED" });
    prisma.paymentIntent.findUnique
      .mockResolvedValueOnce(pendingIntent) // getPaymentStatus
      .mockResolvedValueOnce(pendingIntent) // markPaymentIntentFailed
      .mockResolvedValueOnce(failedIntent); // after updateMany
    omiseMock.retrieveOmiseCharge.mockResolvedValue({ id: "chrg_1", status: "expired", paid: false });
    prisma.paymentIntent.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.enrollment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.enrollment.findUnique.mockResolvedValueOnce({ classId: "class-1", class: { enrolledCount: 3 } });
    prisma.class.update.mockResolvedValueOnce({});

    res = response();
    await getPaymentStatus({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(prisma.class.update).toHaveBeenCalledWith({
      where: { classId: "class-1" },
      data: { enrolledCount: 2 },
    });
  });

  it("validates getPromptPayQrCode ownership, readiness, and downloads data URI", async () => {
    // 401
    let res = response();
    await getPromptPayQrCode({ params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(401);

    // 403 foreign student
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent({ studentUserId: "other" }));
    res = response();
    await getPromptPayQrCode({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(403);

    // 400 QR_NOT_READY when providerRef absent
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent({ providerRef: null }));
    res = response();
    await getPromptPayQrCode({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "QR_NOT_READY" }) });

    // 404 QR_NOT_FOUND when Omise has no download_uri
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent());
    omiseMock.retrieveOmiseCharge.mockResolvedValueOnce({ id: "chrg_1", status: "pending", source: {} });
    res = response();
    await getPromptPayQrCode({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(404);

    // 200 happy path
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent());
    omiseMock.retrieveOmiseCharge.mockResolvedValueOnce({
      id: "chrg_1",
      status: "pending",
      source: { scannable_code: { image: { download_uri: "https://api.omise.co/charges/chrg_1/documents/doc_1" } } },
    });
    omiseMock.downloadOmiseDocumentAsDataUri.mockResolvedValueOnce("data:image/svg+xml;base64,abc");
    res = response();
    await getPromptPayQrCode({ user: { userId: "student-1" }, params: { paymentIntentId: "pi-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      paymentIntentId: "pi-1",
      chargeId: "chrg_1",
      dataUri: "data:image/svg+xml;base64,abc",
    });
  });

  it("blocks confirmMockPayment unconditionally in production and enforces ownership in non-production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    let res = response();
    await confirmMockPayment(
      { id: "m1", user: { userId: "student-1" }, body: { paymentIntentId: "pi-1" } } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: expect.objectContaining({ code: "MOCK_PAYMENT_DISABLED" }) });

    vi.stubEnv("NODE_ENV", "test");
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent({ studentUserId: "other-student" }));
    res = response();
    await confirmMockPayment(
      { id: "m2", user: { userId: "student-1" }, body: { paymentIntentId: "pi-1" } } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("returns BigInt-serialized payment history with receipts and enrollment info", async () => {
    // 401
    let res = response();
    await getPaymentHistory({ id: "h1" } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(401);

    // empty history
    prisma.paymentIntent.findMany.mockResolvedValueOnce([]);
    res = response();
    await getPaymentHistory({ id: "h2", user: { userId: "student-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ payments: [] });

    // populated history
    prisma.paymentIntent.findMany.mockResolvedValueOnce([
      {
        ...makeIntent({ status: "SUCCESS", amountMinor: 300_000n }),
        receipt: {
          receiptNumber: "RCT-20260813-pi-1",
          grossAmountMinor: 300_000n,
          vatAmountMinor: 0n,
          netAmountMinor: 300_000n,
          status: "ISSUED",
          issuedAt: new Date("2026-08-13T00:00:00.000Z"),
        },
      },
    ]);
    prisma.enrollment.findMany.mockResolvedValueOnce([
      {
        enrollmentId: "enr-1",
        status: "ACTIVE",
        class: {
          classId: "class-1",
          title: "Phonics Level 1",
          book: { title: "Book 1", bookCode: "L1-B1" },
        },
      },
    ]);
    res = response();
    await getPaymentHistory({ id: "h3", user: { userId: "student-1" } } as never, res as never);
    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.payments[0]).toMatchObject({
      amountMinor: 300000,
      receipt: expect.objectContaining({ receiptNumber: "RCT-20260813-pi-1", netAmountMinor: 300000 }),
      enrollment: expect.objectContaining({ enrollmentId: "enr-1" }),
    });
    expect(() => JSON.stringify(payload)).not.toThrow();
  });

  it("enforces timing-safe HMAC verification, replay idempotency, and unmapped event ack in handleWebhook", async () => {
    const secret = "c2VjcmV0";
    const timestamp = "1723952000";
    vi.stubEnv("OMISE_WEBHOOK_SECRET", secret);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_ROUTES", "false");

    const payload = {
      id: "evnt_1",
      key: "charge.complete",
      data: { id: "chrg_1", status: "successful" },
    };
    const rawBody = JSON.stringify(payload);
    const validSig = crypto
      .createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    // Missing/bad signature -> 401
    let res = response();
    await handleWebhook(
      { body: payload, rawBody, headers: { "omise-signature": "sha256=deadbeef", "omise-signature-timestamp": timestamp } } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(401);

    // Replay event -> 200 ignored without mutating paymentIntent
    prisma.paymentEvent.findUnique.mockResolvedValueOnce({ paymentEventId: "pe-existing" });
    res = response();
    await handleWebhook(
      {
        body: payload,
        rawBody,
        headers: {
          "x-omise-signature": `sha256=${"0".repeat(64)}, sha256=${validSig}`,
          "omise-signature-timestamp": timestamp,
        },
      } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("Webhook replay ignored");

    // Unmapped intent (no metadata.paymentIntentId) -> records event and acks 200
    prisma.paymentEvent.findUnique.mockResolvedValueOnce(null);
    prisma.paymentEvent.create.mockResolvedValueOnce({});
    res = response();
    await handleWebhook(
      {
        body: payload,
        rawBody,
        headers: { "omise-signature": `sha256=${validSig}`, "omise-signature-timestamp": timestamp },
      } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("Event recorded without intent mapping");
  });

  it("protects settled negative statuses and deduplicates concurrent successes in fulfillPaymentIntentTx & markPaymentIntentFailed", async () => {
    // Missing intent throws
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(null);
    await expect(fulfillPaymentIntentTx(prisma as never, "missing", "chrg_1")).rejects.toThrow(
      "PAYMENT_INTENT_NOT_FOUND",
    );

    // Never re-activate REFUNDED / CHARGEBACKED / DISPUTED
    for (const status of ["REFUNDED", "CHARGEBACKED", "DISPUTED"]) {
      const settled = makeIntent({ status });
      prisma.paymentIntent.findUnique.mockResolvedValueOnce(settled);
      await expect(fulfillPaymentIntentTx(prisma as never, "pi-1", "chrg_1")).resolves.toBe(settled);
    }
    expect(prisma.paymentIntent.update).not.toHaveBeenCalled();

    // Duplicate success for same enrollment flags second intent DUPLICATE_REFUND_REQUIRED and logs an exception
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(makeIntent({ paymentIntentId: "pi-dup", status: "PENDING" }));
    prisma.enrollment.findUnique.mockResolvedValueOnce({ status: "ACTIVE", classId: "class-1", class: { tutorUserId: "tutor-1" } });
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(makeIntent({ paymentIntentId: "pi-orig", status: "SUCCESS" }));
    prisma.paymentIntent.update.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-dup", status: "DUPLICATE_REFUND_REQUIRED", providerRef: "chrg_dup" }),
    );
    prisma.user.findUnique.mockResolvedValueOnce({ displayName: "Student One", email: "s1@example.test" });
    prisma.exception.create.mockResolvedValueOnce({ exceptionId: "exc-1" });
    const dupResult = await fulfillPaymentIntentTx(prisma as never, "pi-dup", "chrg_dup");
    expect(dupResult.status).toBe("DUPLICATE_REFUND_REQUIRED");
    expect(prisma.exception.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "DUPLICATE_PAYMENT_REFUND_REQUIRED",
        status: "UNRESOLVED",
        studentUserId: "student-1",
        classId: "class-1",
        amountMinor: 250_000n,
      }),
    });

    // Package fulfillment activates enrollmentPackage directly
    const pkgIntent = makeIntent({ enrollmentPackageId: "pkg-1", status: "PENDING" });
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(pkgIntent);
    prisma.enrollment.findUnique.mockResolvedValueOnce({ status: "ACTIVE", classId: "c1", class: { tutorUserId: "tutor-1" } });
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null);
    prisma.paymentIntent.update.mockResolvedValueOnce({ ...pkgIntent, status: "SUCCESS" });
    prisma.enrollmentPackage.update.mockResolvedValueOnce({});
    prisma.paymentReceipt.upsert.mockResolvedValueOnce({});
    await fulfillPaymentIntentTx(prisma as never, "pi-1", "chrg_pkg");
    expect(prisma.enrollmentPackage.update).toHaveBeenCalledWith({
      where: { enrollmentPackageId: "pkg-1" },
      data: { status: "ACTIVE", paymentTransactionId: "chrg_pkg" },
    });

    // markPaymentIntentFailed cancels enrollmentPackage when package-scoped
    const failedPkg = makeIntent({ enrollmentPackageId: "pkg-1", status: "FAILED" });
    prisma.paymentIntent.findUnique
      .mockResolvedValueOnce(pkgIntent)
      .mockResolvedValueOnce(failedPkg);
    prisma.paymentIntent.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.enrollmentPackage.updateMany.mockResolvedValueOnce({ count: 1 });
    await markPaymentIntentFailed("pi-1", "chrg_fail");
    expect(prisma.enrollmentPackage.updateMany).toHaveBeenCalledWith({
      where: { enrollmentPackageId: "pkg-1", status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED" },
    });
  });
});

describe("payment retry idempotency, PromptPay expiry, and duplicate refund visibility (#149)", () => {
  const setupAdultApproved = (enrollmentOverrides: Record<string, unknown> = {}) => {
    prisma.enrollment.findUnique.mockResolvedValueOnce(makeEnrollment(enrollmentOverrides));
    prisma.user.findUnique
      .mockResolvedValueOnce({ dateOfBirth: new Date("2000-01-01T00:00:00.000Z") })
      .mockResolvedValueOnce({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    omiseMock.isOmiseConfigured.mockReturnValue(true);
    fraudMock.checkCardPaymentRisk.mockResolvedValue(null);
    fraudMock.recordCardChargeSignals.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
  });

  it("recovers a lost createOmiseCharge response on retry without creating a second charge", async () => {
    const pendingWithoutRef = makeIntent({ paymentIntentId: "pi-lost", providerRef: null, status: "PENDING" });

    // Attempt 1: intent saved, createOmiseCharge times out (response lost), immediate lookup also fails
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    prisma.paymentIntent.create.mockResolvedValueOnce(pendingWithoutRef);
    omiseMock.createOmiseCharge.mockRejectedValueOnce(new Error("socket hang up"));
    omiseMock.findOmiseChargeByRef.mockRejectedValueOnce(new Error("temporary timeout"));

    const res1 = response();
    await createPaymentIntent(
      { id: "lost-1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res1 as never,
    );
    expect(res1.status).toHaveBeenCalledWith(500);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledTimes(1);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledWith(
      expect.objectContaining({ refId: "pi-lost" }),
    );

    // Attempt 2 (retry): finds pending intent without providerRef, looks up charge on Omise, persists providerRef, returns 200
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(pendingWithoutRef);
    const recoveredCharge = {
      id: "chrg_created_on_attempt_1",
      status: "pending",
      paid: false,
      ref_id: "pi-lost",
      metadata: { paymentIntentId: "pi-lost" },
    };
    omiseMock.findOmiseChargeByRef.mockResolvedValueOnce(recoveredCharge);
    prisma.paymentIntent.update.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-lost", providerRef: "chrg_created_on_attempt_1", status: "PENDING" }),
    );
    prisma.paymentEvent.create.mockResolvedValueOnce({});

    const res2 = response();
    await createPaymentIntent(
      { id: "lost-2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res2 as never,
    );
    expect(res2.status).toHaveBeenCalledWith(200);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledTimes(1);
    expect(prisma.paymentIntent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paymentIntentId: "pi-lost" },
        data: expect.objectContaining({ providerRef: "chrg_created_on_attempt_1" }),
      }),
    );
  });

  it("recovers after a failed DB save of providerRef without creating a second charge", async () => {
    const pendingWithoutRef = makeIntent({ paymentIntentId: "pi-save-fail", providerRef: null, status: "PENDING" });

    // Attempt 1: Omise creates charge, then prisma.paymentIntent.update fails
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    prisma.paymentIntent.create.mockResolvedValueOnce(pendingWithoutRef);
    omiseMock.createOmiseCharge.mockResolvedValueOnce({
      id: "chrg_save_fail",
      status: "pending",
      paid: false,
      ref_id: "pi-save-fail",
    });
    prisma.paymentIntent.update.mockRejectedValueOnce(new Error("db connection lost"));

    const res1 = response();
    await createPaymentIntent(
      { id: "sf-1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res1 as never,
    );
    expect(res1.status).toHaveBeenCalledWith(500);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledTimes(1);

    // Attempt 2 (retry): finds existing pending intent without providerRef, recovers chrg_save_fail, no second charge
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(pendingWithoutRef);
    omiseMock.findOmiseChargeByRef.mockResolvedValueOnce({
      id: "chrg_save_fail",
      status: "pending",
      paid: false,
      ref_id: "pi-save-fail",
    });
    prisma.paymentIntent.update.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-save-fail", providerRef: "chrg_save_fail", status: "PENDING" }),
    );
    prisma.paymentEvent.create.mockResolvedValueOnce({});

    const res2 = response();
    await createPaymentIntent(
      { id: "sf-2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res2 as never,
    );
    expect(res2.status).toHaveBeenCalledWith(200);
    expect(omiseMock.createOmiseCharge).toHaveBeenCalledTimes(1);
  });

  it("blocks a simultaneous request when an existing PENDING intent has no providerRef yet", async () => {
    const inFlightIntent = makeIntent({ paymentIntentId: "pi-inflight", providerRef: null, status: "PENDING" });
    setupAdultApproved();
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(inFlightIntent);
    omiseMock.findOmiseChargeByRef.mockResolvedValueOnce(null);

    const res = response();
    await createPaymentIntent(
      { id: "sim-2", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      res as never,
    );
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "PAYMENT_IN_PROGRESS" }),
    });
    expect(omiseMock.createOmiseCharge).not.toHaveBeenCalled();
  });

  it("expires PromptPay QR codes strictly before the enrollment hold ends and rejects expired holds", async () => {
    const now = new Date("2026-12-30T10:00:00.000Z");
    const holdEnds = new Date("2026-12-30T10:30:00.000Z");
    const qrExpiry = computePromptPayExpiresAt(holdEnds, now);
    expect(qrExpiry).not.toBeNull();
    expect(qrExpiry!.getTime()).toBeLessThan(holdEnds.getTime());
    expect(qrExpiry!.getTime()).toBeGreaterThan(now.getTime());

    // Expired or nearly expired hold (< 1 min remaining) -> null
    expect(computePromptPayExpiresAt(new Date("2026-12-30T10:00:30.000Z"), now)).toBeNull();
    expect(computePromptPayExpiresAt(new Date("2026-12-30T09:59:00.000Z"), now)).toBeNull();

    // Expired hold rejected with 400 ENROLLMENT_HOLD_EXPIRED before calling Omise
    setupAdultApproved({ paymentExpiresAt: new Date(Date.now() - 60_000) });
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const expiredRes = response();
    await createPaymentIntent(
      { id: "exp-1", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      expiredRes as never,
    );
    expect(expiredRes.status).toHaveBeenCalledWith(400);
    expect(expiredRes.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "ENROLLMENT_HOLD_EXPIRED" }),
    });
    expect(omiseMock.createOmiseCharge).not.toHaveBeenCalled();

    // Active hold sends expiresAt strictly earlier than paymentExpiresAt
    const futureHold = new Date(Date.now() + 20 * 60 * 1000);
    setupAdultApproved({ paymentExpiresAt: futureHold });
    prisma.paymentIntent.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    prisma.paymentIntent.create.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-pp", providerRef: null }),
    );
    omiseMock.createOmiseCharge.mockResolvedValueOnce({ id: "chrg_pp", status: "pending", paid: false });
    prisma.paymentIntent.update.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-pp", providerRef: "chrg_pp" }),
    );
    prisma.paymentEvent.create.mockResolvedValueOnce({});

    const okRes = response();
    await createPaymentIntent(
      { id: "pp-ok", user: { userId: "student-1" }, body: { enrollmentId: "enr-1", amountSatang: 250000, method: "promptpay" }, headers: {} } as never,
      okRes as never,
    );
    expect(okRes.status).toHaveBeenCalledWith(201);
    const chargeArg = omiseMock.createOmiseCharge.mock.calls[0][0] as { expiresAt?: Date; refId?: string };
    expect(chargeArg.refId).toBe("pi-pp");
    expect(chargeArg.expiresAt).toBeInstanceOf(Date);
    expect(chargeArg.expiresAt!.getTime()).toBeLessThan(futureHold.getTime());
  });

  it("flags a second successful payment across re-enrolled rows for the same class as DUPLICATE_REFUND_REQUIRED", async () => {
    prisma.paymentIntent.findUnique.mockResolvedValueOnce(
      makeIntent({ paymentIntentId: "pi-second-enr", enrollmentId: "enr-2", status: "PENDING" }),
    );
    prisma.enrollment.findUnique.mockResolvedValueOnce({
      status: "CANCELLED",
      classId: "class-1",
      class: { tutorUserId: "tutor-1" },
    });
    prisma.paymentIntent.findFirst
      .mockResolvedValueOnce(null) // no duplicate on enr-2
      .mockResolvedValueOnce(
        makeIntent({ paymentIntentId: "pi-first-enr", enrollmentId: "enr-1", status: "SUCCESS" }),
      ); // duplicate on sibling enrollment enr-1 in same class
    prisma.enrollment.findMany.mockResolvedValueOnce([{ enrollmentId: "enr-1" }]);
    prisma.paymentIntent.update.mockResolvedValueOnce(
      makeIntent({
        paymentIntentId: "pi-second-enr",
        enrollmentId: "enr-2",
        status: "DUPLICATE_REFUND_REQUIRED",
        providerRef: "chrg_second",
      }),
    );
    prisma.user.findUnique.mockResolvedValueOnce({ displayName: "Student One", email: "s1@example.test" });
    prisma.exception.create.mockResolvedValueOnce({ exceptionId: "exc-2" });

    const result = await fulfillPaymentIntentTx(prisma as never, "pi-second-enr", "chrg_second");
    expect(result.status).toBe("DUPLICATE_REFUND_REQUIRED");
    expect(prisma.exception.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "DUPLICATE_PAYMENT_REFUND_REQUIRED",
        status: "UNRESOLVED",
        classId: "class-1",
      }),
    });
    expect(prisma.enrollment.update).not.toHaveBeenCalled();
  });
});

