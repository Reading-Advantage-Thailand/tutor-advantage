"use client";

import {
  cloneElement,
  isValidElement,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../lib/cn";
import { useThemeVolume } from "../lib/volume";
import { LineIcon } from "../icons/LineIcon";

export type ButtonVariant =
  | "primary"
  | "tonal"
  | "outline"
  | "ghost"
  | "reward"
  | "warning"
  | "danger"
  | "onInk"
  | "line";

export type ButtonSurface = "auto" | "clay" | "flat";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  surface?: ButtonSurface;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  asChild?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const FLAT_VARIANT: Record<Exclude<ButtonVariant, "line">, string> = {
  primary: "bg-brand-solid text-on-brand hover:bg-brand-solid-pressed active:bg-brand-solid-pressed",
  tonal: "bg-brand-soft text-brand-soft-fg hover:brightness-95 active:brightness-95",
  outline: "bg-surface text-fg border-[1.5px] border-field-border hover:bg-surface-muted active:bg-press",
  ghost: "bg-transparent text-brand-fg hover:bg-press active:bg-press",
  reward: "bg-accent-solid text-on-accent shadow-[inset_0_0_0_1.5px_var(--accent-edge)] hover:brightness-95",
  warning: "bg-warning-solid text-on-warning shadow-[inset_0_0_0_1.5px_var(--accent-edge)] hover:brightness-95",
  danger: "bg-danger-solid text-on-danger hover:brightness-95",
  onInk: "bg-white/12 text-ink-fg border border-white/28 hover:bg-white/18 active:bg-white/20",
};

const CLAY_VARIANT: Record<Exclude<ButtonVariant, "line">, string> = {
  primary:
    "bg-brand-solid text-on-brand shadow-[0_var(--ledge)_0_var(--brand-solid-edge),inset_0_2px_0_rgb(255_255_255/0.16)] active:translate-y-[calc(var(--ledge)-1px)] active:shadow-[0_1px_0_var(--brand-solid-edge)] hover:bg-brand-solid-pressed",
  tonal:
    "bg-brand-soft text-brand-soft-fg shadow-[0_var(--ledge-sm)_0_var(--brand-soft-border)] active:translate-y-[calc(var(--ledge-sm)-1px)] active:shadow-[0_1px_0_var(--brand-soft-border)]",
  outline:
    "bg-surface text-fg border-2 border-field-border shadow-[0_var(--ledge-sm)_0_var(--clay-ledge)] active:translate-y-[calc(var(--ledge-sm)-1px)] active:shadow-[0_1px_0_var(--clay-ledge)]",
  ghost: "bg-transparent text-brand-fg hover:bg-press active:bg-press",
  reward:
    "bg-accent-solid text-on-accent shadow-[0_var(--ledge)_0_var(--accent-edge),inset_0_2px_0_rgb(255_255_255/0.35)] active:translate-y-[calc(var(--ledge)-1px)] active:shadow-[0_1px_0_var(--accent-edge)]",
  warning:
    "bg-warning-solid text-on-warning shadow-[0_var(--ledge-sm)_0_var(--accent-edge)] active:translate-y-[calc(var(--ledge-sm)-1px)] active:shadow-[0_1px_0_var(--accent-edge)]",
  danger:
    "bg-danger-solid text-on-danger shadow-[0_var(--ledge)_0_var(--answer-a-edge)] dark:shadow-none active:translate-y-[calc(var(--ledge)-1px)] active:shadow-[0_1px_0_var(--answer-a-edge)]",
  onInk: "bg-white/12 text-ink-fg border border-white/28 hover:bg-white/18 active:bg-white/20",
};

/**
 * Shared Button supporting `clay`, `flat`, and the official delegated `line` brand exception.
 * React 19 native `ref` prop (no `forwardRef`). Enforces `touch-min` >= 44px (48px on Storytime).
 */
export function Button({
  variant = "primary",
  surface = "auto",
  size = "md",
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  asChild = false,
  className,
  disabled,
  type = "button",
  children,
  ref,
  ...rest
}: ButtonProps) {
  const volume = useThemeVolume();
  const isDisabled = disabled || loading;

  // Official LINE Login brand exception (#06C755, white label, 56px, radius 20, no ledge).
  if (variant === "line") {
    const lineClasses = cn(
      "inline-flex w-full min-h-[56px] items-center justify-start rounded-[20px] bg-line-green pl-1.5 pr-5 text-on-line transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] cursor-pointer select-none",
      "hover:bg-line-green-hover active:bg-line-green-pressed",
      "focus-visible:outline-3 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
      isDisabled && "opacity-45 pointer-events-none cursor-not-allowed",
      className,
    );
    const content = (
      <>
        <span
          aria-hidden="true"
          className="mr-3 grid h-[44px] w-[48px] shrink-0 place-items-center border-r border-black/8"
        >
          {loading ? <Loader2 className="ru-animate-spin size-5" /> : <LineIcon size={24} variant="mono" />}
        </span>
        <span className="font-heading mr-[42px] flex-1 text-center text-[18px] font-semibold leading-[1.3]">
          {children}
        </span>
      </>
    );

    if (asChild && isValidElement(children)) {
      const child = children as ReactElement<{ className?: string; children?: ReactNode }>;
      return cloneElement(child, {
        ...rest,
        className: cn(lineClasses, child.props.className),
        children: (
          <>
            <span
              aria-hidden="true"
              className="mr-3 grid h-[44px] w-[48px] shrink-0 place-items-center border-r border-black/8"
            >
              {loading ? <Loader2 className="ru-animate-spin size-5" /> : <LineIcon size={24} variant="mono" />}
            </span>
            <span className="font-heading mr-[42px] flex-1 text-center text-[18px] font-semibold leading-[1.3]">
              {child.props.children}
            </span>
          </>
        ),
      });
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={lineClasses}
        {...rest}
      >
        {content}
      </button>
    );
  }

  // Resolve clay vs flat per Volume Dial
  const useClay =
    surface === "clay" ||
    (surface === "auto" &&
      (volume === "student" ||
        volume === "storytime" ||
        (volume === "tutor" && variant === "primary")));

  const isAdmin = volume === "admin";
  const isStorytime = volume === "storytime";
  const isKidDisplay = volume === "student" || isStorytime;

  const sizeClasses: Record<ButtonSize, string> = {
    sm: isAdmin
      ? "min-h-[36px] pointer-coarse:min-h-[44px] px-3 text-[13px] rounded-[var(--radius-ctl-sm)]"
      : isStorytime
        ? "min-h-[48px] px-4 text-[15px] rounded-[var(--radius-ctl-sm)]"
        : "min-h-[44px] px-4 text-[15px] rounded-[var(--radius-ctl-sm)]",
    md: isAdmin
      ? "min-h-[36px] pointer-coarse:min-h-[44px] px-4 text-[14px] rounded-[var(--radius-ctl)]"
      : isStorytime
        ? "min-h-[52px] px-6 text-[17px] rounded-[var(--radius-ctl)]"
        : volume === "tutor"
          ? "min-h-[44px] px-5 text-[15px] rounded-[var(--radius-ctl)]"
          : "min-h-[52px] px-6 text-[17px] rounded-[var(--radius-ctl)]",
    lg: isAdmin
      ? "min-h-[44px] px-5 text-[15px] rounded-[var(--radius-ctl)]"
      : "min-h-[56px] px-7 text-[18px] rounded-[20px]",
    icon: isAdmin
      ? "size-[36px] pointer-coarse:size-[44px] p-0 rounded-[var(--radius-ctl)]"
      : isStorytime
        ? "size-[48px] p-0 rounded-full"
        : "size-[44px] p-0 rounded-full",
  };

  const classes = cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap border-0 font-semibold leading-[1.3] select-none cursor-pointer",
    "transition-[transform,box-shadow,background-color,opacity] duration-[var(--duration-press)] ease-[var(--ease-out)]",
    "focus-visible:outline-3 focus-visible:outline-offset-2",
    variant === "onInk" ? "focus-visible:outline-focus-ring-ink" : "focus-visible:outline-focus-ring",
    isKidDisplay && size !== "icon" ? "font-heading" : "font-sans",
    sizeClasses[size],
    useClay ? CLAY_VARIANT[variant] : FLAT_VARIANT[variant],
    fullWidth && "flex w-full",
    isDisabled && "opacity-45 shadow-none translate-y-0 cursor-not-allowed pointer-events-none",
    className,
  );

  if (asChild && isValidElement(children)) {
    const child = children as ReactElement<{ className?: string }>;
    return cloneElement(child, {
      ...rest,
      className: cn(classes, child.props.className),
    });
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-surface={useClay ? "clay" : "flat"}
      data-reward-group={variant === "reward" ? "sunshine" : undefined}
      className={classes}
      {...rest}
    >
      {loading ? (
        <Loader2 className="ru-animate-spin size-[18px] shrink-0" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading ? rightIcon : null}
    </button>
  );
}
