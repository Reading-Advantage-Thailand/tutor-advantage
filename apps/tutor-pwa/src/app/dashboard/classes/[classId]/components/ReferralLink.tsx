"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { CheckCircle2, Copy, MessageSquareText, QrCode, Share2, Users } from "lucide-react";
import { Chip, Sheet, Skeleton, toast } from "@/components/app";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { fillTemplate } from "../../../_shared/text";
import { PanelCard } from "./PanelCard";
import {
  buildSalesTemplates,
  computeSeatAvailability,
  type SalesKitClassInfo,
  type SalesTemplateId,
} from "./salesKit";
import { useCopy } from "./useCopy";

const ReferralQr = dynamic(() => import("./ReferralQr"), {
  ssr: false,
  loading: () => <Skeleton className="size-[232px] rounded-lg" />,
});

const SalesPosterCanvas = dynamic(
  () => import("./SalesPosterCanvas").then((mod) => mod.SalesPosterCanvas),
  {
    ssr: false,
    loading: () => <Skeleton className="aspect-square w-full max-w-[340px] rounded-xl" />,
  },
);

/** Shortens a long URL for display while copying the full link. */
function displayLink(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

export interface ReferralLinkProps {
  referralLink: string;
  publicCourseUrl?: string;
  classInfo?: SalesKitClassInfo;
}

/**
 * Tutor Sales Kit card:
 * - Seat scarcity chip
 * - 2-link switcher (direct LINE enrollment link vs social/Facebook preview page)
 * - Downloadable 1080×1080 QR poster sheet
 * - 3 ready-to-post Thai copy templates sheet
 */
export function ReferralLink({ referralLink, publicCourseUrl, classInfo }: ReferralLinkProps) {
  const { copied, copy } = useCopy();
  const { copied: textCopied, copy: copyText } = useCopy();
  const [qrOpen, setQrOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [linkMode, setLinkMode] = useState<"line" | "preview">("line");
  const [selectedTemplateId, setSelectedTemplateId] = useState<SalesTemplateId>("parent");

  const hasPreviewLink = Boolean(publicCourseUrl);
  const activeUrl = linkMode === "preview" && publicCourseUrl ? publicCourseUrl : referralLink;

  const seats = useMemo(
    () => (classInfo ? computeSeatAvailability(classInfo.students, classInfo.maxStudents) : null),
    [classInfo],
  );

  const templates = useMemo(
    () => (classInfo && activeUrl ? buildSalesTemplates(classInfo, activeUrl) : []),
    [classInfo, activeUrl],
  );
  const activeTemplate = templates.find((item) => item.id === selectedTemplateId) ?? templates[0];

  const handleNativeShareText = async () => {
    if (!activeTemplate) return;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: classInfo?.name || t("tutorClass.salesKit.title"),
          text: activeTemplate.text,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    await copyText(activeTemplate.text);
  };

  return (
    <PanelCard
      id="class-share-title"
      icon={Share2}
      tone="brand"
      title={classInfo ? t("tutorClass.salesKit.title") : t("tutorClass.ui.shareTitle")}
      description={classInfo ? t("tutorClass.salesKit.description") : t("tutorClass.detail.referralHelp")}
      action={
        seats && seats.max > 0 ? (
          <Chip
            tone={seats.isFull ? "neutral" : seats.isAlmostFull ? "warning" : "brand"}
            size="sm"
            className="tabular"
          >
            <Users className="size-3.5 shrink-0" aria-hidden="true" />
            {seats.isFull
              ? t("tutorClass.salesKit.seatsFull")
              : fillTemplate(
                  seats.isAlmostFull
                    ? t("tutorClass.salesKit.seatsAlmostFull")
                    : t("tutorClass.salesKit.seatsRemaining"),
                  { count: seats.remaining },
                )}
          </Chip>
        ) : undefined
      }
    >
      {referralLink ? (
        <>
          {hasPreviewLink ? (
            <div className="mb-3">
              <div
                role="tablist"
                aria-label={t("tutorClass.salesKit.linkModeLabel")}
                className="grid grid-cols-2 gap-1 rounded-(--radius-ctl) border border-hairline bg-surface-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={linkMode === "line"}
                  onClick={() => setLinkMode("line")}
                  className={cn(
                    "cursor-pointer rounded-[calc(var(--radius-ctl)-4px)] px-2.5 py-1.5 text-xs font-semibold transition-colors",
                    linkMode === "line" ? "bg-surface text-fg shadow-xs" : "text-fg-muted hover:text-fg",
                  )}
                >
                  {t("tutorClass.salesKit.modeLine")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={linkMode === "preview"}
                  onClick={() => setLinkMode("preview")}
                  className={cn(
                    "cursor-pointer rounded-[calc(var(--radius-ctl)-4px)] px-2.5 py-1.5 text-xs font-semibold transition-colors",
                    linkMode === "preview" ? "bg-surface text-fg shadow-xs" : "text-fg-muted hover:text-fg",
                  )}
                >
                  {t("tutorClass.salesKit.modePreview")}
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-[1.5] text-fg-muted">
                {linkMode === "line"
                  ? t("tutorClass.salesKit.modeLineHint")
                  : t("tutorClass.salesKit.modePreviewHint")}
              </p>
            </div>
          ) : null}

          <p
            className="ds-well truncate px-3 py-2.5 font-mono text-[0.8125rem] leading-normal text-fg-muted"
            title={activeUrl}
          >
            {displayLink(activeUrl)}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              id="btn-copy-referral"
              variant="soft"
              size="lg"
              onClick={() => copy(activeUrl)}
              className="cursor-pointer"
            >
              {copied ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span aria-live="polite">
                {copied ? t("tutorClass.detail.copied") : t("tutorClass.salesKit.copyLink")}
              </span>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setQrOpen(true)} className="cursor-pointer">
              <QrCode aria-hidden="true" />
              {classInfo ? t("tutorClass.salesKit.posterAndQr") : t("tutorClass.ui.showQr")}
            </Button>
            {classInfo ? (
              <Button
                variant="outline"
                size="lg"
                onClick={() => setTemplatesOpen(true)}
                className="col-span-2 cursor-pointer"
              >
                <MessageSquareText aria-hidden="true" />
                {t("tutorClass.salesKit.copyTemplates")}
              </Button>
            ) : null}
          </div>

          <Sheet
            open={qrOpen}
            onOpenChange={setQrOpen}
            title={classInfo ? t("tutorClass.salesKit.posterSheetTitle") : t("tutorClass.detail.referralTitle")}
            description={
              classInfo ? t("tutorClass.salesKit.posterSheetDescription") : t("tutorClass.ui.qrDescription")
            }
            width={420}
            footer={
              <Button
                variant="outline"
                size="lg"
                className="w-full cursor-pointer"
                onClick={() => copy(referralLink)}
              >
                {copied ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? t("tutorClass.detail.copied") : t("tutorClass.detail.copy")}
              </Button>
            }
          >
            {qrOpen && classInfo ? (
              <SalesPosterCanvas qrUrl={referralLink} classInfo={classInfo} />
            ) : (
              <div className="flex justify-center rounded-xl border border-hairline bg-surface-white p-4">
                {qrOpen ? <ReferralQr value={referralLink} /> : null}
              </div>
            )}
          </Sheet>

          {classInfo ? (
            <Sheet
              open={templatesOpen}
              onOpenChange={setTemplatesOpen}
              title={t("tutorClass.salesKit.templatesSheetTitle")}
              description={t("tutorClass.salesKit.templatesSheetDescription")}
              width={440}
              footer={
                <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    variant="default"
                    size="lg"
                    className="w-full cursor-pointer"
                    onClick={() => {
                      if (activeTemplate) {
                        void copyText(activeTemplate.text).then(() => {
                          toast.success(t("tutorClass.salesKit.textCopied"));
                        });
                      }
                    }}
                  >
                    {textCopied ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    {textCopied ? t("tutorClass.salesKit.textCopied") : t("tutorClass.salesKit.copyText")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full cursor-pointer"
                    onClick={() => void handleNativeShareText()}
                  >
                    <Share2 aria-hidden="true" />
                    {t("tutorClass.salesKit.shareText")}
                  </Button>
                </div>
              }
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("tutorClass.salesKit.copyTemplates")}>
                  {(
                    [
                      { id: "parent", label: t("tutorClass.salesKit.templateParent") },
                      { id: "short", label: t("tutorClass.salesKit.templateShort") },
                      { id: "urgency", label: t("tutorClass.salesKit.templateUrgency") },
                    ] as const
                  ).map((item) => {
                    const selected = selectedTemplateId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedTemplateId(item.id)}
                        className={cn(
                          "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                          selected
                            ? "border-brand-solid bg-brand-solid text-on-brand"
                            : "border-hairline bg-surface-muted text-fg-muted hover:text-fg",
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-fg-muted">
                    {t("tutorClass.salesKit.previewLabel")}
                  </p>
                  <div className="rounded-xl border border-hairline bg-surface-muted p-3.5 text-sm leading-[1.65] whitespace-pre-wrap text-fg select-all">
                    {activeTemplate?.text}
                  </div>
                </div>
              </div>
            </Sheet>
          ) : null}
        </>
      ) : (
        <p className="text-sm leading-[1.6] text-fg-muted">{t("tutorClass.classes.notSet")}</p>
      )}
    </PanelCard>
  );
}
