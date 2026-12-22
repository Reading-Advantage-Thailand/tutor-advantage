// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LayoutDashboard, ReceiptText, Users } from "lucide-react";
import type { AdminRole } from "../../lib/routes";
import type { AdminSearchResponse } from "./commandPaletteModel";

const pushMock = vi.fn();
const setThemeMock = vi.fn();
const setOpenMock = vi.fn();
const apiGetMock = vi.fn();

let shellState: {
  user: { userId: string; role: AdminRole; email: string } | null;
  devRoutes: boolean;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
} = {
  user: { userId: "admin-1", role: "ADMIN", email: "admin@example.com" },
  devRoutes: false,
  commandPaletteOpen: true,
  setCommandPaletteOpen: setOpenMock,
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: setThemeMock }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
  },
}));

vi.mock("./AdminSummary", () => ({
  useWorkQueues: () => ({
    settlements: 2,
    adjustments: 0,
    verifications: 1,
    tutorApprovals: 0,
    exceptions: 0,
    fraudFlags: 0,
    tickets: 1,
  }),
}));

vi.mock("./ShellContext", () => ({
  useShell: () => shellState,
}));

vi.mock("./navigation", () => ({
  NAV_GROUP_LABELS: {
    finance: "การเงิน",
    operations: "งานปฏิบัติการ",
    users: "ผู้ใช้และความเสี่ยง",
    settings: "ตั้งค่า",
    dev: "นักพัฒนา",
  },
  navItemsFor: (role: string | null | undefined) => {
    const base = [
      { id: "overview", href: "/", label: "ภาพรวม", group: "finance", icon: LayoutDashboard, roles: ["ADMIN", "FINANCE_CHECKER"] },
      { id: "settlements", href: "/settlements", label: "รอบจ่ายเงินครู", group: "finance", icon: ReceiptText, badge: "settlements", roles: ["ADMIN", "FINANCE_CHECKER"] },
    ];
    if (role === "ADMIN") {
      base.push({ id: "users", href: "/users", label: "ผู้ใช้งาน", group: "users", icon: Users, badge: "verifications", roles: ["ADMIN"] });
    }
    return base;
  },
}));

import { AdminCommandPalette } from "./AdminCommandPalette";

const ADMIN_RESPONSE: AdminSearchResponse = {
  query: "chrg_live",
  limit: 5,
  role: "ADMIN",
  allowedEntities: ["payments", "settlements", "users", "classes", "tickets"],
  results: {
    payments: [
      {
        paymentIntentId: "5eed0000-0000-4000-8000-000000000101",
        providerRef: "chrg_live_987",
        status: "SUCCESS",
        method: "PROMPTPAY",
        amountSatang: 249900,
        paidAt: "2026-12-21T05:00:00.000Z",
        createdAt: "2026-12-21T04:59:00.000Z",
        href: "/reconciliation?view=payments&issue=ALL&days=180&q=5eed0000-0000-4000-8000-000000000101",
      },
    ],
    settlements: [],
    users: [
      {
        userId: "5eed0000-0000-4000-8000-000000000303",
        displayName: "ครูมะลิ",
        email: "mali@example.com",
        role: "TUTOR",
        isActive: true,
        href: "/users/5eed0000-0000-4000-8000-000000000303",
      },
    ],
    classes: [],
    tickets: [
      {
        ticketId: "5eed0000-0000-4000-8000-000000000505",
        ticketNumber: 88,
        subject: "ใบเสร็จหาย",
        status: "OPEN",
        awaitingSupport: true,
        href: "/support/tickets/5eed0000-0000-4000-8000-000000000505",
      },
    ],
  },
};

describe("AdminCommandPalette live search integration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pushMock.mockReset();
    setThemeMock.mockReset();
    setOpenMock.mockReset();
    apiGetMock.mockReset();
    shellState = {
      user: { userId: "admin-1", role: "ADMIN", email: "admin@example.com" },
      devRoutes: false,
      commandPaletteOpen: true,
      setCommandPaletteOpen: setOpenMock,
    };
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("debounces 200ms, skips < 2 chars, renders live server results, and navigates via keyboard Enter", async () => {
    apiGetMock.mockResolvedValueOnce(ADMIN_RESPONSE);

    render(<AdminCommandPalette />);
    const input = screen.getByRole("combobox");

    // 1 character must not fire API
    fireEvent.change(input, { target: { value: "c" } });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(apiGetMock).not.toHaveBeenCalled();

    // 2+ characters debounces for 200ms
    fireEvent.change(input, { target: { value: "chrg_live" } });
    await act(async () => {
      vi.advanceTimersByTime(199);
    });
    expect(apiGetMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(apiGetMock).toHaveBeenCalledTimes(1);
    expect(apiGetMock).toHaveBeenCalledWith(
      "/v1/admin/search",
      expect.objectContaining({
        query: { q: "chrg_live", limit: 5 },
        signal: expect.any(AbortSignal),
      }),
    );

    // Server-matched results render even for entities whose display label doesn't contain "chrg_live"
    expect(screen.getByRole("option", { name: /฿2,499\.00/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /ครูมะลิ/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /#88 ใบเสร็จหาย/ })).toBeTruthy();

    // ArrowDown to second option (ครูมะลิ) and press Enter
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(pushMock).toHaveBeenCalledWith("/users/5eed0000-0000-4000-8000-000000000303");
    expect(setOpenMock).toHaveBeenCalledWith(false);
  });

  it("aborts stale requests and ignores out-of-order responses", async () => {
    let resolveFirst!: (value: AdminSearchResponse) => void;
    let firstSignal!: AbortSignal;
    let resolveSecond!: (value: AdminSearchResponse) => void;

    apiGetMock
      .mockImplementationOnce((_path: string, opts: { signal: AbortSignal }) => {
        firstSignal = opts.signal;
        return new Promise<AdminSearchResponse>((res) => {
          resolveFirst = res;
        });
      })
      .mockImplementationOnce(() => {
        return new Promise<AdminSearchResponse>((res) => {
          resolveSecond = res;
        });
      });

    render(<AdminCommandPalette />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "ab" } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(apiGetMock).toHaveBeenCalledTimes(1);
    expect(firstSignal.aborted).toBe(false);

    // User types more before first request resolves
    fireEvent.change(input, { target: { value: "abc" } });
    expect(firstSignal.aborted).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(apiGetMock).toHaveBeenCalledTimes(2);

    // Resolve second request first
    await act(async () => {
      resolveSecond({
        ...ADMIN_RESPONSE,
        query: "abc",
        results: { ...ADMIN_RESPONSE.results, payments: [], tickets: [] },
      });
    });
    expect(screen.getByRole("option", { name: /ครูมะลิ/ })).toBeTruthy();

    // Late resolution of aborted first request must be ignored
    await act(async () => {
      resolveFirst({
        ...ADMIN_RESPONSE,
        query: "ab",
        results: { ...ADMIN_RESPONSE.results, users: [] },
      });
    });
    expect(screen.getByRole("option", { name: /ครูมะลิ/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /฿2,499\.00/ })).toBeNull();
  });

  it("keeps static route jumps usable and shows non-blocking notice when search fails offline", async () => {
    apiGetMock.mockRejectedValueOnce(new Error("Network error"));

    render(<AdminCommandPalette />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "รอบจ่าย" } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    // Inline fallback message shown while static route jump remains selectable
    expect(screen.getByRole("status").textContent).toContain("ค้นหาข้อมูลระบบไม่สำเร็จชั่วคราว");
    const staticOption = screen.getByRole("option", { name: /รอบจ่ายเงินครู/ });
    expect(staticOption).toBeTruthy();
    fireEvent.click(staticOption);
    expect(pushMock).toHaveBeenCalledWith("/settlements");
  });

  it("enforces FINANCE_CHECKER RBAC on placeholder and live results", async () => {
    shellState = {
      ...shellState,
      user: { userId: "checker-1", role: "FINANCE_CHECKER", email: "checker@example.com" },
    };
    // Simulate a response containing admin-only records to verify client defense-in-depth
    apiGetMock.mockResolvedValueOnce(ADMIN_RESPONSE);

    render(<AdminCommandPalette />);
    const input = screen.getByRole("combobox");
    expect(input.getAttribute("placeholder")).not.toContain("ผู้ใช้");
    expect(input.getAttribute("placeholder")).not.toContain("คลาส");

    fireEvent.change(input, { target: { value: "chrg_live" } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByRole("option", { name: /฿2,499\.00/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /ครูมะลิ/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /#88 ใบเสร็จหาย/ })).toBeNull();
  });
});
