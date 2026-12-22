"use client";

import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandPalette, type CommandPaletteGroup, type CommandPaletteItem } from "@tutor-advantage/ui";
import {
  AlertTriangle,
  AudioLines,
  CreditCard,
  FilePenLine,
  LifeBuoy,
  Moon,
  ReceiptText,
  School,
  ShieldAlert,
  Sun,
  Ticket,
  TicketPercent,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { api } from "../../lib/api";
import { t } from "../../lib/i18n";
import { isAdminRole } from "../../lib/routes";
import { useWorkQueues } from "./AdminSummary";
import {
  ADMIN_SEARCH_DEBOUNCE_MS,
  ADMIN_SEARCH_LIMIT,
  ADMIN_SEARCH_MAX_CHARS,
  ADMIN_SEARCH_MIN_CHARS,
  buildSearchResultGroups,
  quickActionsForRole,
  type AdminSearchEntity,
  type AdminSearchResponse,
} from "./commandPaletteModel";
import { NAV_GROUP_LABELS, navItemsFor } from "./navigation";
import { useShell } from "./ShellContext";

const ACTION_ICONS: Record<string, LucideIcon> = {
  "act-settlements-submitted": ReceiptText,
  "act-fraud-active": ShieldAlert,
  "act-exceptions-unresolved": AlertTriangle,
  "act-adjustments-pending": FilePenLine,
  "act-verifications": UserCheck,
  "act-tickets": LifeBuoy,
  "act-coupons": Ticket,
  "act-discount-codes-create": TicketPercent,
  "act-classes": School,
  "act-voice-ops": AudioLines,
};

const ENTITY_ICONS: Record<AdminSearchEntity, LucideIcon> = {
  payments: CreditCard,
  settlements: ReceiptText,
  users: Users,
  classes: School,
  tickets: LifeBuoy,
};

/** Bilingual search keywords per route id for fast operator jumps. */
const ROUTE_KEYWORDS: Record<string, string[]> = {
  overview: ["overview", "home", "dashboard", "ภาพรวม", "kpi", "queue"],
  reconciliation: ["reconciliation", "payment", "omise", "promptpay", "orphan", "ตรวจสอบ", "ชำระเงิน"],
  settlements: ["settlement", "payout", "transfer", "wht", "รอบจ่าย", "จ่ายเงินครู", "โอนเงิน"],
  adjustments: ["adjustment", "maker", "checker", "ปรับปรุงยอด", "ปรับยอด"],
  audit: ["audit", "log", "history", "ประวัติ", "กิจกรรม"],
  exceptions: ["exception", "error", "webhook", "ผิดปกติ", "ข้อผิดพลาด"],
  fraud: ["fraud", "risk", "chargeback", "velocity", "ความเสี่ยง", "ทุจริต"],
  tickets: ["ticket", "support", "help", "คำร้อง", "แจ้งปัญหา"],
  users: ["users", "tutor", "student", "kyc", "verification", "ผู้ใช้", "ยืนยันตัวตน"],
  coupons: ["coupon", "hours", "คูปอง", "ชั่วโมงสอน"],
  classes: ["classes", "storytime", "attendance", "คลาส", "เช็กชื่อ", "นิทาน"],
  discountCodes: ["discount", "code", "promo", "โค้ดส่วนลด", "ส่วนลด"],
  voice: ["voice", "ai", "cost", "usd", "safety", "เสียง", "ฝึกเสียง"],
  roles: ["roles", "permissions", "admin", "สิทธิ์", "บทบาท"],
  docs: ["docs", "guide", "manual", "คู่มือ"],
  dev: ["dev", "tools", "พัฒนา"],
  devDatabase: ["database", "db", "sql", "ฐานข้อมูล"],
  uiKit: ["ui", "kit", "tokens", "คอมโพเนนต์"],
};

/**
 * Role-gated `Cmd+K` / `Ctrl+K` Quick Jump & Live Global Search Command Palette.
 * Strictly filters static routes, quick actions, and live entity search results by the
 * verified session role (`ADMIN` vs `FINANCE_CHECKER`) so unauthorized routes and data
 * are never exposed.
 */
export function AdminCommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { user, devRoutes, commandPaletteOpen, setCommandPaletteOpen } = useShell();
  const queues = useWorkQueues();

  const [query, setQuery] = useState("");
  const [searchResponse, setSearchResponse] = useState<AdminSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const requestSeqRef = useRef(0);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setCommandPaletteOpen(nextOpen);
      if (!nextOpen) {
        requestSeqRef.current += 1;
        setQuery("");
        setSearchResponse(null);
        setSearchLoading(false);
        setSearchError(false);
      }
    },
    [setCommandPaletteOpen],
  );

  useEffect(() => {
    if (!commandPaletteOpen || !isAdminRole(user?.role)) {
      requestSeqRef.current += 1;
      setSearchResponse(null);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < ADMIN_SEARCH_MIN_CHARS) {
      requestSeqRef.current += 1;
      setSearchResponse(null);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }

    const controller = new AbortController();
    const seq = ++requestSeqRef.current;
    setSearchLoading(false);
    setSearchError(false);

    const timer = window.setTimeout(() => {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      setSearchLoading(true);
      const q = trimmed.slice(0, ADMIN_SEARCH_MAX_CHARS);
      void api
        .get<AdminSearchResponse>("/v1/admin/search", {
          query: { q, limit: ADMIN_SEARCH_LIMIT },
          signal: controller.signal,
        })
        .then((res) => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) return;
          setSearchResponse(res);
          setSearchError(false);
        })
        .catch(() => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) return;
          setSearchResponse(null);
          setSearchError(true);
        })
        .finally(() => {
          if (controller.signal.aborted || seq !== requestSeqRef.current) return;
          setSearchLoading(false);
        });
    }, ADMIN_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [commandPaletteOpen, query, user?.role]);

  const staticGroups = useMemo<CommandPaletteGroup[]>(() => {
    const allowedNav = navItemsFor(user?.role, devRoutes);
    const navGroupItems: CommandPaletteItem[] = allowedNav.map((item) => {
      const pending = item.badge ? queues[item.badge] : 0;
      const groupName = NAV_GROUP_LABELS[item.group];
      return {
        id: `nav-${item.id}`,
        label: item.label,
        subtitle: pending > 0 ? `${groupName} · ${t("shell.quickJumpPending", { count: pending })}` : groupName,
        icon: item.icon,
        keywords: [item.href, groupName, ...(ROUTE_KEYWORDS[item.id] ?? [])],
        onSelect: () => router.push(item.href),
      };
    });

    const quickActions: CommandPaletteItem[] = quickActionsForRole(user?.role, devRoutes).map((spec) => ({
      id: spec.id,
      label: t(spec.labelKey),
      subtitle: t(spec.subtitleKey),
      icon: ACTION_ICONS[spec.id] ?? ReceiptText,
      keywords: [...spec.keywords],
      onSelect: () => router.push(spec.href),
    }));

    const prefs: CommandPaletteItem[] = [
      {
        id: "pref-theme-toggle",
        label: t("shell.quickJumpActionToggleTheme"),
        subtitle: t("shell.quickJumpActionToggleThemeSub"),
        icon: resolvedTheme === "dark" ? Sun : Moon,
        keywords: ["theme", "dark", "light", "ธีม", "มืด", "สว่าง"],
        onSelect: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
      },
    ];

    return [
      { heading: t("shell.quickJumpGroupNav"), items: navGroupItems },
      { heading: t("shell.quickJumpGroupActions"), items: quickActions },
      { heading: t("shell.quickJumpGroupPrefs"), items: prefs },
    ];
  }, [user?.role, devRoutes, queues, resolvedTheme, router, setTheme]);

  const groups = useMemo<CommandPaletteGroup[]>(() => {
    const trimmed = query.trim();
    if (trimmed.length < ADMIN_SEARCH_MIN_CHARS || !searchResponse) {
      return staticGroups;
    }
    const liveGroups: CommandPaletteGroup[] = buildSearchResultGroups(searchResponse, user?.role, devRoutes).map(
      (group) => ({
        heading: group.heading,
        skipClientFilter: true,
        items: group.items.map((item) => ({
          id: item.id,
          label: item.label,
          subtitle: item.subtitle,
          badge: item.badge,
          icon: ENTITY_ICONS[item.entity],
          onSelect: () => router.push(item.href),
        })),
      }),
    );
    return [...liveGroups, ...staticGroups];
  }, [query, searchResponse, user?.role, devRoutes, router, staticGroups]);

  const placeholder =
    user?.role === "ADMIN" ? t("shell.quickJumpPlaceholderAdmin") : t("shell.quickJumpPlaceholderChecker");

  return (
    <CommandPalette
      open={commandPaletteOpen}
      onOpenChange={handleOpenChange}
      groups={groups}
      searchValue={query}
      onSearchChange={setQuery}
      loading={searchLoading}
      loadingText={t("shell.quickJumpSearching")}
      statusMessage={searchError ? t("shell.quickJumpSearchError") : null}
      placeholder={placeholder}
      emptyText={t("shell.quickJumpEmpty")}
      enableShortcut
    />
  );
}
