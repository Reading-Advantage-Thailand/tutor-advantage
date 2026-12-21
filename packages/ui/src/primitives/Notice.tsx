import type { ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../lib/cn";

export type NoticeTone = "info" | "success" | "warning" | "danger";

export interface NoticeProps {
  tone: NoticeTone;
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  href?: string;
  onDismiss?: () => void;
  className?: string;
}

const TONE_CLASS: Record<NoticeTone, string> = {
  info: "bg-info-bg border-info-border text-info-fg",
  success: "bg-success-bg border-success-border text-success-fg",
  warning: "bg-warning-bg border-warning-border text-warning-fg",
  danger: "bg-danger-bg border-danger-border text-danger-fg",
};

const DEFAULT_ICON: Record<NoticeTone, LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

/**
 * Full-bordered semantic callout notice (NO one-sided left-border accent bar!).
 * Uses `role="status"` for info/success and `role="alert"` for warning/danger.
 */
export function Notice({
  tone,
  title,
  description,
  icon,
  action,
  href,
  onDismiss,
  className,
}: NoticeProps) {
  const Icon = icon ?? DEFAULT_ICON[tone];
  const role = tone === "warning" || tone === "danger" ? "alert" : "status";

  const body = (
    <>
      <Icon className="mt-0.5 size-5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-sans text-[15px] font-semibold leading-[1.45]">{title}</p>
        {description ? (
          <p className="mt-0.5 font-sans text-[14px] leading-[1.6] opacity-95">{description}</p>
        ) : null}
        {action ? <div className="mt-2.5">{action}</div> : null}
      </div>
      {href ? <ChevronRight className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="ปิดข้อความแจ้งเตือน"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-press focus-visible:outline-3 focus-visible:outline-focus-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </>
  );

  const classes = cn(
    "flex items-start gap-3 rounded-[var(--radius-card)] border px-4 py-3.5",
    TONE_CLASS[tone],
    href && "no-underline transition-colors hover:brightness-97 focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
    className,
  );

  if (href) {
    return (
      <a href={href} role={role} className={classes}>
        {body}
      </a>
    );
  }

  return (
    <div role={role} className={classes}>
      {body}
    </div>
  );
}
