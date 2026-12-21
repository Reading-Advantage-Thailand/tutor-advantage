"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { cn } from "../lib/cn";
import { Skeleton } from "./Skeleton";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortable?: boolean;
  /** Pin first identity column on horizontal scroll. */
  sticky?: boolean;
  /** Hide below `md` when table collapses to stacked mobile rows. */
  hideOnMobile?: boolean;
  cell: (row: T) => ReactNode;
}

export interface DataTableSort {
  key: string;
  direction: "asc" | "desc";
}

export interface DataTablePagination {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sort?: DataTableSort;
  onSortChange?: (sort: DataTableSort) => void;
  selectedRowId?: string;
  onRowClick?: (row: T) => void;
  density?: "default" | "compact";
  visibleColumns?: string[];
  pagination?: DataTablePagination;
  emptyState?: ReactNode;
  loading?: boolean;
  stickyFirstColumn?: boolean;
  className?: string;
}

/**
 * Standardized DataTable inside one `SurfaceCard`.
 * - Sticky header (`--surface-muted`), `aria-sort`, right-aligned tabular numbers.
 * - Mobile (`< md`) collapses cleanly to stacked list cards (zero horizontal page scroll).
 * - Built-in footer pagination (`"1–10 จาก 41 รายการ"`).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  selectedRowId,
  onRowClick,
  density = "default",
  visibleColumns,
  pagination,
  emptyState,
  loading = false,
  stickyFirstColumn = false,
  className,
}: DataTableProps<T>) {
  const activeCols = visibleColumns
    ? columns.filter((col) => visibleColumns.includes(col.key))
    : columns;

  const rowHeight =
    density === "compact"
      ? "h-[var(--row-h-compact,40px)]"
      : "h-[var(--row-h,52px)] pointer-coarse:h-[var(--row-h-touch,56px)]";

  const handleSort = (key: string) => {
    if (!onSortChange) return;
    const nextDir: "asc" | "desc" =
      sort?.key === key && sort.direction === "asc" ? "desc" : "asc";
    onSortChange({ key, direction: nextDir });
  };

  const pageCount = pagination
    ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize))
    : 1;
  const startIdx = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.pageSize + 1 : 0;
  const endIdx = pagination
    ? Math.min(pagination.total, pagination.page * pagination.pageSize)
    : rows.length;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--radius-card)] border-[var(--ring-card)] border-clay-rim bg-surface shadow-[var(--shadow-card)]",
        className,
      )}
    >
      {loading ? (
        <div className="space-y-3 p-4">
          <Skeleton shape="line" height={24} />
          <Skeleton shape="row" count={4} />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-6">{emptyState}</div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left font-sans text-[14px]">
              <thead className="sticky top-0 z-10 bg-surface-muted">
                <tr className="border-b border-hairline">
                  {activeCols.map((col, idx) => {
                    const isSorted = sort?.key === col.key;
                    const ariaSort = col.sortable
                      ? isSorted
                        ? sort?.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                      : undefined;
                    const sticky = col.sticky || (stickyFirstColumn && idx === 0);
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={ariaSort}
                        className={cn(
                          "h-10 whitespace-nowrap px-4 text-[13px] font-semibold leading-[1.4] text-fg-muted",
                          col.align === "right" && "text-right",
                          sticky && "sticky left-0 z-20 bg-surface-muted",
                        )}
                      >
                        {col.sortable && onSortChange ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={cn(
                              "inline-flex items-center gap-1 hover:text-fg focus-visible:outline-3 focus-visible:outline-focus-ring rounded-[4px]",
                              col.align === "right" && "flex-row-reverse",
                            )}
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sort?.direction === "asc" ? (
                                <ArrowUp className="size-3.5" aria-hidden="true" />
                              ) : (
                                <ArrowDown className="size-3.5" aria-hidden="true" />
                              )
                            ) : (
                              <ChevronsUpDown className="size-3.5 opacity-60" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const id = rowKey(row);
                  const selected = selectedRowId === id;
                  return (
                    <tr
                      key={id}
                      data-selected={selected ? "true" : undefined}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        "border-b border-hairline last:border-b-0 transition-colors",
                        rowHeight,
                        selected ? "bg-row-selected" : "hover:bg-row-hover",
                        onRowClick && "cursor-pointer",
                      )}
                    >
                      {activeCols.map((col, idx) => {
                        const sticky = col.sticky || (stickyFirstColumn && idx === 0);
                        return (
                          <td
                            key={col.key}
                            className={cn(
                              "px-4 py-2 text-fg leading-[1.5]",
                              col.align === "right" && "text-right tabular-nums",
                              sticky &&
                                cn(
                                  "sticky left-0",
                                  selected ? "bg-row-selected" : "bg-surface",
                                ),
                            )}
                          >
                            {col.cell(row)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked card rows (zero horizontal scroll) */}
          <ul className="divide-y divide-hairline md:hidden">
            {rows.map((row) => {
              const id = rowKey(row);
              const selected = selectedRowId === id;
              const mobileCols = activeCols.filter((c) => !c.hideOnMobile);
              return (
                <li
                  key={id}
                  data-selected={selected ? "true" : undefined}
                  className={cn(selected ? "bg-row-selected" : undefined)}
                >
                  <div
                    role={onRowClick ? "button" : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      "flex flex-col gap-1.5 px-4 py-3 text-[14px]",
                      onRowClick && "cursor-pointer hover:bg-row-hover focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:-outline-offset-3",
                    )}
                  >
                    {mobileCols.map((col, idx) => (
                      <div key={col.key} className="flex items-center justify-between gap-2">
                        {idx > 0 ? (
                          <span className="text-[12px] text-fg-subtle">{col.header}</span>
                        ) : null}
                        <div className={cn(idx === 0 ? "font-semibold text-fg" : "text-fg-muted tabular-nums")}>
                          {col.cell(row)}
                        </div>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Footer Pagination */}
      {pagination ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-4 py-2.5 text-[13px] text-fg-muted">
          <span className="tabular-nums">
            {pagination.total === 0
              ? "0 รายการ"
              : `${startIdx}–${endIdx} จาก ${pagination.total} รายการ`}
          </span>
          <div className="flex items-center gap-2">
            {pagination.onPageSizeChange ? (
              <select
                aria-label="จำนวนต่อหน้า"
                value={pagination.pageSize}
                onChange={(e) => pagination.onPageSizeChange?.(Number(e.target.value))}
                className="h-8 w-[72px] rounded-[var(--radius-ctl-sm)] border border-field-border bg-surface px-2 text-[13px] text-fg tabular-nums"
              >
                {(pagination.pageSizeOptions ?? [10, 25, 50]).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : null}
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="หน้าก่อนหน้า"
                disabled={pagination.page <= 1}
                onClick={() => pagination.onPageChange(pagination.page - 1)}
                className="inline-flex size-8 pointer-coarse:size-11 items-center justify-center rounded-[var(--radius-ctl-sm)] text-fg hover:bg-press disabled:opacity-40 disabled:pointer-events-none"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <span
                aria-current="page"
                className="inline-flex min-w-8 h-8 items-center justify-center rounded-[var(--radius-ctl-sm)] bg-brand-soft px-2 font-semibold text-brand-soft-fg tabular-nums"
              >
                {pagination.page}/{pageCount}
              </span>
              <button
                type="button"
                aria-label="หน้าถัดไป"
                disabled={pagination.page >= pageCount}
                onClick={() => pagination.onPageChange(pagination.page + 1)}
                className="inline-flex size-8 pointer-coarse:size-11 items-center justify-center rounded-[var(--radius-ctl-sm)] text-fg hover:bg-press disabled:opacity-40 disabled:pointer-events-none"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
