"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Copy, ExternalLink, Lock, MessageCircle } from "lucide-react";
import { Notice, StickyActions, TextField, toast } from "@/components/app";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { scrollBehavior } from "@/lib/motion";
import {
  MAX_CLASS_HOURS,
  MAX_CLASS_TITLE_LENGTH,
  STORYTIME_SCHEDULE_HOURS,
  buildScheduleDescription,
  buildSetupClassRequest,
  defaultTeachingSlot,
  generateSchedule,
  getClassSetupErrorMessage,
  startOfLocalDay,
  templateToSlots,
  toLocalDateKey,
  totalScheduleHours,
  validateClassSetup,
  type ClassSetupErrors,
  type ScheduleTimes,
  type WeeklyTemplate,
} from "@/lib/tutorClassFlow";
import { setupClass } from "../../actions";
import { buildLineInviteMessage } from "../../components/lineInvite";
import { ScheduleEditor } from "../../components/ScheduleEditor";
import { WizardStepper, type WizardStep } from "../../components/WizardStepper";
import { PanelCard } from "../components/PanelCard";
import { useCopy } from "../components/useCopy";

export interface ClassSetupFormProps {
  classId: string;
  initialName: string;
  /** Display name of the book the admin picked (read-only here). */
  bookLabel: string;
  initialMeetingUrl?: string;
  freeHours?: number;
}

const SETUP_STEPS: readonly WizardStep[] = [
  { number: 1, title: "1. หนังสือ / Storytime", shortTitle: "หนังสือ" },
  { number: 2, title: "2. ตั้งตารางเรียน & ลิงก์", shortTitle: "ตาราง" },
  { number: 3, title: "3. ตรวจสอบ & แจ้ง LINE", shortTitle: "แจ้ง LINE" },
];

/**
 * 3-step guided setup wizard for a class an admin created on the tutor's behalf.
 * The book is locked because students have already paid for it.
 */
export function ClassSetupForm({
  classId,
  initialName,
  bookLabel,
  initialMeetingUrl = "",
  freeHours = 0,
}: ClassSetupFormProps) {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const meetingUrlRef = useRef<HTMLInputElement>(null);
  const scheduleRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [form, setForm] = useState({ name: initialName, meetingUrl: initialMeetingUrl });
  const [fieldErrors, setFieldErrors] = useState<ClassSetupErrors>({});

  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [dateTimes, setDateTimes] = useState<ScheduleTimes>({});
  const [genStart, setGenStart] = useState("");

  const { copied, copy } = useCopy();

  useEffect(() => {
    setGenStart(toLocalDateKey(new Date()));
  }, []);

  const storytime = bookLabel.startsWith("Storytime ");
  const maxHours = MAX_CLASS_HOURS + freeHours;
  const totalHours = useMemo(() => totalScheduleHours(selectedDates, dateTimes), [selectedDates, dateTimes]);
  const schedule = useMemo(() => buildScheduleDescription(selectedDates, dateTimes), [selectedDates, dateTimes]);
  const overLimit = totalHours > maxHours;
  const classHref = `/dashboard/classes/${classId}`;

  const previewMessage = useMemo(
    () =>
      buildLineInviteMessage({
        className: form.name,
        bookTitle: bookLabel,
        schedule,
        priceSatang: null,
      }),
    [form.name, bookLabel, schedule],
  );

  const clearFieldError = (field: keyof ClassSetupErrors) => {
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleGenerate = (template: WeeklyTemplate) => {
    if (!genStart) return;
    const { dates, times } = generateSchedule({
      startDate: genStart,
      slots: templateToSlots(template),
      maxHours: storytime ? STORYTIME_SCHEDULE_HOURS : maxHours,
    });
    setSelectedDates(dates);
    setDateTimes(times);
    clearFieldError("schedule");
  };

  const handleSelectDates = (dates: Date[] | undefined) => {
    const newDates = dates || [];
    setSelectedDates(newDates);
    setDateTimes((prev) => {
      const next = { ...prev };
      newDates.forEach((d) => {
        const key = toLocalDateKey(d);
        if (!next[key]) next[key] = defaultTeachingSlot(storytime);
      });
      return next;
    });
    clearFieldError("schedule");
  };

  const goToStep = (target: 1 | 2 | 3) => {
    setErrorText("");
    setStep(target);
    if (target > maxReachedStep) setMaxReachedStep(target);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const handleNext = () => {
    if (step === 1) {
      if (!form.name.trim()) {
        setFieldErrors((prev) => ({ ...prev, name: t("tutorClass.form.nameRequired") }));
        setErrorText(t("tutorClass.setup.fixErrors"));
        nameRef.current?.focus();
        return;
      }
      goToStep(2);
      return;
    }
    if (step === 2) {
      const draft = { name: form.name, meetingUrl: form.meetingUrl, dates: selectedDates, times: dateTimes };
      const errs = validateClassSetup(draft, maxHours);
      setFieldErrors(errs);
      if (errs.meetingUrl || errs.schedule) {
        setErrorText(t("tutorClass.setup.fixErrors"));
        if (errs.meetingUrl) meetingUrlRef.current?.focus();
        else scheduleRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
        return;
      }
      goToStep(3);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    const draft = { name: form.name, meetingUrl: form.meetingUrl, dates: selectedDates, times: dateTimes };
    const newErrors = validateClassSetup(draft, maxHours);
    setFieldErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      setErrorText(t("tutorClass.setup.fixErrors"));
      if (newErrors.name) {
        goToStep(1);
        nameRef.current?.focus();
      } else {
        goToStep(2);
      }
      return;
    }

    setLoading(true);
    setErrorText("");
    try {
      const result = await setupClass(classId, buildSetupClassRequest(draft));
      if (result.ok || result.code === "CLASS_SETUP_NOT_REQUIRED") {
        if (result.ok) toast.success(t("tutorClass.setup.saved"));
        else toast.info(t("tutorClass.setup.alreadyDone"));
        router.replace(classHref);
        router.refresh();
        return;
      }
      setErrorText(getClassSetupErrorMessage(result.code));
    } catch {
      setErrorText(t("tutorClass.setup.errorFailed"));
    }
    setLoading(false);
  };

  const today = startOfLocalDay();

  return (
    <form id="class-setup-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <WizardStepper steps={SETUP_STEPS} currentStep={step} maxReachedStep={maxReachedStep} onSelectStep={goToStep} />

      {step === 1 ? (
        <PanelCard id="class-setup-info" title={t("tutorClass.newClass.classInfo")} className="overflow-visible">
          <div className="flex flex-col gap-4">
            <TextField
              ref={nameRef}
              id="class-name"
              label={t("tutorClass.newClass.className")}
              placeholder={t("tutorClass.newClass.classNamePlaceholder")}
              required
              maxLength={MAX_CLASS_TITLE_LENGTH}
              value={form.name}
              error={fieldErrors.name}
              onChange={(event) => {
                setForm({ ...form, name: event.target.value });
                clearFieldError("name");
              }}
            />
            <TextField
              id="book"
              label={t("tutorClass.newClass.book")}
              readOnly
              value={bookLabel}
              hint={t("tutorClass.setup.bookLocked")}
              className="bg-surface-muted text-fg-muted"
              endAddon={<Lock aria-hidden="true" className="size-4" />}
            />
            {storytime ? (
              <Notice tone="info" title="หลักสูตร Storytime Advantage (คาบละ 30 นาที)">
                ระบบตั้งค่าเริ่มต้นเป็นคาบละ 30 นาที รวม 40 คาบ (8 สัปดาห์) ให้อัตโนมัติในขั้นตอนถัดไป
              </Notice>
            ) : null}
          </div>
        </PanelCard>
      ) : null}

      {step === 2 ? (
        <>
          <div ref={scheduleRef} className="scroll-mt-24">
            <PanelCard
              id="class-setup-schedule"
              title={
                <>
                  {t("tutorClass.schedule.sectionTitle")}
                  <span className="ml-0.5 text-danger-fg" aria-hidden="true">*</span>
                </>
              }
              description={t("tutorClass.setup.notifyNote")}
              className="overflow-visible"
            >
              <ScheduleEditor
                storytime={storytime}
                idPrefix="class-setup"
                columnsFrom="lg"
                dates={selectedDates}
                times={dateTimes}
                totalHours={totalHours}
                maxHours={maxHours}
                freeHours={freeHours}
                genStart={genStart}
                onGenStartChange={setGenStart}
                onGenerate={handleGenerate}
                onClear={() => {
                  setSelectedDates([]);
                  setDateTimes({});
                }}
                onSelectDates={handleSelectDates}
                onTimeChange={(key, field, value) =>
                  setDateTimes((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }))
                }
                isDayDisabled={(date) => date < today}
                preview={schedule}
                error={fieldErrors.schedule}
              />
            </PanelCard>
          </div>

          <PanelCard id="class-setup-meeting" title={t("tutorClass.newClass.meetingUrlTitle")} className="overflow-visible">
            <div className="flex flex-col gap-3">
              <TextField
                ref={meetingUrlRef}
                id="meeting-url"
                type="url"
                inputMode="url"
                optional
                label={t("tutorClass.newClass.meetingUrlProviderLabel")}
                placeholder="https://meet.google.com/xxx-xxxx-xxx"
                hint={t("tutorClass.newClass.meetingUrlHelp")}
                value={form.meetingUrl}
                error={fieldErrors.meetingUrl}
                onChange={(event) => {
                  setForm({ ...form, meetingUrl: event.target.value });
                  clearFieldError("meetingUrl");
                }}
              />
              <div className="ds-well flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm leading-[1.6] text-fg-muted">
                <span className="mr-auto">{t("tutorClass.newClass.quickCreate")}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => window.open("https://meet.google.com/new", "_blank", "noopener,noreferrer")}>
                  Google Meet
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => window.open("https://zoom.us/start/videoconference", "_blank", "noopener,noreferrer")}>
                  Zoom
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
            </div>
          </PanelCard>
        </>
      ) : null}

      {step === 3 ? (
        <PanelCard id="class-setup-review" title="ตรวจสอบข้อมูล & ข้อความแจ้งนักเรียน" description={t("tutorClass.setup.notifyNote")}>
          <div className="flex flex-col gap-4">
            <dl className="divide-y divide-hairline overflow-hidden rounded-(--radius-ctl) border border-hairline">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">ชื่อคลาส</dt>
                <dd className="font-semibold text-fg">{form.name}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">หนังสือ (ล็อกแล้ว)</dt>
                <dd className="font-semibold text-fg">{bookLabel}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">ตารางเรียน</dt>
                <dd className="text-right text-sm font-medium text-fg">
                  {schedule} ({totalHours} {t("tutorClass.newClass.hoursUnit")})
                </dd>
              </div>
              {form.meetingUrl.trim() ? (
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                  <dt className="type-label text-fg-muted">ลิงก์ห้องเรียน</dt>
                  <dd className="max-w-full truncate font-mono text-xs text-fg-muted">{form.meetingUrl.trim()}</dd>
                </div>
              ) : null}
            </dl>

            <div>
              <p className="mb-2 flex items-center gap-1.5 type-label text-fg">
                <MessageCircle aria-hidden="true" className="size-4 text-brand-fg" />
                ข้อความสำรองสำหรับแจ้งในกลุ่ม LINE
              </p>
              <pre className="ds-well whitespace-pre-wrap break-words px-3.5 py-3 font-sans text-sm leading-[1.6] text-fg">
                {previewMessage}
              </pre>
              <Button type="button" variant="outline" size="lg" className="mt-3" onClick={() => void copy(previewMessage)}>
                {copied ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? "คัดลอกข้อความแล้ว" : "คัดลอกข้อความแจ้งเข้า LINE"}
              </Button>
            </div>
          </div>
        </PanelCard>
      ) : null}

      <StickyActions className="flex-col items-stretch gap-3 md:flex-row md:items-center lg:static lg:bottom-auto lg:z-auto lg:border-clay-rim lg:bg-surface-elevated lg:shadow-[var(--shadow-card)]">
        {errorText ? (
          <p role="alert" className="flex items-start gap-1.5 text-[0.8125rem] font-medium text-danger-fg md:mr-auto">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{errorText}</span>
          </p>
        ) : (
          <p className="hidden text-[0.8125rem] leading-[1.45] text-fg-muted tabular md:mr-auto md:block">
            ขั้นที่ {step}/3
            {selectedDates.length > 0 ? ` · ${totalHours} / ${maxHours} ${t("tutorClass.newClass.hoursUnit")}` : ""}
          </p>
        )}
        <div className="flex items-center gap-2">
          {step > 1 ? (
            <Button type="button" variant="outline" size="lg" disabled={loading} onClick={() => goToStep((step - 1) as 1 | 2)}>
              <ArrowLeft aria-hidden="true" />
              ย้อนกลับ
            </Button>
          ) : null}
          {step < 3 ? (
            <Button type="button" size="lg" className="flex-1 md:flex-none" onClick={handleNext} disabled={step === 2 && overLimit}>
              {step === 1 ? "ถัดไป: ตั้งตารางเรียน" : "ถัดไป: ตรวจสอบ & แจ้ง LINE"}
              <ArrowRight aria-hidden="true" />
            </Button>
          ) : (
            <Button id="btn-submit-class-setup" type="submit" size="lg" className="flex-1 md:flex-none" loading={loading} disabled={overLimit}>
              {loading ? t("tutorClass.setup.saving") : t("tutorClass.setup.submit")}
            </Button>
          )}
        </div>
      </StickyActions>
    </form>
  );
}
