"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent } from "react";
import { CircleUserRound, Map, MessageSquareText, Sparkles, type LucideIcon } from "lucide-react";
import { getActiveTab, type TabRoot } from "@/components/mobile/navigation";
import { useLiff } from "@/components/providers/LiffProvider";
import { useCachedResource } from "@/lib/cachedResource";
import type { DashboardSummary } from "@/lib/enrollmentStatus";
import { t } from "@/lib/i18n";
import { dashboardResourceKey, fetchDashboardSummary } from "@/lib/resourceKeys";
import { cn } from "@/lib/utils";
import { useSoundEffects } from "@tutor-advantage/ui/hooks/useSoundEffects";

interface TabItem {
  href: TabRoot;
  label: string;
  ariaLabel: string;
  icon: LucideIcon;
}

const TABS: TabItem[] = [
  { href: "/dashboard", label: t("app.navHome"), ariaLabel: "เรียน · หน้าหลักเส้นทางการเรียนรู้", icon: Map },
  { href: "/practice", label: t("app.navPractice"), ariaLabel: "ฝึกฝน · ฝึกพูด นิทาน และเกมทบทวน", icon: Sparkles },
  { href: "/classes", label: t("app.navClasses"), ariaLabel: "คลาสและแชท · คลาสเรียนและข้อความจากครู", icon: MessageSquareText },
  { href: "/profile", label: t("app.navProfile"), ariaLabel: "ฉัน · ถ้วยรางวัลและมุมผู้ปกครอง", icon: CircleUserRound },
];

export interface TabBarNavProps {
  /** Tab drawn as active. */
  activeHref: TabRoot | null;
  unreadMessages?: number;
  hasLiveClass?: boolean;
  onSelect?: (href: TabRoot, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Render in normal flow instead of fixed (UI-kit previews only). */
  preview?: boolean;
  className?: string;
}

/**
 * Persistent 4-tab kid-friendly bottom bar (Tutor Advantage 2.0 IA):
 * เรียน (/dashboard), ฝึกฝน (/practice), คลาส & แชท (/classes), ฉัน (/profile).
 * Flat (no ledge, no backdrop-filter), 76px + safe area, 1.5px clay rim,
 * >= 56px tall items, 60×32 soft-jade active pill, aria-current="page".
 */
export function TabBarNav({
  activeHref,
  unreadMessages = 0,
  hasLiveClass = false,
  onSelect,
  preview = false,
  className,
}: TabBarNavProps) {
  return (
    <nav
      aria-label={t("common.tabBarAria")}
      className={cn(
        preview
          ? "relative flex h-[var(--tabbar-h)] rounded-t-3xl border-t-[1.5px] border-clay-rim bg-[var(--surface-nav)] px-2 pt-1.5 pb-2.5 shadow-[var(--shadow-float)]"
          : "tabbar",
        className,
      )}
    >
      {TABS.map(({ href, label, ariaLabel, icon: Icon }) => {
        const active = href === activeHref;
        const showUnread = href === "/classes" && unreadMessages > 0;
        const showLive = href === "/dashboard" && hasLiveClass;
        return (
          <Link
            key={href}
            href={href}
            aria-label={
              showUnread
                ? `${ariaLabel} (${unreadMessages > 99 ? "99+" : unreadMessages} ข้อความใหม่)`
                : showLive
                  ? `${ariaLabel} (ครูกำลังสอนอยู่)`
                  : ariaLabel
            }
            aria-current={active ? "page" : undefined}
            onClick={(event) => onSelect?.(href, event)}
            className={cn(
              "group flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-2xl select-none focus-visible:outline-offset-[-3px]",
              active ? "text-brand-fg" : "text-fg-muted",
            )}
          >
            <span className="relative flex h-8 w-[60px] items-center justify-center">
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-0 rounded-full transition-[opacity,scale,background-color] duration-[var(--duration-normal)] ease-[var(--ease-out)]",
                  active
                    ? "scale-x-100 bg-brand-soft opacity-100"
                    : "scale-x-50 bg-press opacity-0 group-active:scale-x-100 group-active:opacity-100",
                )}
              />
              <Icon aria-hidden="true" className="relative size-6" strokeWidth={active ? 2.4 : 2.1} />
              {showUnread ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-1.5 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger-solid px-1 text-[12px] leading-none font-semibold text-on-danger tabular-nums ring-2 ring-[var(--surface-nav)]"
                >
                  {unreadMessages > 99 ? "99+" : unreadMessages}
                </span>
              ) : showLive ? (
                <span
                  aria-hidden="true"
                  className="ru-animate-pulse-soft absolute top-0.5 right-3 size-2.5 rounded-full bg-danger-solid ring-2 ring-[var(--surface-nav)]"
                />
              ) : null}
            </span>
            <span className={cn("px-1 text-xs leading-[1.4] whitespace-nowrap", active ? "font-semibold" : "font-medium")}>
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function scrollToTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

/**
 * Persistent bottom tab bar. Mounted ONCE in the root layout (inside
 * .liff-root, after the page) so it never remounts between tabs. Visible only
 * on exact v2 tab roots: /dashboard, /practice, /classes, /profile.
 */
export function TabBar() {
  const pathname = usePathname();
  const activeTab = getActiveTab(pathname);
  const { profile, isReady } = useLiff();
  const { play } = useSoundEffects();
  const [pending, setPending] = useState<{ href: TabRoot; from: string } | null>(null);

  // Reuse Home's cached summary without triggering extra background network traffic.
  const { data: summary } = useCachedResource<DashboardSummary>(
    profile ? dashboardResourceKey(profile.userId) : null,
    fetchDashboardSummary,
    { enabled: Boolean(isReady && activeTab && profile), staleTime: 60_000, revalidateOnFocus: false },
  );

  if (!activeTab) return null;

  const shownActive = pending && pending.from === pathname ? pending.href : activeTab;
  const unreadMessages = summary?.unreadMessages ?? 0;
  const hasLiveClass = Boolean(summary?.recentClasses?.some((c) => c.isLive));

  return (
    <>
      <div className="tabbar-spacer" data-tabbar-spacer="" aria-hidden="true" />
      <TabBarNav
        activeHref={shownActive}
        unreadMessages={unreadMessages}
        hasLiveClass={hasLiveClass}
        onSelect={(href, event) => {
          play("tap");
          if (href === activeTab) {
            event.preventDefault();
            setPending(null);
            scrollToTop();
            return;
          }
          setPending({ href, from: pathname });
        }}
      />
    </>
  );
}
