// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DailyPaymentPoint } from "./AdminSummary";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import {
  DailyPaymentsChart,
  computeNiceAxisMaxSatang,
  formatBangkokDateKey,
  formatCompactBahtAxis,
  parseBangkokDateKey,
  summarizeDailyPayments,
} from "./DailyPaymentsChart";

function make30Days(overrides: Record<number, { count: number; amountSatang: number }> = {}): DailyPaymentPoint[] {
  const startMs = Date.UTC(2026, 10, 23, 5, 0, 0); // 2026-11-23 12:00 ICT
  return Array.from({ length: 30 }, (_, index) => {
    const d = new Date(startMs + index * 86_400_000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const ov = overrides[index];
    return {
      date: `${yyyy}-${mm}-${dd}`,
      count: ov?.count ?? 0,
      amountSatang: ov?.amountSatang ?? 0,
    };
  });
}

afterEach(cleanup);

describe("DailyPaymentsChart helpers", () => {
  it("parses and formats Bangkok ICT date keys deterministically", () => {
    expect(parseBangkokDateKey("2026-12-22")).not.toBeNull();
    expect(formatBangkokDateKey("2026-12-22", "medium")).toBe("22 ธ.ค. 2569");
    expect(formatBangkokDateKey("2026-12-22", "short")).toBe("22 ธ.ค.");
    expect(parseBangkokDateKey("2026-02-31")).toBeNull();
    expect(parseBangkokDateKey("not-a-date")).toBeNull();
  });

  it("computes integer satang summary, peak day, and nice Y-axis ticks", () => {
    const points = make30Days({
      5: { count: 2, amountSatang: 150_050 },
      18: { count: 7, amountSatang: 1_240_025 },
      29: { count: 1, amountSatang: 99_925 },
    });
    const summary = summarizeDailyPayments(points);
    expect(summary.totalAmountSatang).toBe(1_490_000);
    expect(summary.totalCount).toBe(10);
    expect(summary.peakIndex).toBe(18);
    expect(summary.maxAmountSatang).toBe(1_240_025);
    expect(summary.scaleMaxSatang).toBe(2_000_000); // ฿20,000 nice ceiling for ฿12,400.25

    expect(computeNiceAxisMaxSatang(0)).toBe(100_000);
    expect(formatCompactBahtAxis(0)).toBe("฿0");
    expect(formatCompactBahtAxis(50_000)).toBe("฿500");
    expect(formatCompactBahtAxis(2_000_000)).toBe("฿20K");
  });
});

describe("DailyPaymentsChart component", () => {
  it("renders 30 bars, accessible summary, no Reedy mascot, and updates tooltip on hover, keyboard, and stepper buttons", () => {
    const points = make30Days({
      0: { count: 3, amountSatang: 450_000 },
      14: { count: 5, amountSatang: 925_050 },
      29: { count: 2, amountSatang: 300_000 },
    });

    const { container } = render(<DailyPaymentsChart points={points} />);

    // Never renders Reedy mascot in Admin Console
    expect(container.querySelector("[data-mood]")).toBeNull();

    // 30 daily bars rendered
    const bars = container.querySelectorAll("[data-bar-index]");
    expect(bars.length).toBe(30);

    // Defaults to latest day (index 29: 22 ธ.ค. 2569)
    const tooltip = screen.getByTestId("daily-payments-tooltip");
    expect(tooltip.textContent).toContain("22 ธ.ค. 2569");
    expect(tooltip.textContent).toContain("฿3,000.00");
    expect(tooltip.textContent).toContain("2 รายการ");

    // Hovering bar 14 updates tooltip with exact Bangkok date, count, and satang-formatted baht
    fireEvent.mouseEnter(bars[14]);
    expect(tooltip.textContent).toContain("7 ธ.ค. 2569");
    expect(tooltip.textContent).toContain("฿9,250.50");
    expect(tooltip.textContent).toContain("5 รายการ");

    // Keyboard roving slider navigation (Home -> index 0, ArrowRight -> index 1, End -> index 29, ArrowLeft -> index 28)
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider.getAttribute("aria-valuenow")).toBe("1");
    expect(tooltip.textContent).toContain("23 พ.ย. 2569");
    expect(tooltip.textContent).toContain("฿4,500.00");
    expect(tooltip.textContent).toContain("3 รายการ");

    // Prev button disabled at index 0; Next button moves to index 1
    const prevBtn = screen.getByRole("button", { name: "ดูยอดชำระวันก่อนหน้า" }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: "ดูยอดชำระวันถัดไป" }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(slider.getAttribute("aria-valuenow")).toBe("2");
    expect(tooltip.textContent).toContain("24 พ.ย. 2569");
    expect(tooltip.textContent).toContain("฿0.00");

    fireEvent.keyDown(slider, { key: "End" });
    expect(slider.getAttribute("aria-valuenow")).toBe("30");
    expect(nextBtn.disabled).toBe(true);

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider.getAttribute("aria-valuenow")).toBe("29");
  });

  it("shows calm Thai empty banner when all 30 days are zero while preserving timeline", () => {
    const points = make30Days();
    const { container } = render(<DailyPaymentsChart points={points} />);

    expect(container.querySelectorAll("[data-bar-index]").length).toBe(30);
    expect(screen.getByText("ยังไม่มียอดชำระสำเร็จในช่วง 30 วันที่ผ่านมา")).toBeTruthy();
    expect(screen.getByTestId("daily-payments-tooltip").textContent).toContain("฿0.00");
  });
});
