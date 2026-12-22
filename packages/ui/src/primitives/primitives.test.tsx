// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BookOpen, Home } from "lucide-react";
import { ThemeVolumeProvider } from "../lib/volume";
import { Button } from "./Button";
import { SurfaceCard } from "./SurfaceCard";
import { StatusBadge } from "./StatusBadge";
import { Chip } from "./Chip";
import { StatStrip } from "./StatStrip";
import { Notice } from "./Notice";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { CommandPalette } from "./CommandPalette";
import { ConfirmDialog } from "./ConfirmDialog";
import { DataTable } from "./DataTable";
import { CountTabs } from "./CountTabs";
import { TabBar } from "./TabBar";

afterEach(cleanup);

describe("@tutor-advantage/ui primitives", () => {
  it("renders Button clay/flat per volume and keeps official LINE exception", () => {
    const { rerender } = render(
      <ThemeVolumeProvider volume="student">
        <Button>เริ่มเรียน</Button>
      </ThemeVolumeProvider>,
    );
    expect(screen.getByRole("button", { name: "เริ่มเรียน" }).getAttribute("data-surface")).toBe("clay");

    rerender(
      <ThemeVolumeProvider volume="admin">
        <Button>บันทึก</Button>
      </ThemeVolumeProvider>,
    );
    expect(screen.getByRole("button", { name: "บันทึก" }).getAttribute("data-surface")).toBe("flat");

    rerender(
      <ThemeVolumeProvider volume="student">
        <Button variant="line">เข้าสู่ระบบด้วย LINE</Button>
      </ThemeVolumeProvider>,
    );
    const lineBtn = screen.getByRole("button", { name: "เข้าสู่ระบบด้วย LINE" });
    expect(lineBtn.className).toContain("bg-line-green");
    expect(lineBtn.className).toContain("text-on-line");
  });

  it("renders Button loading state with aria-busy and prevents click", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        กำลังบันทึก
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "กำลังบันทึก" });
    expect(btn.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders SurfaceCard flat by default and interactive shadow only when interactive", () => {
    const { rerender } = render(<SurfaceCard data-testid="card">เนื้อหา</SurfaceCard>);
    expect(screen.getByTestId("card").className).toContain("shadow-[var(--shadow-card)]");
    expect(screen.getByTestId("card").className).not.toContain("shadow-[var(--shadow-tap)]");

    rerender(
      <SurfaceCard data-testid="card" interactive>
        กดได้
      </SurfaceCard>,
    );
    expect(screen.getByTestId("card").className).toContain("shadow-[var(--shadow-tap)]");
  });

  it("renders StatusBadge with Thai label and tone marker", () => {
    const { container } = render(<StatusBadge tone="success" label="ผ่านแล้ว" />);
    expect(screen.getByText("ผ่านแล้ว")).toBeTruthy();
    expect(container.querySelector("[data-status-tone='success']")).toBeTruthy();
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders Chip filter with aria-pressed and sun reward marker", () => {
    const onPress = vi.fn();
    const { container } = render(
      <>
        <Chip variant="filter" selected onPress={onPress}>
          ทั้งหมด
        </Chip>
        <Chip variant="sun" size="sm">
          +1 ดาว
        </Chip>
      </>,
    );
    const filterBtn = screen.getByRole("button", { name: "ทั้งหมด" });
    expect(filterBtn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(filterBtn);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-reward-group='sunshine']")).toBeTruthy();
  });

  it("renders StatStrip risk cell and Notice with proper ARIA role", () => {
    render(
      <>
        <StatStrip items={[{ label: "รายการผิดปกติ", value: 3, risk: true }]} />
        <Notice tone="info" title="กำลังซิงก์" />
        <Notice tone="danger" title="โหลดข้อมูลไม่สำเร็จ" />
      </>,
    );
    expect(screen.getByText("3").className).toContain("text-danger-fg");
    expect(screen.getByRole("status").textContent).toContain("กำลังซิงก์");
    expect(screen.getByRole("alert").textContent).toContain("โหลดข้อมูลไม่สำเร็จ");
  });

  it("hides Reedy in EmptyState and ErrorState on admin volume", () => {
    const { container } = render(
      <ThemeVolumeProvider volume="admin">
        <EmptyState title="ไม่มีงานค้าง" description="ทุกคำร้องดำเนินการครบแล้ว" />
        <ErrorState title="เกิดข้อผิดพลาด" cause="ไม่สามารถเชื่อมต่อได้" onRetry={vi.fn()} />
      </ThemeVolumeProvider>,
    );
    expect(container.querySelector("[data-mood]")).toBeNull();
  });

  it("navigates CommandPalette via keyboard arrows, Enter, and Escape", () => {
    const onSelect1 = vi.fn();
    const onSelect2 = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        groups={[
          {
            heading: "การเงิน",
            items: [
              { id: "rev", label: "ภาพรวม", onSelect: onSelect1 },
              { id: "settle", label: "รอบจ่ายเงินครู", onSelect: onSelect2 },
            ],
          },
        ]}
      />,
    );

    const input = screen.getByRole("combobox");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect2).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("preserves skipClientFilter server groups and keeps static items usable while loading or showing statusMessage", () => {
    const onSelectServer = vi.fn();
    const onSelectStatic = vi.fn();
    const onOpenChange = vi.fn();

    const { rerender } = render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        searchValue="chrg_test_999"
        onSearchChange={vi.fn()}
        loading
        loadingText="กำลังค้นหาข้อมูลในระบบ…"
        groups={[
          {
            heading: "รายการชำระเงิน",
            skipClientFilter: true,
            items: [
              {
                id: "pay-1",
                label: "฿1,500.00",
                subtitle: "ชำระแล้ว · พร้อมเพย์",
                badge: "ชำระแล้ว",
                onSelect: onSelectServer,
              },
            ],
          },
          {
            heading: "ไปที่หน้า",
            items: [
              { id: "nav-rec", label: "ตรวจสอบการชำระเงิน", keywords: ["chrg_test_999"], onSelect: onSelectStatic },
              { id: "nav-other", label: "ตั้งค่า", onSelect: vi.fn() },
            ],
          },
        ]}
      />,
    );

    // Server group bypasses client filter even though query does not appear in label/subtitle
    expect(screen.getByRole("option", { name: /฿1,500\.00/ })).toBeTruthy();
    // Static group remains filtered and visible while loading (not wiped out!)
    expect(screen.getByRole("option", { name: /ตรวจสอบการชำระเงิน/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /ตั้งค่า/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("กำลังค้นหาข้อมูลในระบบ…");

    // Keyboard select works on skipClientFilter server hit
    const input = screen.getByRole("combobox");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelectServer).toHaveBeenCalledTimes(1);

    // Non-blocking statusMessage displays alongside static items when search fails offline
    rerender(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        searchValue="ตรวจสอบ"
        onSearchChange={vi.fn()}
        loading={false}
        statusMessage="ค้นหาข้อมูลระบบไม่สำเร็จชั่วคราว — ยังสามารถเลือกเมนูและทางลัดได้"
        groups={[
          {
            heading: "ไปที่หน้า",
            items: [{ id: "nav-rec", label: "ตรวจสอบการชำระเงิน", onSelect: onSelectStatic }],
          },
        ]}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("ค้นหาข้อมูลระบบไม่สำเร็จชั่วคราว");
    expect(screen.getByRole("option", { name: /ตรวจสอบการชำระเงิน/ })).toBeTruthy();
  });

  it("enforces ConfirmDialog reasonRequired and typeToConfirm guards", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={vi.fn()}
        title="อนุมัติการโอนเงิน"
        consequence="ระบบจะสร้างคำสั่งโอนทันที"
        confirmLabel="อนุมัติการโอน"
        reasonRequired
        typeToConfirm="CONFIRM"
        onConfirm={onConfirm}
      />,
    );

    const confirmBtn = screen.getByRole("button", { name: "อนุมัติการโอน" }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("เหตุผล"), { target: { value: "ตรวจยอดแล้ว" } });
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.change(screen.getByRole("textbox", { name: /CONFIRM/ }), { target: { value: "CONFIRM" } });
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "ตรวจยอดแล้ว" });
  });

  it("sorts and paginates DataTable cleanly", () => {
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();
    render(
      <DataTable
        rows={[
          { id: "1", name: "ห้อง A", amount: 1500 },
          { id: "2", name: "ห้อง B", amount: 3000 },
        ]}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", header: "คลาส", sortable: true, cell: (r) => r.name },
          { key: "amount", header: "ยอด", align: "right", cell: (r) => `฿${r.amount}` },
        ]}
        onSortChange={onSortChange}
        pagination={{ page: 1, pageSize: 10, total: 25, onPageChange }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "คลาส" }));
    expect(onSortChange).toHaveBeenCalledWith({ key: "name", direction: "asc" });
    expect(screen.getByText("1–10 จาก 25 รายการ")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("supports roving keyboard navigation on CountTabs and TabBar active spacer", () => {
    const onChange = vi.fn();
    const { container } = render(
      <>
        <CountTabs
          activeId="all"
          onChange={onChange}
          tabs={[
            { id: "all", label: "ทั้งหมด", count: 12 },
            { id: "open", label: "เปิดรับสมัคร", count: 5 },
          ]}
        />
        <TabBar
          items={[
            { id: "home", label: "เรียน", href: "/dashboard", icon: Home, active: true },
            { id: "practice", label: "ฝึกฝน", href: "/practice", icon: BookOpen, active: false },
          ]}
        />
      </>,
    );

    const tab1 = screen.getByRole("tab", { name: /ทั้งหมด/ });
    fireEvent.keyDown(tab1, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("open");

    expect(container.querySelector("[data-tabbar-spacer]")).toBeTruthy();
    expect(screen.getByRole("link", { name: "เรียน" }).getAttribute("aria-current")).toBe("page");
  });
});
