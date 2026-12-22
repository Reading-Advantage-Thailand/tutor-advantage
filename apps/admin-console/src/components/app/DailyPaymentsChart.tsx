"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { formatCompactNumber, formatNumber, formatSatang, formatThaiDate, type ThaiDateStyle } from "../../lib/format";
import { cn } from "../../lib/utils";
import { dashboard } from "../../locales/th/dashboard";
import type { DailyPaymentPoint } from "./AdminSummary";

function fillVars(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

const ISO_DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parse a Bangkok calendar-day key ("YYYY-MM-DD") to noon ICT (+07:00) so
 * `formatThaiDate(..., style)` renders the identical Bangkok day regardless of host TZ.
 */
export function parseBangkokDateKey(dateKey: string): Date | null {
  const match = ISO_DATE_KEY.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(`${dateKey}T12:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  // Guard against calendar rollovers like 2026-02-31.
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() + 1 !== month || parsed.getUTCDate() !== day) {
    return null;
  }
  return parsed;
}

/** Format an ICT "YYYY-MM-DD" key using Admin Console Buddhist-era Thai dates. */
export function formatBangkokDateKey(dateKey: string, style: ThaiDateStyle = "medium"): string {
  const parsed = parseBangkokDateKey(dateKey);
  return parsed ? formatThaiDate(parsed, style) : dateKey;
}

/**
 * Compact Y-axis label in Thai Baht (e.g. 0 -> "฿0", 50_000 -> "฿500", 1_250_000 -> "฿12.5K").
 * Uses integer satang conversion only for clean display ticks.
 */
export function formatCompactBahtAxis(amountSatang: number): string {
  if (!Number.isFinite(amountSatang) || amountSatang <= 0) return "฿0";
  const baht = amountSatang / 100;
  if (baht < 1000) return formatSatang(amountSatang, { fractionDigits: 0 });
  return `฿${formatCompactNumber(baht)}`;
}

/** Compute a clean Y-axis ceiling in integer satang (1-2-5 nice step progression). */
export function computeNiceAxisMaxSatang(maxSatang: number): number {
  if (!Number.isFinite(maxSatang) || maxSatang <= 0) return 100_000; // ฿1,000 baseline when empty
  const maxBaht = Math.ceil(maxSatang / 100);
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, maxBaht)));
  const normalized = maxBaht / magnitude;
  const niceFactor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return niceFactor * magnitude * 100;
}

export interface DailyPaymentsSummary {
  totalAmountSatang: number;
  totalCount: number;
  avgAmountSatang: number;
  maxAmountSatang: number;
  peakIndex: number;
  scaleMaxSatang: number;
}

/** Aggregate 30-day integer satang totals without floating-point accumulation drift. */
export function summarizeDailyPayments(points: readonly DailyPaymentPoint[]): DailyPaymentsSummary {
  let totalSatangBig = BigInt(0);
  let totalCount = 0;
  let maxAmountSatang = 0;
  let peakIndex = -1;

  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const satang = Number.isFinite(point.amountSatang) && point.amountSatang > 0 ? Math.trunc(point.amountSatang) : 0;
    const count = Number.isFinite(point.count) && point.count > 0 ? Math.trunc(point.count) : 0;
    totalSatangBig += BigInt(satang);
    totalCount += count;
    if (satang > maxAmountSatang) {
      maxAmountSatang = satang;
      peakIndex = i;
    }
  }

  const totalAmountSatang = Number(totalSatangBig);
  const avgAmountSatang = points.length > 0 ? Math.round(totalAmountSatang / points.length) : 0;
  const scaleMaxSatang = computeNiceAxisMaxSatang(maxAmountSatang);

  return {
    totalAmountSatang,
    totalCount,
    avgAmountSatang,
    maxAmountSatang,
    peakIndex,
    scaleMaxSatang,
  };
}

export interface DailyPaymentsChartProps {
  points: readonly DailyPaymentPoint[];
  id?: string;
  className?: string;
}

/**
 * Crisp, zero-dependency 30-day daily successful payments bar chart for Admin Overview.
 * Uses Admin semantic CSS tokens exclusively, Asia/Bangkok ICT dates, integer satang
 * totals, roving keyboard slider + pointer scrub + >=44px mobile day steppers, and
 * WCAG 2.1 AA contrast in both Light and Dark modes.
 */
export function DailyPaymentsChart({ points, id = "overview-daily-payments", className }: DailyPaymentsChartProps) {
  const summaryId = useId();
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(() => Math.max(0, points.length - 1));

  const summary = useMemo(() => summarizeDailyPayments(points), [points]);

  if (points.length === 0) return null;

  const safeIndex = Math.min(Math.max(activeIndex, 0), points.length - 1);
  const activePoint = points[safeIndex];
  const peakPoint = summary.peakIndex >= 0 ? points[summary.peakIndex] : null;
  const isAllZero = summary.totalAmountSatang === 0 && summary.totalCount === 0;

  const startDateShort = formatBangkokDateKey(points[0].date, "short");
  const endDateShort = formatBangkokDateKey(points[points.length - 1].date, "short");
  const activeDateMedium = formatBangkokDateKey(activePoint.date, "medium");
  const activeAmountText = formatSatang(activePoint.amountSatang, { fractionDigits: 2 });
  const activeDayAnnouncement = fillVars(dashboard.dailyPaymentsDaySummary, {
    date: activeDateMedium,
    amount: activeAmountText,
    count: formatNumber(activePoint.count),
  });

  const srSummary =
    isAllZero || !peakPoint
      ? fillVars(dashboard.dailyPaymentsSrSummaryEmpty, {
          startDate: startDateShort,
          endDate: endDateShort,
        })
      : fillVars(dashboard.dailyPaymentsSrSummary, {
          startDate: startDateShort,
          endDate: endDateShort,
          totalAmount: formatSatang(summary.totalAmountSatang, { fractionDigits: 2 }),
          totalCount: formatNumber(summary.totalCount),
          avgAmount: formatSatang(summary.avgAmountSatang, { fractionDigits: 0 }),
          peakDate: formatBangkokDateKey(peakPoint.date, "medium"),
          peakAmount: formatSatang(peakPoint.amountSatang, { fractionDigits: 2 }),
        });

  const handlePlotKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, Math.min(prev, points.length - 1) - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(points.length - 1, Math.max(prev, 0) + 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(points.length - 1);
    }
  };

  const inspectClientX = (clientX: number) => {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    const idx = Math.min(points.length - 1, Math.max(0, Math.floor(ratio * points.length)));
    setActiveIndex(idx);
  };

  const midIndex = Math.floor((points.length - 1) / 2);
  const q1Index = Math.floor((points.length - 1) / 3);
  const q3Index = Math.floor(((points.length - 1) * 2) / 3);

  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 id={id} className="text-base leading-normal font-semibold text-fg">
            {dashboard.dailyPaymentsTitle}
          </h2>
          <p className="mt-0.5 text-sm leading-[1.6] text-fg-muted">{dashboard.dailyPaymentsDescription}</p>
        </div>
        <Link
          href="/reconciliation"
          className="inline-flex min-h-11 items-center gap-1 rounded-(--radius-ctl) px-2.5 text-sm leading-[1.6] font-medium text-fg-muted transition-colors hover:bg-press hover:text-fg md:min-h-8"
        >
          <span>{dashboard.dailyPaymentsViewReconciliation}</span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </div>

      <div className="card overflow-hidden p-4 sm:p-5">
        <p id={summaryId} className="sr-only">
          {srSummary}
        </p>

        {/* Summary totals + active day tooltip inspector */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="text-xl leading-[1.35] font-semibold text-fg tabular sm:text-2xl">
              {formatSatang(summary.totalAmountSatang, { fractionDigits: 2 })}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-[1.6] text-fg-muted tabular">
              <span>{fillVars(dashboard.dailyPaymentsTotalCount, { count: formatNumber(summary.totalCount) })}</span>
              <span aria-hidden="true" className="text-fg-subtle">
                ·
              </span>
              <span>
                {fillVars(dashboard.dailyPaymentsDailyAvg, {
                  amount: formatSatang(summary.avgAmountSatang, { fractionDigits: 0 }),
                })}
              </span>
              {peakPoint && peakPoint.amountSatang > 0 ? (
                <>
                  <span aria-hidden="true" className="text-fg-subtle">
                    ·
                  </span>
                  <span>
                    {fillVars(dashboard.dailyPaymentsPeak, {
                      amount: formatSatang(peakPoint.amountSatang, { fractionDigits: 0 }),
                      date: formatBangkokDateKey(peakPoint.date, "short"),
                    })}
                  </span>
                </>
              ) : null}
            </p>
          </div>

          <div
            role="status"
            aria-live="polite"
            data-testid="daily-payments-tooltip"
            className="flex min-w-0 items-center justify-between gap-3 rounded-(--radius-ctl) border border-clay-rim bg-surface-muted px-3 py-2 lg:shrink-0"
          >
            <div className="min-w-0">
              <div className="truncate text-xs leading-[1.6] font-medium text-fg-muted tabular">{activeDateMedium}</div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular">
                <span className="text-sm leading-[1.6] font-semibold text-fg">{activeAmountText}</span>
                <span className="text-xs leading-[1.6] text-fg-subtle">
                  {fillVars(dashboard.countUnit, { count: formatNumber(activePoint.count) })}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={dashboard.dailyPaymentsPrevDay}
                disabled={safeIndex <= 0}
                onClick={() => setActiveIndex((prev) => Math.max(0, Math.min(prev, points.length - 1) - 1))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-(--radius-ctl-sm) border border-hairline bg-surface text-fg-muted transition-colors hover:bg-row-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 md:min-h-8 md:min-w-8"
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={dashboard.dailyPaymentsNextDay}
                disabled={safeIndex >= points.length - 1}
                onClick={() => setActiveIndex((prev) => Math.min(points.length - 1, Math.max(prev, 0) + 1))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-(--radius-ctl-sm) border border-hairline bg-surface text-fg-muted transition-colors hover:bg-row-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 md:min-h-8 md:min-w-8"
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Responsive bar chart plot */}
        <div className="mt-4 flex min-w-0 items-stretch gap-2 sm:gap-3">
          <div
            aria-hidden="true"
            className="flex w-12 shrink-0 flex-col justify-between text-right text-xs leading-[1.6] text-fg-subtle tabular sm:w-14"
          >
            <span className="truncate">{formatCompactBahtAxis(summary.scaleMaxSatang)}</span>
            <span className="truncate">{formatCompactBahtAxis(Math.round(summary.scaleMaxSatang / 2))}</span>
            <span>฿0</span>
          </div>

          <div
            ref={plotRef}
            tabIndex={0}
            role="slider"
            aria-orientation="horizontal"
            aria-label={dashboard.dailyPaymentsChartAria}
            aria-describedby={summaryId}
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={safeIndex + 1}
            aria-valuetext={activeDayAnnouncement}
            onKeyDown={handlePlotKeyDown}
            onPointerDown={(e) => inspectClientX(e.clientX)}
            onPointerMove={(e) => {
              if (e.buttons === 1 || e.pointerType === "mouse") {
                inspectClientX(e.clientX);
              }
            }}
            className="relative h-[156px] min-w-0 flex-1 rounded-(--radius-ctl-sm) focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:h-[180px]"
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
              preserveAspectRatio="none"
            >
              <line x1="0" y1="0.5" x2="100%" y2="0.5" stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <line x1="0" y1="50%" x2="100%" y2="50%" stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <line x1="0" y1="99.5%" x2="100%" y2="99.5%" stroke="var(--hairline-strong)" />
            </svg>

            <div
              className="relative z-10 grid h-full w-full items-end gap-[2px] sm:gap-1"
              style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            >
              {points.map((point, index) => {
                const isActive = index === safeIndex;
                const heightPct =
                  point.amountSatang > 0 && summary.scaleMaxSatang > 0
                    ? Math.max(4, Math.min(100, Math.round((point.amountSatang / summary.scaleMaxSatang) * 100)))
                    : 0;
                const title = fillVars(dashboard.dailyPaymentsDaySummary, {
                  date: formatBangkokDateKey(point.date, "medium"),
                  amount: formatSatang(point.amountSatang, { fractionDigits: 2 }),
                  count: formatNumber(point.count),
                });

                return (
                  <div
                    key={point.date}
                    data-date={point.date}
                    data-bar-index={index}
                    data-active={isActive ? "true" : undefined}
                    title={title}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => setActiveIndex(index)}
                    className={cn(
                      "relative flex h-full min-w-0 cursor-pointer flex-col justify-end rounded-t-[4px] transition-colors",
                      isActive ? "bg-row-hover" : "hover:bg-row-hover",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "block w-full rounded-t-[3px] transition-colors",
                        point.amountSatang > 0
                          ? isActive
                            ? "bg-brand-solid"
                            : "bg-chart-1"
                          : isActive
                            ? "h-[3px] bg-brand-solid"
                            : "h-[2px] bg-hairline-strong",
                      )}
                      style={point.amountSatang > 0 ? { height: `${heightPct}%` } : undefined}
                    />
                  </div>
                );
              })}
            </div>

            {isAllZero ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-3">
                <span className="rounded-(--radius-ctl-sm) border border-hairline bg-surface px-3 py-1.5 text-center text-xs leading-[1.6] text-fg-muted">
                  {dashboard.dailyPaymentsEmpty}
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* X-axis Bangkok date anchors */}
        <div
          aria-hidden="true"
          className="mt-1.5 flex items-center justify-between gap-2 pl-14 text-xs leading-[1.6] text-fg-subtle tabular sm:pl-[68px]"
        >
          <span className="whitespace-nowrap">{startDateShort}</span>
          {points.length >= 15 ? (
            <span className="hidden whitespace-nowrap sm:inline">
              {formatBangkokDateKey(points[q1Index].date, "short")}
            </span>
          ) : null}
          {points.length >= 3 ? (
            <span className="whitespace-nowrap sm:hidden">
              {formatBangkokDateKey(points[midIndex].date, "short")}
            </span>
          ) : null}
          {points.length >= 15 ? (
            <span className="hidden whitespace-nowrap sm:inline">
              {formatBangkokDateKey(points[q3Index].date, "short")}
            </span>
          ) : null}
          <span className="whitespace-nowrap">{endDateShort}</span>
        </div>
      </div>
    </section>
  );
}
