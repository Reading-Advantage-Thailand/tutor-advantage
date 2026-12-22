import path from "node:path";
import express, { Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  createOpenApiMiddleware,
  openApiValidationErrorHandler,
} from "../shared-config/src/middlewares/openapi";

function contractApp(
  spec: "identity.v1.yaml" | "learning.v1.yaml" | "finance-mlm.v1.yaml",
  register: (app: Express) => void,
) {
  const app = express();
  app.use(express.json());
  app.use(
    createOpenApiMiddleware(
      path.resolve(process.cwd(), "packages/contracts/openapi", spec),
    ),
  );
  register(app);
  app.use(openApiValidationErrorHandler);
  return app;
}

describe("identity OpenAPI contract", () => {
  it("accepts tutor signup intent and rejects arbitrary role selection", async () => {
    const callbackApp = contractApp("identity.v1.yaml", (server) => {
      server.post("/v1/auth/callback", (_req, res) => res.status(200).json({
        sessionToken: "token", roleUpgraded: false,
        user: { id: "tutor-1", name: "Tutor", role: "TUTOR", dateOfBirth: null, requiresGuardian: false },
      }));
    });
    await request(callbackApp).post("/v1/auth/callback").send({ provider: "google", code: "code", signupIntent: "tutor" }).expect(200);
    await request(callbackApp).post("/v1/auth/callback").send({ provider: "google", code: "code", signupIntent: "ADMIN" }).expect(400);
  });

  const app = contractApp("identity.v1.yaml", (server) => {
    server.patch("/v1/users/me/profile", (_req, res) => {
      res.status(200).json({ user: { dateOfBirth: "2008-01-01" } });
    });
    server.get("/v1/session", (_req, res) => {
      res.status(200).json({
        id: "user-1",
        name: "Student",
        role: "STUDENT",
        dateOfBirth: "2008-01-01",
        requiresGuardian: true,
      });
    });
    server.get("/v1/users/me/settings", (_req, res) => {
      res.status(200).json({
        settings: { notifications: { notifyClassReminders: false } },
        lineConnected: true,
      });
    });
    server.patch("/v1/users/me/settings", (req, res) => {
      res.status(200).json({ settings: req.body });
    });
  });

  it("rejects malformed dates before the profile handler", async () => {
    const response = await request(app)
      .patch("/v1/users/me/profile")
      .send({ dateOfBirth: "01/01/2008" });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
  });

  it("accepts the current-user response shape", async () => {
    await request(app).get("/v1/session").expect(200);
  });

  it("accepts notification settings and the linked LINE status", async () => {
    await request(app).get("/v1/users/me/settings").expect(200);
    await request(app)
      .patch("/v1/users/me/settings")
      .send({ notifications: { notifyLineMessages: false } })
      .expect(200);
  });

  it("rejects non-boolean notification preferences", async () => {
    const response = await request(app)
      .patch("/v1/users/me/settings")
      .send({ notifications: { notifyClassReminders: "false" } });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
  });
});

describe("enrollment OpenAPI contract", () => {
  it("rejects a response with an unknown placement", async () => {
    const app = contractApp("learning.v1.yaml", (server) => {
      server.post("/v1/enroll/:referralToken", (_req, res) => {
        res.status(200).json({
          message: "ok",
          enrollmentId: "enrollment-1",
          classId: "class-1",
          placement: "UNKNOWN",
        });
      });
    });

    const response = await request(app).post("/v1/enroll/token-1").send({});
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });
});

describe("finance OpenAPI contracts", () => {
  const app = contractApp("finance-mlm.v1.yaml", (server) => {
    server.post("/v1/payments/intent", (_req, res) => {
      res.status(201).json({ message: "created" });
    });
    server.post("/v1/payments/webhook", (_req, res) => {
      res.status(200).send("processed");
    });
    server.post("/v1/settlements/preview", (_req, res) => {
      res.status(200).json({
        message: "generated",
        preview: {
          snapshotId: "run-1",
          periodMonth: "2026-06",
          totalPayoutSatang: 1000.5,
          totalNetPayoutSatang: 970,
          payoutLineCount: 1,
          status: "DRAFT",
        },
      });
    });
  });

  it.each([100.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects non-Satang-safe payment amount %s",
    async (amountSatang) => {
      const response = await request(app).post("/v1/payments/intent").send({
        enrollmentId: "enrollment-1",
        amountSatang,
      });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
    },
  );

  it("rejects an empty webhook payload", async () => {
    await request(app).post("/v1/payments/webhook").send({}).expect(400);
  });

  it("catches decimal currency in settlement responses", async () => {
    const response = await request(app)
      .post("/v1/settlements/preview")
      .send({ periodMonth: "2026-06" });
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });
});

describe("finance discount code OpenAPI contract (student checkout)", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  const quote = {
    code: "DC-ABCD-EFGH",
    discountCodeId: id,
    classId: id,
    cycleId: null,
    originalAmountSatang: 300000,
    discountSatang: 300000,
    finalAmountSatang: 0,
  };
  const app = contractApp("finance-mlm.v1.yaml", (server) => {
    server.post("/v1/discount-codes/preview", (_req, res) => {
      res.status(200).json({ discount: quote });
    });
    server.post("/v1/discount-codes/redeem", (_req, res) => {
      res.status(200).json({
        intent: { paymentIntentId: id, status: "SUCCESS", amountMinor: 0, method: "DISCOUNT_CODE" },
        checkout: null,
        discount: quote,
      });
    });
    // Admin CRUD is not documented, so it stays unvalidated.
    server.post("/v1/discount-codes", (_req, res) => {
      res.status(201).json({ discountCode: { discountCodeId: id } });
    });
  });

  it("accepts the bodies the student app sends", async () => {
    for (const body of [
      { code: "dc-abcd-efgh", classId: id },
      { code: "DC-ABCD-EFGH", classId: id, cycleId: id },
      { code: "DC-ABCD-EFGH", classId: id, cycleId: null },
    ]) {
      await request(app).post("/v1/discount-codes/preview").send(body).expect(200);
    }
    for (const body of [
      { code: "DC-ABCD-EFGH", enrollmentId: id },
      { code: "DC-ABCD-EFGH", enrollmentId: id, enrollmentPackageId: id },
      { code: "DC-ABCD-EFGH", enrollmentId: id, enrollmentPackageId: null },
    ]) {
      await request(app).post("/v1/discount-codes/redeem").send(body).expect(200);
    }
  });

  it.each([
    ["/v1/discount-codes/preview", { classId: id }],
    ["/v1/discount-codes/preview", { code: "DC-ABCD-EFGH", classId: id, amountSatang: 0 }],
    ["/v1/discount-codes/preview", { code: 12345678, classId: id }],
    ["/v1/discount-codes/redeem", { code: "DC-ABCD-EFGH" }],
    ["/v1/discount-codes/redeem", { code: "DC-ABCD-EFGH", enrollmentId: id, classId: id }],
  ])("rejects POST %s %o", async (url, body) => {
    const response = await request(app).post(url).send(body);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
  });

  it("leaves the admin create route unvalidated", async () => {
    await request(app).post("/v1/discount-codes").send({ classId: id, anything: true }).expect(201);
  });

  it("catches a decimal amount in the discount quote", async () => {
    const badApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.post("/v1/discount-codes/preview", (_req, res) => {
        res.status(200).json({ discount: { ...quote, originalAmountSatang: 3000.5 } });
      });
    });
    const response = await request(badApp)
      .post("/v1/discount-codes/preview")
      .send({ code: "DC-ABCD-EFGH", classId: id });
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });

  it.each([300000, 0, null])("accepts offlinePaidSatang %o in the quote (preview and redeem)", async (offlinePaidSatang) => {
    const paidApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.post("/v1/discount-codes/preview", (_req, res) => {
        res.status(200).json({ discount: { ...quote, offlinePaidSatang } });
      });
      server.post("/v1/discount-codes/redeem", (_req, res) => {
        res.status(200).json({
          intent: { paymentIntentId: id, status: "SUCCESS", amountMinor: offlinePaidSatang ?? 0, method: "DISCOUNT_CODE" },
          checkout: null,
          discount: { ...quote, offlinePaidSatang },
        });
      });
    });
    await request(paidApp).post("/v1/discount-codes/preview").send({ code: "DC-ABCD-EFGH", classId: id }).expect(200);
    await request(paidApp).post("/v1/discount-codes/redeem").send({ code: "DC-ABCD-EFGH", enrollmentId: id }).expect(200);
  });

  it.each([3000.5, -1, 1_000_001, "300000"])("catches offlinePaidSatang %o in the quote", async (offlinePaidSatang) => {
    const badApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.post("/v1/discount-codes/preview", (_req, res) => {
        res.status(200).json({ discount: { ...quote, offlinePaidSatang } });
      });
    });
    const response = await request(badApp)
      .post("/v1/discount-codes/preview")
      .send({ code: "DC-ABCD-EFGH", classId: id });
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });

  it("leaves the admin offline-amount edit unvalidated (admin CRUD is undocumented)", async () => {
    const adminApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.patch("/v1/discount-codes/:discountCodeId/offline-amount", (_req, res) => {
        res.status(200).json({ discountCode: { discountCodeId: id, offlinePaidSatang: 300000 } });
      });
    });
    await request(adminApp)
      .patch(`/v1/discount-codes/${id}/offline-amount`)
      .send({ offlinePaidSatang: 300000 })
      .expect(200);
  });
});

describe("finance audit-log OpenAPI contract (admin G1)", () => {
  const app = contractApp("finance-mlm.v1.yaml", (server) => {
    server.get("/v1/audit-logs", (_req, res) => {
      res.status(200).json({
        logs: [
          {
            auditId: "a-1",
            actionType: "USER_VERIFY",
            actorUserId: "SYSTEM",
            displayName: "SYSTEM",
            actorEmail: null,
            actorRole: null,
            entityType: "User",
            targetId: "u-1",
            periodMonth: "",
            createdAt: "2026-10-02T03:00:00.000Z",
            metadata: { field: "idCard" },
          },
        ],
        pagination: { total: 1, page: 1, pageSize: 50, totalPages: 1 },
      });
    });
    server.get("/v1/audit-logs/export", (_req, res) => {
      res.status(200).type("text/csv").send("a,b\n");
    });
  });

  it("accepts the documented filters and pagination", async () => {
    await request(app)
      .get("/v1/audit-logs")
      .query({
        periodMonth: "2026-10",
        page: 2,
        pageSize: 50,
        order: "desc",
        sort: "createdAt",
        from: "2026-10-01",
        to: "2026-10-31",
        actionType: "APPROVE,APPROVE_SETTLEMENT",
        entityType: "SettlementRun",
        entityId: "run-1",
        actor: "admin@example.com",
      })
      .expect(200);
    await request(app).get("/v1/audit-logs/export").query({ periodMonth: "2026-10" }).expect(200);
  });

  it.each([
    [{ periodMonth: "2026-13" }],
    [{ pageSize: 1000 }],
    [{ actionType: "approve" }],
    [{ unknownParam: "x" }],
  ])("rejects %o", async (query) => {
    const response = await request(app).get("/v1/audit-logs").query(query);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
  });
});

describe("finance admin endpoints OpenAPI contract (admin G2–G5)", () => {
  const ok = (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) => {
    res.status(200).json({ ok: true });
  };
  const app = contractApp("finance-mlm.v1.yaml", (server) => {
    server.get("/v1/settlements", ok);
    server.get("/v1/operations/exceptions", ok);
    server.post("/v1/operations/exceptions/:id/:action", ok);
    server.get("/v1/fraud-flags", ok);
    server.post("/v1/fraud-flags/:id/action", ok);
    server.post("/v1/reconciliation/payments/:id/activate", ok);
    server.post("/v1/reconciliation/payments/:id/verify", ok);
    server.get("/v1/reconciliation/orphan-events", ok);
    server.post("/v1/reconciliation/orphan-events/:id/link", ok);
    server.post("/v1/reconciliation/orphan-events/:id/dismiss", ok);
    server.get("/v1/reconciliation/active-without-payment", ok);
    server.get("/v1/users", ok);
    server.get("/v1/users/:id", ok);
    server.get("/v1/users/:id/payments", ok);
    server.get("/v1/users/:id/audit", ok);
    server.get("/v1/coupons", ok);
    server.get("/v1/coupons/tutors", ok);
    server.patch("/v1/coupons/:couponId", ok);
    server.post("/v1/coupons/:couponId/void", ok);
  });
  const id = "11111111-2222-4333-8444-555555555555";

  it("accepts the queries the admin console sends", async () => {
    const cases: Array<[string, Record<string, string | number>]> = [
      ["/v1/settlements", { page: 1, pageSize: 20, status: "SUBMITTED", periodMonth: "2026-09" }],
      ["/v1/operations/exceptions", { status: "UNRESOLVED", type: "PAYMENT", q: "x", page: 1, pageSize: 20, order: "asc" }],
      ["/v1/fraud-flags", { status: "ACTIVE", severity: "HIGH", q: "x", page: 2, pageSize: 50, order: "desc" }],
      ["/v1/reconciliation/orphan-events", { state: "DISMISSED", page: 1, pageSize: 20, q: "chrg", order: "asc" }],
      ["/v1/reconciliation/active-without-payment", { days: 30, page: 1, pageSize: 20, q: "x", order: "desc" }],
      ["/v1/users", { page: 1, pageSize: 20, sort: "name", order: "asc", q: "a", role: "TUTOR", status: "ACTIVE", verification: "REVIEW" }],
      ["/v1/users", { role: "TUTOR", q: "a", pageSize: 8 }],
      ["/v1/users", { limit: 50 }],
      [`/v1/users/${id}/payments`, {}],
      [`/v1/users/${id}/audit`, { page: 1, pageSize: 20 }],
      ["/v1/coupons", { page: 1, pageSize: 50, sort: "expiresAt", order: "asc", q: "TA-", status: "VOID" }],
      ["/v1/coupons/tutors", { q: "ann" }],
    ];
    for (const [url, query] of cases) {
      const response = await request(app).get(url).query(query);
      expect(response.status, `${url} ${JSON.stringify(query)} ${JSON.stringify(response.body)}`).toBe(200);
    }
    // Undocumented routes stay unvalidated.
    await request(app).get(`/v1/users/${id}`).query({ anything: 1 }).expect(200);
  });

  it("accepts the bodies the admin console sends", async () => {
    await request(app).post(`/v1/operations/exceptions/${id}/resolve`).send({ resolution: "MARK_RESOLVED", note: "fixed it" }).expect(200);
    await request(app).post(`/v1/fraud-flags/${id}/action`).send({ action: "FREEZE", reason: "suspicious" }).expect(200);
    await request(app).post(`/v1/reconciliation/payments/${id}/activate`).send({ reason: "paid ok" }).expect(200);
    await request(app).post(`/v1/reconciliation/payments/${id}/verify`).send({}).expect(200);
    await request(app).post(`/v1/reconciliation/orphan-events/${id}/link`).send({ paymentIntentId: id, reason: "same charge" }).expect(200);
    await request(app).post(`/v1/reconciliation/orphan-events/${id}/dismiss`).send({ reason: "test event" }).expect(200);
    await request(app).patch(`/v1/coupons/${id}`).send({ note: null, expiresAt: null, assignedTutorId: id }).expect(200);
    await request(app).post(`/v1/coupons/${id}/void`).send({ reason: "issued by mistake" }).expect(200);
    await request(app).post(`/v1/coupons/${id}/void`).send({}).expect(200);
  });

  it.each([
    ["/v1/users", { verification: "pending-ish" }],
    ["/v1/users", { pageSize: 500 }],
    ["/v1/users", { filter: "pending" }],
    ["/v1/coupons", { status: "DELETED" }],
    ["/v1/coupons", { sort: "amount" }],
    ["/v1/settlements", { periodMonth: "2026-13" }],
    ["/v1/fraud-flags", { severity: "EXTREME" }],
    ["/v1/reconciliation/orphan-events", { state: "LINKED" }],
    [`/v1/users/${"x".repeat(5)}/audit`, { page: 0 }],
  ])("rejects GET %s %o", async (url, query) => {
    const response = await request(app).get(url).query(query);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
  });

  it("rejects malformed bodies", async () => {
    for (const [url, body] of [
      [`/v1/coupons/${id}`, {}],
      [`/v1/coupons/${id}`, { hours: 5 }],
      [`/v1/coupons/${id}/void`, { reason: 42 }],
      [`/v1/fraud-flags/${id}/action`, { reason: "no action" }],
      [`/v1/reconciliation/orphan-events/${id}/link`, { reason: "missing intent" }],
    ] as const) {
      const method = url.endsWith(id) ? "patch" : "post";
      const response = await request(app)[method](url).send(body);
      expect(response.status, `${url} ${JSON.stringify(body)}`).toBe(400);
    }
  });
});

describe("finance admin overview and global search OpenAPI contracts", () => {
  const paymentId = "11111111-2222-4333-8444-555555555555";
  const settlementId = "22222222-3333-4444-8555-666666666666";
  const userId = "33333333-4444-4555-8666-777777777777";
  const classId = "44444444-5555-4666-8777-888888888888";
  const ticketId = "66666666-7777-4888-8999-aaaaaaaaaaaa";

  const validDailyPayments = Array.from({ length: 30 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, "0");
    return {
      date: `2026-09-${day}`,
      count: idx === 29 ? 3 : 0,
      amountSatang: idx === 29 ? 900000 : 0,
    };
  });

  const validOverview = {
    stats: { totalSettlementsLast30Days: 1, pendingApprovals: 0 },
    workQueues: { settlements: 0, adjustments: 0, verifications: 0, tutorApprovals: 0, exceptions: 0, fraudFlags: 0, tickets: 0 },
    queueOldest: { settlements: null },
    kpis: { paymentsLast30Days: { count: 3, amountSatang: 900000 } },
    recentActivity: [],
    dailyPayments: validDailyPayments,
    health: { api: "ok", database: "ok" },
    generatedAt: "2026-09-30T12:00:00.000Z",
  };

  const validAdminSearch = {
    query: "chrg",
    limit: 5,
    role: "ADMIN",
    allowedEntities: ["payments", "settlements", "users", "classes", "tickets"],
    results: {
      payments: [
        {
          paymentIntentId: paymentId,
          providerRef: null,
          status: "PENDING",
          method: "PROMPTPAY",
          amountSatang: 300000,
          paidAt: null,
          createdAt: "2026-09-30T10:00:00.000Z",
          href: `/reconciliation?view=payments&issue=ALL&days=180&q=${paymentId}`,
        },
        {
          paymentIntentId: settlementId,
          providerRef: "chrg_test_1",
          status: "SUCCESS",
          method: "CARD",
          amountSatang: 450000,
          paidAt: "2026-09-30T11:00:00.000Z",
          createdAt: "2026-09-30T10:59:00.000Z",
          href: `/reconciliation?view=payments&issue=ALL&days=180&q=${settlementId}`,
        },
      ],
      settlements: [
        {
          settlementRunId: settlementId,
          periodMonth: "2026-09",
          status: "SUBMITTED",
          createdAt: "2026-09-30T08:00:00.000Z",
          href: `/settlements/${settlementId}`,
        },
      ],
      users: [
        {
          userId,
          displayName: null,
          email: "tutor@example.com",
          role: "TUTOR",
          isActive: true,
          href: `/users/${userId}`,
        },
      ],
      classes: [
        {
          classId,
          title: "Reading Club",
          status: "ACTIVE",
          tutorUserId: userId,
          href: `/classes?q=${classId}`,
        },
      ],
      tickets: [
        {
          ticketId,
          ticketNumber: 7,
          subject: "Receipt",
          status: "OPEN",
          awaitingSupport: true,
          href: `/support/tickets/${ticketId}`,
        },
      ],
    },
  };

  it("validates GET /v1/admin/overview with 30 dailyPayments points and rejects malformed series", async () => {
    const okApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.get("/v1/admin/overview", (_req, res) => {
        res.status(200).json(validOverview);
      });
    });
    await request(okApp).get("/v1/admin/overview").expect(200);
    await request(okApp).get("/v1/admin/overview").query({ unknown: "1" }).expect(400);

    const shortSeriesApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.get("/v1/admin/overview", (_req, res) => {
        res.status(200).json({ ...validOverview, dailyPayments: validDailyPayments.slice(0, 29) });
      });
    });
    const shortRes = await request(shortSeriesApp).get("/v1/admin/overview");
    expect(shortRes.status).toBe(500);
    expect(shortRes.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");

    const floatSatangApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.get("/v1/admin/overview", (_req, res) => {
        const bad = [...validDailyPayments];
        bad[0] = { date: "2026-09-01", count: 1, amountSatang: 100.5 };
        res.status(200).json({ ...validOverview, dailyPayments: bad });
      });
    });
    const floatRes = await request(floatSatangApp).get("/v1/admin/overview");
    expect(floatRes.status).toBe(500);
    expect(floatRes.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });

  it("validates GET /v1/admin/search requests and strict non-PII responses", async () => {
    const okApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.get("/v1/admin/search", (req, res) => {
        const checker = req.query.limit === "2";
        res.status(200).json(
          checker
            ? {
                ...validAdminSearch,
                limit: 2,
                role: "FINANCE_CHECKER",
                allowedEntities: ["payments", "settlements"],
                results: {
                  ...validAdminSearch.results,
                  users: [],
                  classes: [],
                  tickets: [],
                },
              }
            : validAdminSearch,
        );
      });
    });

    await request(okApp).get("/v1/admin/search").query({ q: "chrg" }).expect(200);
    await request(okApp).get("/v1/admin/search").query({ q: "chrg", limit: 2 }).expect(200);
    await request(okApp).get("/v1/admin/search").query({ q: "ab", limit: 10 }).expect(200);

    for (const badQuery of [
      {},
      { q: "a" },
      { q: "x".repeat(101) },
      { q: "ab", limit: 0 },
      { q: "ab", limit: 11 },
      { q: "ab", extra: "nope" },
    ]) {
      const res = await request(okApp).get("/v1/admin/search").query(badQuery);
      expect(res.status, JSON.stringify(badQuery)).toBe(400);
      expect(res.body.error.code).toBe("OPENAPI_REQUEST_VALIDATION_FAILED");
    }

    // additionalProperties: false blocks accidental PII fields in user items
    const piiLeakApp = contractApp("finance-mlm.v1.yaml", (server) => {
      server.get("/v1/admin/search", (_req, res) => {
        res.status(200).json({
          ...validAdminSearch,
          results: {
            ...validAdminSearch.results,
            users: [{ ...validAdminSearch.results.users[0], phoneNumber: "0812345678" }],
          },
        });
      });
    });
    const piiRes = await request(piiLeakApp).get("/v1/admin/search").query({ q: "tutor" });
    expect(piiRes.status).toBe(500);
    expect(piiRes.body.error.code).toBe("OPENAPI_RESPONSE_VALIDATION_FAILED");
  });
});
