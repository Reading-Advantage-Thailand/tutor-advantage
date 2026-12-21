import { describe, expect, it } from "vitest";
import {
  MORE_ITEMS,
  NAV_ITEMS,
  TAB_ITEMS,
  getActiveNavItem,
  getBackHref,
  getDefaultTitle,
  isMoreActive,
  isNavItemActive,
  isSectionRoot,
} from "./navigation";

const byId = (id: string) => NAV_ITEMS.find((item) => item.id === id)!;

describe("navigation config", () => {
  it("has 4 v2 tab items (วันนี้, คลาสเรียน, รายได้, ข้อความ) + profile drawer containing the rest", () => {
    expect(TAB_ITEMS.map((item) => item.id)).toEqual(["home", "classes", "earnings", "chat"]);
    expect(MORE_ITEMS.map((item) => item.id)).toEqual(["schedule", "demo", "network", "performance", "support", "settings"]);
    expect(new Set(NAV_ITEMS.map((item) => item.href)).size).toBe(NAV_ITEMS.length);
  });

  it("gives the two long labels a short rail label that is part of the full label", () => {
    expect(NAV_ITEMS.filter((item) => item.railLabel).map((item) => item.id)).toEqual(["demo", "support"]);
    for (const item of NAV_ITEMS) {
      if (!item.railLabel) continue;
      // The link's accessible name stays `label`, so the visible short text must be in it (WCAG 2.5.3).
      expect(item.label.startsWith(item.railLabel)).toBe(true);
      expect(item.railLabel.length).toBeLessThan(item.label.length);
    }
  });
});

describe("isNavItemActive / getActiveNavItem", () => {
  it("matches home only exactly", () => {
    expect(isNavItemActive(byId("home"), "/dashboard")).toBe(true);
    expect(isNavItemActive(byId("home"), "/dashboard/")).toBe(true);
    expect(isNavItemActive(byId("home"), "/dashboard/classes")).toBe(false);
  });

  it("matches sections by path segment, not string prefix", () => {
    expect(isNavItemActive(byId("chat"), "/dashboard/chat/abc")).toBe(true);
    expect(isNavItemActive(byId("chat"), "/dashboard/chatter")).toBe(false);
    expect(getActiveNavItem("/dashboard/classes/auction?x=1")?.id).toBe("classes");
  });

  it("treats lesson routes as part of classes", () => {
    expect(getActiveNavItem("/lesson/123/select")?.id).toBe("classes");
  });

  it("flags the profile/more drawer for secondary sections", () => {
    expect(isMoreActive("/dashboard/schedule")).toBe(true);
    expect(isMoreActive("/dashboard/support/new")).toBe(true);
    expect(isMoreActive("/dashboard/network")).toBe(true);
    expect(isMoreActive("/dashboard/earnings")).toBe(false);
  });
});

describe("app bar helpers", () => {
  it("knows section roots and back targets", () => {
    expect(isSectionRoot("/dashboard/classes")).toBe(true);
    expect(isSectionRoot("/dashboard/classes/new")).toBe(false);
    expect(getBackHref("/dashboard/classes")).toBeNull();
    expect(getBackHref("/dashboard")).toBeNull();
    expect(getBackHref("/dashboard/classes/123")).toBe("/dashboard/classes");
    expect(getBackHref("/dashboard/chat/abc/")).toBe("/dashboard/chat");
    expect(getBackHref("/dashboard/support/new")).toBe("/dashboard/support");
    expect(getBackHref("/dashboard/support")).toBeNull();
  });

  it("uses the section label as default title", () => {
    expect(getDefaultTitle("/dashboard/classes/123")).toBe(byId("classes").label);
    expect(getDefaultTitle("/somewhere")).toBe("Tutor Advantage");
  });
});
