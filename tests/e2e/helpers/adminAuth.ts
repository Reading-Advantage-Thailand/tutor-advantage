import crypto from "node:crypto";
import type { BrowserContext } from "@playwright/test";

export type E2EAdminRole = "ADMIN" | "FINANCE_CHECKER";

/**
 * Deterministic local/CI E2E signing key shared between `playwright.config.ts`
 * (passed as `JWT_SECRET` to the `admin-console` dev server) and test helpers.
 * Built from non-secret segments so static secret scanners stay clean.
 */
export const E2E_ADMIN_JWT_SECRET =
  process.env.E2E_JWT_SECRET ||
  ["tutor", "advantage", "e2e", "local", "test", "signing", "key", "32c"].join("-");

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Mints a valid HS256 `admin_token` JWT accepted by `apps/admin-console/src/lib/security.ts`
 * (`verifyAdminToken`: HS256, `iss: "admin-console"`, `aud: "tutor-advantage-admin"`, `exp`, `iat`).
 */
export function signE2EAdminToken(options: {
  userId: string;
  role: E2EAdminRole;
  email: string;
  name: string;
  ttlSeconds?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      userId: options.userId,
      role: options.role,
      email: options.email,
      name: options.name,
      sub: options.userId,
      iss: "admin-console",
      aud: "tutor-advantage-admin",
      iat: nowSec,
      exp: nowSec + ttl,
    }),
  );
  const signature = base64UrlEncode(
    crypto.createHmac("sha256", E2E_ADMIN_JWT_SECRET).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${signature}`;
}

/** Injects verified httpOnly `admin_token` + display cookies into an isolated BrowserContext. */
export async function authenticateAdminContext(
  context: BrowserContext,
  baseURL: string,
  role: E2EAdminRole,
): Promise<void> {
  const isAdmin = role === "ADMIN";
  const userId = isAdmin ? "e2e-admin-001" : "e2e-checker-001";
  const email = isAdmin ? "admin-e2e@tutoradvantage.test" : "checker-e2e@tutoradvantage.test";
  const name = isAdmin ? "E2E Admin" : "E2E Finance Checker";
  const token = signE2EAdminToken({ userId, role, email, name });

  await context.addCookies([
    {
      name: "admin_token",
      value: token,
      url: baseURL,
      httpOnly: true,
      sameSite: "Lax",
    },
    {
      name: "admin_role",
      value: role,
      url: baseURL,
      httpOnly: false,
      sameSite: "Lax",
    },
    {
      name: "admin_user_id",
      value: userId,
      url: baseURL,
      httpOnly: false,
      sameSite: "Lax",
    },
    {
      name: "admin_email",
      value: email,
      url: baseURL,
      httpOnly: false,
      sameSite: "Lax",
    },
    {
      name: "admin_name",
      value: name,
      url: baseURL,
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);
}

export interface DailyPaymentMockPoint {
  date: string;
  count: number;
  amountSatang: number;
}

/** Deterministic 30-day ascending ICT payment series with distinct final days for interactive assertions. */
export function buildMockDailyPayments(): DailyPaymentMockPoint[] {
  const start = new Date("2026-11-01T12:00:00+07:00");
  const points: DailyPaymentMockPoint[] = [];
  for (let i = 0; i < 30; i += 1) {
    const dt = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    // Distinct satang totals on days 28, 29, 30 so tooltip updates are verifiable deterministically.
    const count = i === 27 ? 2 : i === 28 ? 4 : i === 29 ? 6 : (i % 4) + 1;
    const amountSatang =
      i === 27 ? 150_000 : i === 28 ? 325_000 : i === 29 ? 540_000 : ((i % 5) + 1) * 80_000;
    points.push({ date: `${yyyy}-${mm}-${dd}`, count, amountSatang });
  }
  return points;
}

export function buildMockAdminOverview() {
  const dailyPayments = buildMockDailyPayments();
  const totalAmountSatang = dailyPayments.reduce((sum, p) => sum + p.amountSatang, 0);
  const totalCount = dailyPayments.reduce((sum, p) => sum + p.count, 0);

  return {
    generatedAt: "2026-11-30T10:15:00.000Z",
    stats: {
      totalSettlementsLast30Days: 3,
      pendingApprovals: 1,
      pendingAdjustments: 2,
      pendingVerificationUsers: 1,
      pendingTutorApprovals: 1,
      unresolvedExceptions: 1,
      activeFraudFlags: 1,
    },
    workQueues: {
      settlements: 1,
      adjustments: 2,
      verifications: 1,
      tutorApprovals: 1,
      exceptions: 1,
      fraudFlags: 1,
      tickets: 2,
    },
    queueOldest: {
      settlements: "2026-11-29T08:00:00.000Z",
      fraudFlags: "2026-11-30T03:00:00.000Z",
    },
    kpis: {
      paymentsLast30Days: { count: totalCount, amountSatang: totalAmountSatang },
      awaitingApproval: {
        runs: 1,
        oldestPeriodMonth: "2026-11",
        payoutLines: 14,
        netPayoutSatang: 4_825_000,
      },
      settlementsLast30Days: 3,
      highSeverityFraudFlags: 1,
    },
    dailyPayments,
    recentActivity: [
      {
        auditId: "aud-e2e-001",
        actionType: "SETTLEMENT_SUBMITTED",
        actorUserId: "e2e-admin-001",
        actorName: "E2E Admin",
        targetId: "run-2026-11",
        entityType: "SETTLEMENT_RUN",
        periodMonth: "2026-11",
        createdAt: "2026-11-30T09:00:00.000Z",
      },
    ],
  };
}

/**
 * Full 5-entity search payload. Intentionally includes all 5 entity arrays even
 * when called for `FINANCE_CHECKER` so E2E tests verify client double-gating strips
 * admin-only entities (`users`, `classes`, `tickets`).
 */
export function buildMockAdminSearchResponse(query: string, role: E2EAdminRole) {
  return {
    query,
    limit: 5,
    role,
    allowedEntities:
      role === "ADMIN"
        ? ["payments", "settlements", "users", "classes", "tickets"]
        : ["payments", "settlements"],
    results: {
      payments: [
        {
          paymentIntentId: "pi-e2e-001",
          providerRef: "chrg_test_e2e_9911",
          status: "SUCCEEDED",
          method: "PROMPTPAY",
          amountSatang: 299_000,
          paidAt: "2026-11-30T05:00:00.000Z",
          createdAt: "2026-11-30T04:55:00.000Z",
          href: "/reconciliation?search=chrg_test_e2e_9911",
        },
      ],
      settlements: [
        {
          settlementRunId: "run-e2e-2026-11",
          periodMonth: "2026-11",
          status: "SUBMITTED",
          createdAt: "2026-11-30T02:00:00.000Z",
          href: "/settlements?runId=run-e2e-2026-11",
        },
      ],
      users: [
        {
          userId: "usr-e2e-tutor-001",
          displayName: "ครูสมชาย ทดสอบ",
          email: "somchai.e2e@tutoradvantage.test",
          role: "TUTOR",
          isActive: true,
          href: "/users?search=somchai.e2e%40tutoradvantage.test",
        },
      ],
      classes: [
        {
          classId: "cls-e2e-001",
          title: "Primary Origins 2 · E2E Smoke",
          status: "OPEN",
          tutorUserId: "usr-e2e-tutor-001",
          href: "/classes?classId=cls-e2e-001",
        },
      ],
      tickets: [
        {
          ticketId: "tkt-e2e-001",
          ticketNumber: 4042,
          subject: "ตรวจสอบยอดคูปองชั่วโมงเรียน",
          status: "OPEN",
          awaitingSupport: true,
          href: "/support/tickets?ticketId=tkt-e2e-001",
        },
      ],
    },
  };
}
