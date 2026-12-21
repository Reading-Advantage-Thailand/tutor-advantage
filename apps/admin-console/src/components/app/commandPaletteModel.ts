import { routesForRole, type AdminRole } from "../../lib/routes";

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
