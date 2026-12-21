"use client";

import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useMemo } from "react";
import { CommandPalette, type CommandPaletteGroup, type CommandPaletteItem } from "@tutor-advantage/ui";
import {
  AlertTriangle,
  AudioLines,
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
  type LucideIcon,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { useWorkQueues } from "./AdminSummary";
import { quickActionsForRole } from "./commandPaletteModel";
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
 * Role-gated `Cmd+K` / `Ctrl+K` Quick Jump Command Palette.
 * Strictly filters routes and quick actions by the verified session role (`ADMIN` vs `FINANCE_CHECKER`)
 * so unauthorized routes and actions are never exposed.
 */
export function AdminCommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { user, devRoutes, commandPaletteOpen, setCommandPaletteOpen } = useShell();
  const queues = useWorkQueues();

  const groups = useMemo<CommandPaletteGroup[]>(() => {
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

  return (
    <CommandPalette
      open={commandPaletteOpen}
      onOpenChange={setCommandPaletteOpen}
      groups={groups}
      placeholder={t("shell.quickJumpPlaceholder")}
      emptyText={t("shell.quickJumpEmpty")}
      enableShortcut
    />
  );
}
