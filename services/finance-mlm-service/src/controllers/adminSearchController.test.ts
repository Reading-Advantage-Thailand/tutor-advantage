import path from "node:path";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  createOpenApiMiddleware,
  getJwtSecret,
  openApiValidationErrorHandler,
} from "@tutor-advantage/shared-config";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  paymentIntent: { findMany: vi.fn() },
  settlementRun: { findMany: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  class: { findMany: vi.fn() },
  supportTicket: { findMany: vi.fn() },
}));

vi.mock("@tutor-advantage/database", () => ({ prisma: prismaMock }));

import { authMiddleware, requireRoles } from "../middlewares/authMiddleware";
import {
  parseAdminSearchQuery,
  searchAdminEntities,
} from "./adminSearchController";

const PAYMENT_ID = "11111111-2222-4333-8444-555555555555";
const SETTLEMENT_ID = "22222222-3333-4444-8555-666666666666";
const USER_ID = "33333333-4444-4555-8666-777777777777";
const CLASS_ID = "44444444-5555-4666-8777-888888888888";
const TUTOR_ID = "55555555-6666-4777-8888-999999999999";
const TICKET_ID = "66666666-7777-4888-8999-aaaaaaaaaaaa";

const SPEC_PATH = path.resolve(
  __dirname,
  "../../../../packages/contracts/openapi/finance-mlm.v1.yaml",
);

function createSearchApp() {
  const app = express();
  app.use((req, _res, next) => {
    (req as { id?: string }).id = "req-search-test";
    next();
  });
  app.use(createOpenApiMiddleware(SPEC_PATH));
  app.get(
    "/v1/admin/search",
    authMiddleware,
    requireRoles("ADMIN", "FINANCE_CHECKER"),
    searchAdminEntities,
  );
  app.use(openApiValidationErrorHandler);
  return app;
}

function bearerFor(userId: string) {
  const token = jwt.sign({ userId }, getJwtSecret(), { algorithm: "HS256" });
  return `Bearer ${token}`;
}

function mockUserRole(userId: string, role: string, isActive = true) {
  prismaMock.user.findUnique.mockResolvedValue({ userId, role, isActive });
}

function createDirectResponse() {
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

describe("parseAdminSearchQuery", () => {
  it("trims q and defaults limit to 5", () => {
    expect(parseAdminSearchQuery({ q: "  chrg_123  " })).toEqual({
      ok: true,
      q: "chrg_123",
      limit: 5,
    });
  });

  it("accepts boundary q lengths (2 and 100) and boundary limits (1 and 10)", () => {
    expect(parseAdminSearchQuery({ q: "ab", limit: "1" })).toEqual({
      ok: true,
      q: "ab",
      limit: 1,
    });
    expect(parseAdminSearchQuery({ q: "x".repeat(100), limit: 10 })).toEqual({
      ok: true,
      q: "x".repeat(100),
      limit: 10,
    });
  });

  it.each([
    [{}, "q"],
    [{ q: "" }, "q"],
    [{ q: "a" }, "q"],
    [{ q: "   " }, "q"],
    [{ q: " a " }, "q"],
    [{ q: "x".repeat(101) }, "q"],
    [{ q: ["ab", "cd"] }, "q"],
    [{ q: "ab", limit: "0" }, "limit"],
    [{ q: "ab", limit: "-1" }, "limit"],
    [{ q: "ab", limit: "11" }, "limit"],
    [{ q: "ab", limit: "1.5" }, "limit"],
    [{ q: "ab", limit: "abc" }, "limit"],
    [{ q: "ab", limit: 0 }, "limit"],
    [{ q: "ab", limit: 11 }, "limit"],
  ])("rejects invalid query %o on field %s", (input, field) => {
    const parsed = parseAdminSearchQuery(input as Record<string, unknown>);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.field).toBe(field);
  });
});

describe("GET /v1/admin/search (RBAC, query validation, UUID/text/ticket, PII safety)", () => {
  const app = createSearchApp();

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.paymentIntent.findMany.mockResolvedValue([
      {
        paymentIntentId: PAYMENT_ID,
        providerRef: "chrg_test_9911",
        status: "SUCCESS",
        method: "PROMPTPAY",
        amountMinor: 350000n,
        paidAt: new Date("2026-10-01T10:00:00.000Z"),
        createdAt: new Date("2026-10-01T09:58:00.000Z"),
        // Simulate accidental extra PII fields that MUST never appear in response:
        studentUserId: "secret-student-id",
        cardFingerprint: "fp_secret_123",
        idempotencyKey: "idem_secret_123",
      },
    ]);
    prismaMock.settlementRun.findMany.mockResolvedValue([
      {
        settlementRunId: SETTLEMENT_ID,
        periodMonth: "2026-09",
        status: "SUBMITTED",
        createdAt: new Date("2026-10-01T02:00:00.000Z"),
        previewPayload: { secretInternalBreakdown: true },
      },
    ]);
    prismaMock.user.findMany.mockResolvedValue([
      {
        userId: USER_ID,
        displayName: "Somchai Tutor",
        email: "somchai@example.com",
        role: "TUTOR",
        isActive: true,
        // Simulate sensitive PII columns that MUST never be selected or returned:
        settings: { nationalId: "1100100100100", bankAccountNumber: "123-4-56789-0" },
        phoneNumber: "0812345678",
        passportNumberEnc: "enc_secret_xyz",
        idCardImageUrl: "gs://private/id.jpg",
        bankBookImageUrl: "gs://private/bank.jpg",
        workPermitImageUrl: "gs://private/wp.jpg",
      },
    ]);
    prismaMock.class.findMany.mockResolvedValue([
      {
        classId: CLASS_ID,
        title: "Reading Club A1",
        status: "ACTIVE",
        tutorUserId: TUTOR_ID,
        meetingUrl: "https://private.meet/room",
      },
    ]);
    prismaMock.supportTicket.findMany.mockResolvedValue([
      {
        ticketId: TICKET_ID,
        ticketNumber: 42,
        subject: "Payment receipt question",
        status: "OPEN",
        awaitingSupport: true,
        messages: [{ kind: "INTERNAL_NOTE", body: "internal only" }],
      },
    ]);
  });

  it("returns 401 UNAUTHORIZED when unauthenticated", async () => {
    const res = await request(app).get("/v1/admin/search").query({ q: "chrg" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(prismaMock.paymentIntent.findMany).not.toHaveBeenCalled();
  });

  it.each(["STUDENT", "TUTOR", "FINANCE_MAKER"])(
    "returns 403 FORBIDDEN for role %s without running any entity query",
    async (role) => {
      mockUserRole(`user-${role}`, role);
      const res = await request(app)
        .get("/v1/admin/search")
        .set("Authorization", bearerFor(`user-${role}`))
        .query({ q: "chrg" });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
      expect(prismaMock.paymentIntent.findMany).not.toHaveBeenCalled();
      expect(prismaMock.settlementRun.findMany).not.toHaveBeenCalled();
      expect(prismaMock.user.findMany).not.toHaveBeenCalled();
      expect(prismaMock.class.findMany).not.toHaveBeenCalled();
      expect(prismaMock.supportTicket.findMany).not.toHaveBeenCalled();
    },
  );

  it("returns ONLY payments and settlements for FINANCE_CHECKER and NEVER queries users, classes, or tickets", async () => {
    mockUserRole("checker-1", "FINANCE_CHECKER");
    const res = await request(app)
      .get("/v1/admin/search")
      .set("Authorization", bearerFor("checker-1"))
      .query({ q: "chrg", limit: 3 });

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      query: "chrg",
      limit: 3,
      role: "FINANCE_CHECKER",
      allowedEntities: ["payments", "settlements"],
      results: {
        payments: [
          {
            paymentIntentId: PAYMENT_ID,
            providerRef: "chrg_test_9911",
            status: "SUCCESS",
            method: "PROMPTPAY",
            amountSatang: 350000,
            paidAt: "2026-10-01T10:00:00.000Z",
            createdAt: "2026-10-01T09:58:00.000Z",
            href: `/reconciliation?view=payments&issue=ALL&days=180&q=${PAYMENT_ID}`,
          },
        ],
        settlements: [
          {
            settlementRunId: SETTLEMENT_ID,
            periodMonth: "2026-09",
            status: "SUBMITTED",
            createdAt: "2026-10-01T02:00:00.000Z",
            href: `/settlements/${SETTLEMENT_ID}`,
          },
        ],
        users: [],
        classes: [],
        tickets: [],
      },
    });

    expect(prismaMock.paymentIntent.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.settlementRun.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
    expect(prismaMock.class.findMany).not.toHaveBeenCalled();
    expect(prismaMock.supportTicket.findMany).not.toHaveBeenCalled();
  });

  it("returns all 5 entity groups for ADMIN with strict non-PII selects and verified href templates", async () => {
    mockUserRole("admin-1", "ADMIN");
    const res = await request(app)
      .get("/v1/admin/search")
      .set("Authorization", bearerFor("admin-1"))
      .query({ q: "  Somchai  " });

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      query: "Somchai",
      limit: 5,
      role: "ADMIN",
      allowedEntities: ["payments", "settlements", "users", "classes", "tickets"],
      results: {
        payments: [
          {
            paymentIntentId: PAYMENT_ID,
            providerRef: "chrg_test_9911",
            status: "SUCCESS",
            method: "PROMPTPAY",
            amountSatang: 350000,
            paidAt: "2026-10-01T10:00:00.000Z",
            createdAt: "2026-10-01T09:58:00.000Z",
            href: `/reconciliation?view=payments&issue=ALL&days=180&q=${PAYMENT_ID}`,
          },
        ],
        settlements: [
          {
            settlementRunId: SETTLEMENT_ID,
            periodMonth: "2026-09",
            status: "SUBMITTED",
            createdAt: "2026-10-01T02:00:00.000Z",
            href: `/settlements/${SETTLEMENT_ID}`,
          },
        ],
        users: [
          {
            userId: USER_ID,
            displayName: "Somchai Tutor",
            email: "somchai@example.com",
            role: "TUTOR",
            isActive: true,
            href: `/users/${USER_ID}`,
          },
        ],
        classes: [
          {
            classId: CLASS_ID,
            title: "Reading Club A1",
            status: "ACTIVE",
            tutorUserId: TUTOR_ID,
            href: `/classes?q=${CLASS_ID}`,
          },
        ],
        tickets: [
          {
            ticketId: TICKET_ID,
            ticketNumber: 42,
            subject: "Payment receipt question",
            status: "OPEN",
            awaitingSupport: true,
            href: `/support/tickets/${TICKET_ID}`,
          },
        ],
      },
    });

    // Strict explicit select projections (zero PII / internal blobs queried)
    expect(prismaMock.user.findMany).toHaveBeenCalledWith({
      where: {
        role: { in: ["TUTOR", "STUDENT"] },
        OR: [
          { displayName: { contains: "Somchai", mode: "insensitive" } },
          { email: { contains: "Somchai", mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        userId: true,
        displayName: true,
        email: true,
        role: true,
        isActive: true,
      },
    });
    expect(prismaMock.class.findMany).toHaveBeenCalledWith({
      where: {
        isDemo: false,
        OR: [{ title: { contains: "Somchai", mode: "insensitive" } }],
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        classId: true,
        title: true,
        status: true,
        tutorUserId: true,
      },
    });
    expect(prismaMock.paymentIntent.findMany).toHaveBeenCalledWith({
      where: { OR: [{ providerRef: { contains: "Somchai", mode: "insensitive" } }] },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        paymentIntentId: true,
        providerRef: true,
        status: true,
        method: true,
        amountMinor: true,
        paidAt: true,
        createdAt: true,
      },
    });
    expect(prismaMock.settlementRun.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { periodMonth: { contains: "Somchai", mode: "insensitive" } },
          { status: { contains: "Somchai", mode: "insensitive" } },
        ],
      },
      orderBy: [{ periodMonth: "desc" }, { createdAt: "desc" }],
      take: 5,
      select: {
        settlementRunId: true,
        periodMonth: true,
        status: true,
        createdAt: true,
      },
    });
    expect(prismaMock.supportTicket.findMany).toHaveBeenCalledWith({
      where: { OR: [{ subject: { contains: "Somchai", mode: "insensitive" } }] },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        ticketId: true,
        ticketNumber: true,
        subject: true,
        status: true,
        awaitingSupport: true,
      },
    });

    // Verify zero sensitive PII strings leaked anywhere in the response body
    const serialized = JSON.stringify(res.body);
    for (const forbidden of [
      "nationalId",
      "bankAccountNumber",
      "phoneNumber",
      "passportNumber",
      "idCardImageUrl",
      "bankBookImageUrl",
      "workPermitImageUrl",
      "cardFingerprint",
      "idempotencyKey",
      "previewPayload",
      "INTERNAL_NOTE",
      "meetingUrl",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("adds exact UUID filters across all permitted models when q is a UUID (case-normalized)", async () => {
    mockUserRole("admin-1", "ADMIN");
    const upperUuid = PAYMENT_ID.toUpperCase();
    const res = await request(app)
      .get("/v1/admin/search")
      .set("Authorization", bearerFor("admin-1"))
      .query({ q: upperUuid, limit: 2 });

    expect(res.status).toBe(200);
    expect(prismaMock.paymentIntent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 2,
        where: {
          OR: [
            { providerRef: { contains: upperUuid, mode: "insensitive" } },
            { paymentIntentId: PAYMENT_ID },
          ],
        },
      }),
    );
    expect(prismaMock.settlementRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { periodMonth: { contains: upperUuid, mode: "insensitive" } },
            { status: { contains: upperUuid, mode: "insensitive" } },
            { settlementRunId: PAYMENT_ID },
          ],
        },
      }),
    );
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          role: { in: ["TUTOR", "STUDENT"] },
          OR: [
            { displayName: { contains: upperUuid, mode: "insensitive" } },
            { email: { contains: upperUuid, mode: "insensitive" } },
            { userId: PAYMENT_ID },
          ],
        },
      }),
    );
    expect(prismaMock.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isDemo: false,
          OR: [
            { title: { contains: upperUuid, mode: "insensitive" } },
            { classId: PAYMENT_ID },
            { tutorUserId: PAYMENT_ID },
          ],
        },
      }),
    );
    expect(prismaMock.supportTicket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { subject: { contains: upperUuid, mode: "insensitive" } },
            { ticketId: PAYMENT_ID },
          ],
        },
      }),
    );
  });

  it.each(["#42", "42"])(
    "matches exact support ticketNumber when q is %s",
    async (q) => {
      mockUserRole("admin-1", "ADMIN");
      const res = await request(app)
        .get("/v1/admin/search")
        .set("Authorization", bearerFor("admin-1"))
        .query({ q });

      expect(res.status).toBe(200);
      expect(prismaMock.supportTicket.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { subject: { contains: q, mode: "insensitive" } },
              { ticketNumber: 42 },
            ],
          },
        }),
      );
    },
  );

  it("rejects whitespace-only q after trimming with 400 INVALID_QUERY and Cache-Control: no-store", async () => {
    mockUserRole("admin-1", "ADMIN");
    const res = await request(app)
      .get("/v1/admin/search")
      .set("Authorization", bearerFor("admin-1"))
      .query({ q: "   " });

    expect(res.status).toBe(400);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.error.code).toBe("INVALID_QUERY");
    expect(prismaMock.paymentIntent.findMany).not.toHaveBeenCalled();
  });

  it.each([
    [{}],
    [{ q: "" }],
    [{ q: "a" }],
    [{ q: "x".repeat(101) }],
    [{ q: "ab", limit: 0 }],
    [{ q: "ab", limit: 11 }],
    [{ q: "ab", unknownParam: "1" }],
  ])("rejects invalid query params %o with 400", async (query) => {
    mockUserRole("admin-1", "ADMIN");
    const res = await request(app)
      .get("/v1/admin/search")
      .set("Authorization", bearerFor("admin-1"))
      .query(query);

    expect(res.status).toBe(400);
    expect(prismaMock.paymentIntent.findMany).not.toHaveBeenCalled();
  });

  it("enforces defense-in-depth auth/role guards when handler is invoked directly", async () => {
    const resUnauth = createDirectResponse();
    await searchAdminEntities({ id: "req-1", query: { q: "ab" } } as never, resUnauth as never);
    expect(resUnauth.statusCode).toBe(401);
    expect(resUnauth.headers["cache-control"]).toBe("no-store");

    const resStudent = createDirectResponse();
    await searchAdminEntities(
      { id: "req-2", user: { userId: "u1", role: "STUDENT" }, query: { q: "ab" } } as never,
      resStudent as never,
    );
    expect(resStudent.statusCode).toBe(403);
    expect(resStudent.headers["cache-control"]).toBe("no-store");
  });
});
