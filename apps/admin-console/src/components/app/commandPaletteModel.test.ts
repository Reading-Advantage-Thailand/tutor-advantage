import { describe, expect, it } from "vitest";
import { decideAccess } from "../../lib/routes";
import { QUICK_ACTION_SPECS, quickActionsForRole } from "./commandPaletteModel";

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
