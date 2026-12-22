import { formatPeriodMonth, formatSatang, formatThaiDate, shortId } from "../../lib/format";
import { t } from "../../lib/i18n";
import { decideAccess, isAdminRole, routesForRole, type AdminRole } from "../../lib/routes";
import { statusLabel } from "../../lib/status";

export type AdminSearchEntity = "payments" | "settlements" | "users" | "classes" | "tickets";

export interface AdminSearchPaymentHit {
  paymentIntentId: string;
  providerRef: string | null;
  status: string;
  method: string;
  amountSatang: number;
  paidAt: string | null;
  createdAt: string;
  href: string;
}

export interface AdminSearchSettlementHit {
  settlementRunId: string;
  periodMonth: string;
  status: string;
  createdAt: string;
  href: string;
}

export interface AdminSearchUserHit {
  userId: string;
  displayName: string | null;
  email: string | null;
  role: string;
  isActive: boolean;
  href: string;
}

export interface AdminSearchClassHit {
  classId: string;
  title: string;
  status: string;
  tutorUserId: string;
  href: string;
}

export interface AdminSearchTicketHit {
  ticketId: string;
  ticketNumber: number;
  subject: string;
  status: string;
  awaitingSupport: boolean;
  href: string;
}

/** Locked GET /v1/admin/search response contract. */
export interface AdminSearchResponse {
  query: string;
  limit: number;
  role: AdminRole;
  allowedEntities: AdminSearchEntity[];
  results: {
    payments: AdminSearchPaymentHit[];
    settlements: AdminSearchSettlementHit[];
    users: AdminSearchUserHit[];
    classes: AdminSearchClassHit[];
    tickets: AdminSearchTicketHit[];
  };
}

export interface LiveSearchItemSpec {
  id: string;
  entity: AdminSearchEntity;
  label: string;
  subtitle: string;
  badge?: string;
  href: string;
}

export interface LiveSearchGroupSpec {
  entity: AdminSearchEntity;
  heading: string;
  items: LiveSearchItemSpec[];
}

export const ADMIN_SEARCH_MIN_CHARS = 2;
export const ADMIN_SEARCH_MAX_CHARS = 100;
export const ADMIN_SEARCH_LIMIT = 5;
export const ADMIN_SEARCH_DEBOUNCE_MS = 200;

const ROLE_SEARCH_ENTITIES: Record<AdminRole, readonly AdminSearchEntity[]> = {
  ADMIN: ["payments", "settlements", "users", "classes", "tickets"],
  FINANCE_CHECKER: ["payments", "settlements"],
};

/** Entities permitted for a verified admin session role (strictly matches lib/routes.ts). */
export function allowedSearchEntitiesForRole(role: string | null | undefined): readonly AdminSearchEntity[] {
  if (!isAdminRole(role)) return [];
  return ROLE_SEARCH_ENTITIES[role];
}

/** Reject protocol-relative, external, javascript:, or control-character hrefs. */
export function isSafeAdminHref(href: unknown): href is string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !/[\r\n]/.test(href);
}

function isPermittedHref(href: unknown, role: string | null | undefined, devRoutes: boolean): href is string {
  return isSafeAdminHref(href) && decideAccess(href, role, { devRoutes }) === "allow";
}

function paymentMethodLabel(method: string): string {
  const key = method.toUpperCase();
  if (key === "PROMPTPAY") return t("shell.quickJumpMethodPromptPay");
  if (key === "CARD") return t("shell.quickJumpMethodCard");
  if (key === "DISCOUNT_CODE") return t("shell.quickJumpMethodDiscountCode");
  return method;
}

/**
 * Convert a live `/v1/admin/search` payload into role-gated, route-verified palette groups.
 * Double-gates every entity category AND every individual item `href` against `decideAccess`,
 * so FINANCE_CHECKER can never see or navigate to ADMIN-only entities even on malformed payloads.
 */
export function buildSearchResultGroups(
  response: AdminSearchResponse | null | undefined,
  role: string | null | undefined,
  devRoutes = false,
): LiveSearchGroupSpec[] {
  if (!response?.results || !isAdminRole(role)) return [];
  const allowed = new Set<AdminSearchEntity>(allowedSearchEntitiesForRole(role));
  const groups: LiveSearchGroupSpec[] = [];

  if (allowed.has("payments") && Array.isArray(response.results.payments)) {
    const items: LiveSearchItemSpec[] = [];
    for (const p of response.results.payments) {
      if (!isPermittedHref(p.href, role, devRoutes)) continue;
      const dateStr = formatThaiDate(p.paidAt ?? p.createdAt, "short");
      const subParts = [
        paymentMethodLabel(p.method),
        p.providerRef ? shortId(p.paymentIntentId) : null,
        dateStr || null,
      ].filter((part): part is string => Boolean(part));
      items.push({
        id: `search-payment-${p.paymentIntentId}`,
        entity: "payments",
        label: `${formatSatang(p.amountSatang, { fractionDigits: 2 })} · ${p.providerRef || shortId(p.paymentIntentId)}`,
        subtitle: subParts.join(" · "),
        badge: statusLabel("payment", p.status),
        href: p.href,
      });
    }
    if (items.length > 0) {
      groups.push({ entity: "payments", heading: t("shell.quickJumpGroupPayments"), items });
    }
  }

  if (allowed.has("settlements") && Array.isArray(response.results.settlements)) {
    const items: LiveSearchItemSpec[] = [];
    for (const s of response.results.settlements) {
      if (!isPermittedHref(s.href, role, devRoutes)) continue;
      items.push({
        id: `search-settlement-${s.settlementRunId}`,
        entity: "settlements",
        label: `${t("shell.quickJumpSettlementPrefix")} ${formatPeriodMonth(s.periodMonth)}`,
        subtitle: `${s.periodMonth} · ${shortId(s.settlementRunId)}`,
        badge: statusLabel("settlementRun", s.status),
        href: s.href,
      });
    }
    if (items.length > 0) {
      groups.push({ entity: "settlements", heading: t("shell.quickJumpGroupSettlements"), items });
    }
  }

  if (allowed.has("users") && Array.isArray(response.results.users)) {
    const items: LiveSearchItemSpec[] = [];
    for (const u of response.results.users) {
      if (!isPermittedHref(u.href, role, devRoutes)) continue;
      const cleanName = u.displayName?.trim() || "";
      const label = cleanName || u.email || shortId(u.userId);
      const subParts = [
        cleanName && u.email ? u.email : null,
        shortId(u.userId),
        !u.isActive ? statusLabel("account", "SUSPENDED") : null,
      ].filter((part): part is string => Boolean(part));
      items.push({
        id: `search-user-${u.userId}`,
        entity: "users",
        label,
        subtitle: subParts.join(" · "),
        badge: statusLabel("userRole", u.role),
        href: u.href,
      });
    }
    if (items.length > 0) {
      groups.push({ entity: "users", heading: t("shell.quickJumpGroupUsers"), items });
    }
  }

  if (allowed.has("classes") && Array.isArray(response.results.classes)) {
    const items: LiveSearchItemSpec[] = [];
    for (const c of response.results.classes) {
      if (!isPermittedHref(c.href, role, devRoutes)) continue;
      items.push({
        id: `search-class-${c.classId}`,
        entity: "classes",
        label: c.title,
        subtitle: shortId(c.classId),
        badge: statusLabel("classStatus", c.status),
        href: c.href,
      });
    }
    if (items.length > 0) {
      groups.push({ entity: "classes", heading: t("shell.quickJumpGroupClasses"), items });
    }
  }

  if (allowed.has("tickets") && Array.isArray(response.results.tickets)) {
    const items: LiveSearchItemSpec[] = [];
    for (const tk of response.results.tickets) {
      if (!isPermittedHref(tk.href, role, devRoutes)) continue;
      const subParts = [
        tk.awaitingSupport ? t("shell.quickJumpAwaitingSupport") : null,
        shortId(tk.ticketId),
      ].filter((part): part is string => Boolean(part));
      items.push({
        id: `search-ticket-${tk.ticketId}`,
        entity: "tickets",
        label: `#${tk.ticketNumber} ${tk.subject}`,
        subtitle: subParts.join(" · "),
        badge: statusLabel("ticket", tk.status),
        href: tk.href,
      });
    }
    if (items.length > 0) {
      groups.push({ entity: "tickets", heading: t("shell.quickJumpGroupTickets"), items });
    }
  }

  return groups;
}

export interface QuickActionSpec {
  id: string;
  labelKey:
    | "shell.quickJumpActionSettlements"
    | "shell.quickJumpActionFraud"
    | "shell.quickJumpActionExceptions"
    | "shell.quickJumpActionAdjustments"
    | "shell.quickJumpActionVerifications"
    | "shell.quickJumpActionTickets"
    | "shell.quickJumpActionCoupons"
    | "shell.quickJumpActionDiscountCodes"
    | "shell.quickJumpActionClasses"
    | "shell.quickJumpActionVoice";
  subtitleKey:
    | "shell.quickJumpActionSettlementsSub"
    | "shell.quickJumpActionFraudSub"
    | "shell.quickJumpActionExceptionsSub"
    | "shell.quickJumpActionAdjustmentsSub"
    | "shell.quickJumpActionVerificationsSub"
    | "shell.quickJumpActionTicketsSub"
    | "shell.quickJumpActionCouponsSub"
    | "shell.quickJumpActionDiscountCodesSub"
    | "shell.quickJumpActionClassesSub"
    | "shell.quickJumpActionVoiceSub";
  href: string;
  roles: readonly AdminRole[];
  keywords: readonly string[];
}

const BOTH: readonly AdminRole[] = ["ADMIN", "FINANCE_CHECKER"];
const ADMIN: readonly AdminRole[] = ["ADMIN"];

export const QUICK_ACTION_SPECS: readonly QuickActionSpec[] = [
  {
    id: "act-settlements-submitted",
    labelKey: "shell.quickJumpActionSettlements",
    subtitleKey: "shell.quickJumpActionSettlementsSub",
    href: "/settlements?status=SUBMITTED",
    roles: BOTH,
    keywords: ["settlement", "submitted", "approve", "รอบจ่าย", "รออนุมัติ"],
  },
  {
    id: "act-fraud-active",
    labelKey: "shell.quickJumpActionFraud",
    subtitleKey: "shell.quickJumpActionFraudSub",
    href: "/fraud?status=ACTIVE",
    roles: BOTH,
    keywords: ["fraud", "active", "risk", "ความเสี่ยง", "ทุจริต"],
  },
  {
    id: "act-exceptions-unresolved",
    labelKey: "shell.quickJumpActionExceptions",
    subtitleKey: "shell.quickJumpActionExceptionsSub",
    href: "/operations/exceptions?status=UNRESOLVED",
    roles: BOTH,
    keywords: ["exception", "unresolved", "ผิดปกติ"],
  },
  {
    id: "act-adjustments-pending",
    labelKey: "shell.quickJumpActionAdjustments",
    subtitleKey: "shell.quickJumpActionAdjustmentsSub",
    href: "/adjustments?status=PENDING",
    roles: BOTH,
    keywords: ["adjustment", "pending", "ปรับยอด", "รออนุมัติ"],
  },
  {
    id: "act-verifications",
    labelKey: "shell.quickJumpActionVerifications",
    subtitleKey: "shell.quickJumpActionVerificationsSub",
    href: "/users?role=TUTOR&verification=REVIEW",
    roles: ADMIN,
    keywords: ["kyc", "verify", "tutor", "review", "ยืนยันตัวตน"],
  },
  {
    id: "act-tickets",
    labelKey: "shell.quickJumpActionTickets",
    subtitleKey: "shell.quickJumpActionTicketsSub",
    href: "/support/tickets",
    roles: ADMIN,
    keywords: ["tickets", "support", "คำร้อง"],
  },
  {
    id: "act-coupons",
    labelKey: "shell.quickJumpActionCoupons",
    subtitleKey: "shell.quickJumpActionCouponsSub",
    href: "/coupons",
    roles: ADMIN,
    keywords: ["coupon", "create", "คูปอง"],
  },
  {
    id: "act-discount-codes-create",
    labelKey: "shell.quickJumpActionDiscountCodes",
    subtitleKey: "shell.quickJumpActionDiscountCodesSub",
    href: "/discount-codes?create=1",
    roles: ADMIN,
    keywords: ["discount", "code", "create", "โค้ดส่วนลด", "สร้าง"],
  },
  {
    id: "act-classes",
    labelKey: "shell.quickJumpActionClasses",
    subtitleKey: "shell.quickJumpActionClassesSub",
    href: "/classes",
    roles: ADMIN,
    keywords: ["classes", "storytime", "attendance", "คลาส", "นิทาน"],
  },
  {
    id: "act-voice-ops",
    labelKey: "shell.quickJumpActionVoice",
    subtitleKey: "shell.quickJumpActionVoiceSub",
    href: "/voice-operations",
    roles: ADMIN,
    keywords: ["voice", "ai", "cost", "usd", "ฝึกเสียง"],
  },
];

/**
 * Filter quick actions strictly against the verified session role and route map.
 */
export function quickActionsForRole(role: string | null | undefined, devRoutes = false): QuickActionSpec[] {
  const allowedPrefixes = routesForRole(role, { devRoutes }).map((r) => r.href);
  if (allowedPrefixes.length === 0) return [];
  return QUICK_ACTION_SPECS.filter((action) => {
    const pathname = action.href.split("?")[0] || "/";
    return (
      role !== null &&
      role !== undefined &&
      action.roles.includes(role as AdminRole) &&
      allowedPrefixes.some((prefix) => (prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`)))
    );
  });
}
