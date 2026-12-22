import { describe, expect, it } from "vitest";
import { decideAccess } from "../../lib/routes";
import {
  QUICK_ACTION_SPECS,
  allowedSearchEntitiesForRole,
  buildSearchResultGroups,
  isSafeAdminHref,
  quickActionsForRole,
  type AdminSearchResponse,
} from "./commandPaletteModel";

const SAMPLE_SEARCH_RESPONSE: AdminSearchResponse = {
  query: "test",
  limit: 5,
  role: "ADMIN",
  allowedEntities: ["payments", "settlements", "users", "classes", "tickets"],
  results: {
    payments: [
      {
        paymentIntentId: "5eed0000-0000-4000-8000-000000000101",
        providerRef: "chrg_test_123456",
        status: "SUCCESS",
        method: "PROMPTPAY",
        amountSatang: 150000,
        paidAt: "2026-12-20T04:00:00.000Z",
        createdAt: "2026-12-20T03:55:00.000Z",
        href: "/reconciliation?view=payments&issue=ALL&days=180&q=5eed0000-0000-4000-8000-000000000101",
      },
    ],
    settlements: [
      {
        settlementRunId: "5eed0000-0000-4000-8000-000000000202",
        periodMonth: "2026-11",
        status: "SUBMITTED",
        createdAt: "2026-12-01T00:00:00.000Z",
        href: "/settlements/5eed0000-0000-4000-8000-000000000202",
      },
    ],
    users: [
      {
        userId: "5eed0000-0000-4000-8000-000000000303",
        displayName: "ครูสมชาย ใจดี",
        email: "somchai@example.com",
        role: "TUTOR",
        isActive: true,
        href: "/users/5eed0000-0000-4000-8000-000000000303",
      },
    ],
    classes: [
      {
        classId: "5eed0000-0000-4000-8000-000000000404",
        title: "English Phonics ป.1",
        status: "OPEN",
        tutorUserId: "5eed0000-0000-4000-8000-000000000303",
        href: "/classes?q=5eed0000-0000-4000-8000-000000000404",
      },
    ],
    tickets: [
      {
        ticketId: "5eed0000-0000-4000-8000-000000000505",
        ticketNumber: 42,
        subject: "ยังไม่ได้รับหนังสือเรียน",
        status: "OPEN",
        awaitingSupport: true,
        href: "/support/tickets/5eed0000-0000-4000-8000-000000000505",
      },
    ],
  },
};

describe("AdminCommandPalette role gating", () => {
  it("never exposes ADMIN-only quick actions to FINANCE_CHECKER", () => {
    const actions = quickActionsForRole("FINANCE_CHECKER", false);
    const hrefs = actions.map((a) => a.href);
    expect(hrefs).toEqual([
      "/settlements?status=SUBMITTED",
      "/fraud?status=ACTIVE",
      "/operations/exceptions?status=UNRESOLVED",
      "/adjustments?status=PENDING",
    ]);
    for (const action of actions) {
      expect(decideAccess(action.href, "FINANCE_CHECKER", { devRoutes: false }), action.href).toBe("allow");
    }
    for (const restricted of ["/users", "/support/tickets", "/coupons", "/discount-codes", "/classes", "/voice-operations"]) {
      expect(hrefs.some((href) => href.startsWith(restricted)), restricted).toBe(false);
    }
  });

  it("allows every declared quick action for ADMIN", () => {
    const actions = quickActionsForRole("ADMIN", false);
    expect(actions.length).toBe(QUICK_ACTION_SPECS.length);
    for (const action of actions) {
      expect(decideAccess(action.href, "ADMIN", { devRoutes: false }), action.href).toBe("allow");
    }
  });

  it("returns empty actions for non-admin or anonymous roles", () => {
    expect(quickActionsForRole("TUTOR", true)).toEqual([]);
    expect(quickActionsForRole("STUDENT", true)).toEqual([]);
    expect(quickActionsForRole("FINANCE_MAKER", true)).toEqual([]);
    expect(quickActionsForRole(null, true)).toEqual([]);
    expect(quickActionsForRole(undefined, false)).toEqual([]);
  });
});

describe("AdminCommandPalette live global search model", () => {
  it("matches exact entity allowlist per role", () => {
    expect(allowedSearchEntitiesForRole("ADMIN")).toEqual(["payments", "settlements", "users", "classes", "tickets"]);
    expect(allowedSearchEntitiesForRole("FINANCE_CHECKER")).toEqual(["payments", "settlements"]);
    expect(allowedSearchEntitiesForRole("TUTOR")).toEqual([]);
    expect(allowedSearchEntitiesForRole("STUDENT")).toEqual([]);
    expect(allowedSearchEntitiesForRole(null)).toEqual([]);
  });

  it("validates safe internal relative hrefs only", () => {
    expect(isSafeAdminHref("/reconciliation?view=payments")).toBe(true);
    expect(isSafeAdminHref("/users/123")).toBe(true);
    expect(isSafeAdminHref("//evil.example.com")).toBe(false);
    expect(isSafeAdminHref("https://evil.example.com")).toBe(false);
    expect(isSafeAdminHref("javascript:alert(1)")).toBe(false);
    expect(isSafeAdminHref("/users/123\nSet-Cookie: bad")).toBe(false);
    expect(isSafeAdminHref(null)).toBe(false);
  });

  it("builds all 5 formatted entity groups for ADMIN with verified hrefs", () => {
    const groups = buildSearchResultGroups(SAMPLE_SEARCH_RESPONSE, "ADMIN", false);
    expect(groups.map((g) => g.entity)).toEqual(["payments", "settlements", "users", "classes", "tickets"]);

    const [payments, settlements, users, classes, tickets] = groups;
    expect(payments.items[0].label).toContain("฿1,500.00");
    expect(payments.items[0].label).toContain("chrg_test_123456");
    expect(payments.items[0].badge).toBe("ชำระแล้ว");
    expect(payments.items[0].subtitle).toContain("พร้อมเพย์");

    expect(settlements.items[0].label).toContain("พฤศจิกายน 2569");
    expect(settlements.items[0].badge).toBe("รออนุมัติ");

    expect(users.items[0].label).toBe("ครูสมชาย ใจดี");
    expect(users.items[0].subtitle).toContain("somchai@example.com");

    expect(classes.items[0].label).toBe("English Phonics ป.1");
    expect(classes.items[0].badge).toBe("เปิดรับสมัคร");

    expect(tickets.items[0].label).toBe("#42 ยังไม่ได้รับหนังสือเรียน");
    expect(tickets.items[0].subtitle).toContain("รอทีมงานตอบ");
    expect(tickets.items[0].badge).toBe("รอทีมงาน");

    for (const group of groups) {
      for (const item of group.items) {
        expect(decideAccess(item.href, "ADMIN", { devRoutes: false }), item.href).toBe("allow");
      }
    }
  });

  it("strictly strips ADMIN-only entities and unauthorized hrefs for FINANCE_CHECKER", () => {
    const groups = buildSearchResultGroups(SAMPLE_SEARCH_RESPONSE, "FINANCE_CHECKER", false);
    expect(groups.map((g) => g.entity)).toEqual(["payments", "settlements"]);
    for (const group of groups) {
      for (const item of group.items) {
        expect(decideAccess(item.href, "FINANCE_CHECKER", { devRoutes: false }), item.href).toBe("allow");
      }
    }

    // Even if a payment item somehow carried an unauthorized or malicious href, it must be dropped.
    const tampered: AdminSearchResponse = {
      ...SAMPLE_SEARCH_RESPONSE,
      role: "FINANCE_CHECKER",
      allowedEntities: ["payments", "settlements"],
      results: {
        ...SAMPLE_SEARCH_RESPONSE.results,
        payments: [
          { ...SAMPLE_SEARCH_RESPONSE.results.payments[0], href: "/users/5eed0000-0000-4000-8000-000000000303" },
          { ...SAMPLE_SEARCH_RESPONSE.results.payments[0], paymentIntentId: "xss", href: "javascript:alert(1)" },
        ],
        settlements: [],
      },
    };
    expect(buildSearchResultGroups(tampered, "FINANCE_CHECKER", false)).toEqual([]);
  });
});
