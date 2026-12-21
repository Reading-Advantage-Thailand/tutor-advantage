import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/cn";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  backHref?: string;
  backLabel?: string;
  /** Data-bearing date caption (e.g., Tutor "วันเสาร์ที่ 21 ธ.ค. 2569") — never decorative kicker. */
  dateCaption?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Clean page header with NO decorative uppercase eyebrows/kickers.
 * Balanced Thai heading (`text-wrap: balance`).
 */
export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  backHref,
  backLabel = "ย้อนกลับ",
  dateCaption,
  meta,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-2", className)}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav aria-label="ตำแหน่งหน้า" className="flex flex-wrap items-center gap-1 text-[13px] text-fg-subtle">
          {breadcrumbs.map((crumb, idx) => (
            <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
              {idx > 0 ? <ChevronRight className="size-3.5" aria-hidden="true" /> : null}
              {crumb.href ? (
                <a
                  href={crumb.href}
                  className="text-fg-muted hover:text-brand-fg hover:underline focus-visible:outline-3 focus-visible:outline-focus-ring rounded-[4px]"
                >
                  {crumb.label}
                </a>
              ) : (
                <span className="text-fg font-medium" aria-current="page">
                  {crumb.label}
                </span>
              )}
            </span>
          ))}
        </nav>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          {backHref ? (
            <a
              href={backHref}
              aria-label={backLabel}
              className="mt-0.5 inline-flex size-[var(--touch-min,44px)] shrink-0 items-center justify-center rounded-full text-fg hover:bg-press focus-visible:outline-3 focus-visible:outline-focus-ring"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </a>
          ) : null}
          <div className="min-w-0">
            {dateCaption ? (
              <p className="font-sans text-[13px] font-medium leading-[1.4] text-fg-subtle">
                {dateCaption}
              </p>
            ) : null}
            <h1 className="font-heading text-[24px] sm:text-[28px] font-bold leading-[1.3] text-fg [text-wrap:balance]">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-1 font-sans text-[15px] leading-[1.6] text-fg-muted [text-wrap:balance]">
                {subtitle}
              </p>
            ) : null}
            {meta ? <div className="mt-2">{meta}</div> : null}
          </div>
        </div>

        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
