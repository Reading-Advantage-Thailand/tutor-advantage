import { logger } from "@tutor-advantage/shared-config";
import { Response } from "express";
import { prisma } from "@tutor-advantage/database";
import type { Prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";

/**
 * GET /v1/admin/search?q=<2..100 chars>&limit=<1..10, default 5>
 *
 * Role-gated cross-entity global search for the Admin Console Cmd+K palette.
 * - ADMIN: payments, settlements, users (TUTOR|STUDENT), classes (non-demo), tickets
 * - FINANCE_CHECKER: payments, settlements ONLY (never queries users/classes/tickets)
 * - Unauthenticated -> 401; STUDENT/TUTOR/other roles -> 403
 * - Parameterized Prisma queries only, Cache-Control: no-store, integer satang only,
 *   and strict explicit `select` projections (zero sensitive PII).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TICKET_NUMBER_RE = /^#?(\d{1,9})$/;
const INTEGER_STRING_RE = /^\d+$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export const ADMIN_SEARCH_MIN_QUERY_LENGTH = 2;
export const ADMIN_SEARCH_MAX_QUERY_LENGTH = 100;
export const ADMIN_SEARCH_MIN_LIMIT = 1;
export const ADMIN_SEARCH_MAX_LIMIT = 10;
export const ADMIN_SEARCH_DEFAULT_LIMIT = 5;

export const ADMIN_ALLOWED_ENTITIES = [
  "payments",
  "settlements",
  "users",
  "classes",
  "tickets",
] as const;

export const FINANCE_CHECKER_ALLOWED_ENTITIES = [
  "payments",
  "settlements",
] as const;

export type AdminSearchEntity = (typeof ADMIN_ALLOWED_ENTITIES)[number];
export type AdminSearchRole = "ADMIN" | "FINANCE_CHECKER";

export interface AdminSearchPaymentItem {
  paymentIntentId: string;
  providerRef: string | null;
  status: string;
  method: string;
  amountSatang: number;
  paidAt: string | null;
  createdAt: string;
  href: string;
}

export interface AdminSearchSettlementItem {
  settlementRunId: string;
  periodMonth: string;
  status: string;
  createdAt: string;
  href: string;
}

export interface AdminSearchUserItem {
  userId: string;
  displayName: string | null;
  email: string | null;
  role: string;
  isActive: boolean;
  href: string;
}

export interface AdminSearchClassItem {
  classId: string;
  title: string;
  status: string;
  tutorUserId: string;
  href: string;
}

export interface AdminSearchTicketItem {
  ticketId: string;
  ticketNumber: number;
  subject: string;
  status: string;
  awaitingSupport: boolean;
  href: string;
}

export interface AdminSearchResponse {
  query: string;
  limit: number;
  role: AdminSearchRole;
  allowedEntities: AdminSearchEntity[];
  results: {
    payments: AdminSearchPaymentItem[];
    settlements: AdminSearchSettlementItem[];
    users: AdminSearchUserItem[];
    classes: AdminSearchClassItem[];
    tickets: AdminSearchTicketItem[];
  };
}

export type ParsedAdminSearchQuery =
  | { ok: true; q: string; limit: number }
  | { ok: false; field: "q" | "limit"; message: string };

function toNonNegativeSafeSatang(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const big =
    typeof value === "bigint"
      ? value
      : Number.isInteger(value)
        ? BigInt(value)
        : (() => {
            throw new RangeError(`Expected integer satang value, got ${value}`);
          })();
  if (big <= 0n) return 0;
  return Number(big > MAX_SAFE_BIGINT ? MAX_SAFE_BIGINT : big);
}

/** Validate and normalize `q` and `limit` query parameters (pure; unit-tested). */
export function parseAdminSearchQuery(
  query: Record<string, unknown>,
): ParsedAdminSearchQuery {
  const rawQ = query.q;
  if (typeof rawQ !== "string") {
    return {
      ok: false,
      field: "q",
      message: "q is required and must be a string between 2 and 100 characters",
    };
  }
  const trimmedQ = rawQ.trim();
  if (
    trimmedQ.length < ADMIN_SEARCH_MIN_QUERY_LENGTH ||
    trimmedQ.length > ADMIN_SEARCH_MAX_QUERY_LENGTH
  ) {
    return {
      ok: false,
      field: "q",
      message: `q must be between ${ADMIN_SEARCH_MIN_QUERY_LENGTH} and ${ADMIN_SEARCH_MAX_QUERY_LENGTH} characters after trimming`,
    };
  }

  const rawLimit = query.limit;
  let limit = ADMIN_SEARCH_DEFAULT_LIMIT;
  if (rawLimit !== undefined && rawLimit !== null && rawLimit !== "") {
    if (typeof rawLimit === "number") {
      if (
        !Number.isInteger(rawLimit) ||
        rawLimit < ADMIN_SEARCH_MIN_LIMIT ||
        rawLimit > ADMIN_SEARCH_MAX_LIMIT
      ) {
        return {
          ok: false,
          field: "limit",
          message: `limit must be an integer between ${ADMIN_SEARCH_MIN_LIMIT} and ${ADMIN_SEARCH_MAX_LIMIT}`,
        };
      }
      limit = rawLimit;
    } else if (typeof rawLimit === "string") {
      const trimmedLimit = rawLimit.trim();
      if (!INTEGER_STRING_RE.test(trimmedLimit)) {
        return {
          ok: false,
          field: "limit",
          message: `limit must be an integer between ${ADMIN_SEARCH_MIN_LIMIT} and ${ADMIN_SEARCH_MAX_LIMIT}`,
        };
      }
      const parsedLimit = Number.parseInt(trimmedLimit, 10);
      if (
        parsedLimit < ADMIN_SEARCH_MIN_LIMIT ||
        parsedLimit > ADMIN_SEARCH_MAX_LIMIT
      ) {
        return {
          ok: false,
          field: "limit",
          message: `limit must be an integer between ${ADMIN_SEARCH_MIN_LIMIT} and ${ADMIN_SEARCH_MAX_LIMIT}`,
        };
      }
      limit = parsedLimit;
    } else {
      return {
        ok: false,
        field: "limit",
        message: `limit must be an integer between ${ADMIN_SEARCH_MIN_LIMIT} and ${ADMIN_SEARCH_MAX_LIMIT}`,
      };
    }
  }

  return { ok: true, q: trimmedQ, limit };
}

export function allowedEntitiesForRole(role: AdminSearchRole): AdminSearchEntity[] {
  return role === "ADMIN"
    ? [...ADMIN_ALLOWED_ENTITIES]
    : [...FINANCE_CHECKER_ALLOWED_ENTITIES];
}

export async function searchAdminEntities(
  req: AuthenticatedRequest,
  res: Response,
) {
  res.setHeader("Cache-Control", "no-store");
  const requestId = req.id ?? "";

  if (!req.user) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Missing or invalid Authorization header",
        requestId,
      },
    });
  }

  const role = req.user.role;
  if (role !== "ADMIN" && role !== "FINANCE_CHECKER") {
    return res.status(403).json({
      error: {
        code: "FORBIDDEN",
        message: "You do not have permission to access this resource",
        requestId,
      },
    });
  }

  const parsed = parseAdminSearchQuery((req.query ?? {}) as Record<string, unknown>);
  if (!parsed.ok) {
    return res.status(400).json({
      error: {
        code: "INVALID_QUERY",
        message: parsed.message,
        requestId,
      },
    });
  }

  const { q, limit } = parsed;
  const isAdmin = role === "ADMIN";
  const allowedEntities = allowedEntitiesForRole(role);
  const normalizedUuid = UUID_RE.test(q) ? q.toLowerCase() : null;
  const ticketMatch = TICKET_NUMBER_RE.exec(q);
  const parsedTicketNumber = ticketMatch ? Number.parseInt(ticketMatch[1], 10) : null;

  try {
    const paymentOr: Prisma.PaymentIntentWhereInput[] = [
      { providerRef: { contains: q, mode: "insensitive" } },
    ];
    if (normalizedUuid) {
      paymentOr.push({ paymentIntentId: normalizedUuid });
    }

    const settlementOr: Prisma.SettlementRunWhereInput[] = [
      { periodMonth: { contains: q, mode: "insensitive" } },
      { status: { contains: q, mode: "insensitive" } },
    ];
    if (normalizedUuid) {
      settlementOr.push({ settlementRunId: normalizedUuid });
    }

    const paymentsPromise = prisma.paymentIntent.findMany({
      where: { OR: paymentOr },
      orderBy: { createdAt: "desc" },
      take: limit,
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

    const settlementsPromise = prisma.settlementRun.findMany({
      where: { OR: settlementOr },
      orderBy: [{ periodMonth: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: {
        settlementRunId: true,
        periodMonth: true,
        status: true,
        createdAt: true,
      },
    });

    // FINANCE_CHECKER MUST NEVER query users, classes, or support tickets.
    const usersPromise = isAdmin
      ? (() => {
          const userOr: Prisma.UserWhereInput[] = [
            { displayName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ];
          if (normalizedUuid) {
            userOr.push({ userId: normalizedUuid });
          }
          return prisma.user.findMany({
            where: {
              role: { in: ["TUTOR", "STUDENT"] },
              OR: userOr,
            },
            orderBy: { createdAt: "desc" },
            take: limit,
            // STRICT explicit select: never fetch settings, KYC docs, phone, DOB, passport, or OAuth data.
            select: {
              userId: true,
              displayName: true,
              email: true,
              role: true,
              isActive: true,
            },
          });
        })()
      : Promise.resolve([]);

    const classesPromise = isAdmin
      ? (() => {
          const classOr: Prisma.ClassWhereInput[] = [
            { title: { contains: q, mode: "insensitive" } },
          ];
          if (normalizedUuid) {
            classOr.push(
              { classId: normalizedUuid },
              { tutorUserId: normalizedUuid },
            );
          }
          return prisma.class.findMany({
            where: {
              isDemo: false,
              OR: classOr,
            },
            orderBy: { createdAt: "desc" },
            take: limit,
            select: {
              classId: true,
              title: true,
              status: true,
              tutorUserId: true,
            },
          });
        })()
      : Promise.resolve([]);

    const ticketsPromise = isAdmin
      ? (() => {
          const ticketOr: Prisma.SupportTicketWhereInput[] = [
            { subject: { contains: q, mode: "insensitive" } },
          ];
          if (normalizedUuid) {
            ticketOr.push({ ticketId: normalizedUuid });
          }
          if (parsedTicketNumber !== null && parsedTicketNumber >= 1) {
            ticketOr.push({ ticketNumber: parsedTicketNumber });
          }
          return prisma.supportTicket.findMany({
            where: { OR: ticketOr },
            orderBy: { createdAt: "desc" },
            take: limit,
            select: {
              ticketId: true,
              ticketNumber: true,
              subject: true,
              status: true,
              awaitingSupport: true,
            },
          });
        })()
      : Promise.resolve([]);

    const [paymentRows, settlementRows, userRows, classRows, ticketRows] =
      await Promise.all([
        paymentsPromise,
        settlementsPromise,
        usersPromise,
        classesPromise,
        ticketsPromise,
      ]);

    const body: AdminSearchResponse = {
      query: q,
      limit,
      role,
      allowedEntities,
      results: {
        payments: paymentRows.map((row) => ({
          paymentIntentId: row.paymentIntentId,
          providerRef: row.providerRef ?? null,
          status: row.status,
          method: row.method,
          amountSatang: toNonNegativeSafeSatang(row.amountMinor),
          paidAt: row.paidAt ? row.paidAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          href: `/reconciliation?view=payments&issue=ALL&days=180&q=${encodeURIComponent(row.paymentIntentId)}`,
        })),
        settlements: settlementRows.map((row) => ({
          settlementRunId: row.settlementRunId,
          periodMonth: row.periodMonth,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          href: `/settlements/${encodeURIComponent(row.settlementRunId)}`,
        })),
        users: isAdmin
          ? userRows.map((row) => ({
              userId: row.userId,
              displayName: row.displayName ?? null,
              email: row.email ?? null,
              role: row.role,
              isActive: Boolean(row.isActive),
              href: `/users/${encodeURIComponent(row.userId)}`,
            }))
          : [],
        classes: isAdmin
          ? classRows.map((row) => ({
              classId: row.classId,
              title: row.title,
              status: row.status,
              tutorUserId: row.tutorUserId,
              href: `/classes?q=${encodeURIComponent(row.classId)}`,
            }))
          : [],
        tickets: isAdmin
          ? ticketRows.map((row) => ({
              ticketId: row.ticketId,
              ticketNumber: row.ticketNumber,
              subject: row.subject,
              status: row.status,
              awaitingSupport: Boolean(row.awaitingSupport),
              href: `/support/tickets/${encodeURIComponent(row.ticketId)}`,
            }))
          : [],
      },
    };

    return res.status(200).json(body);
  } catch (error) {
    logger.error("Admin Global Search Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not execute admin global search",
        requestId,
      },
    });
  }
}
