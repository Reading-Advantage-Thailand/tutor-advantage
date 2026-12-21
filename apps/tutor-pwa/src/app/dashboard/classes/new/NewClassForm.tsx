"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  QrCode,
  Share2,
  Ticket,
} from "lucide-react";
import { Notice, SelectField, Skeleton, StickyActions, TextField, toast } from "@/components/app";
import { Button, buttonVariants } from "@/components/ui/button";
import { DEFAULT_BOOK_PRICE_BAHT, parseBookPriceBaht } from "@/lib/bookPrice";
import { formatSatang } from "@/lib/format";
import { t } from "@/lib/i18n";
import { scrollBehavior } from "@/lib/motion";
import { thaiCopy, thaiLabel } from "@/lib/thaiText";
import { cn } from "@/lib/utils";
import {
  MAX_CLASS_HOURS,
  STORYTIME_SCHEDULE_HOURS,
  buildScheduleDescription,
  buildScheduleEntries,
  defaultTeachingSlot,
  generateSchedule,
  startOfLocalDay,
  templateToSlots,
  toLocalDateKey,
  totalScheduleHours,
  type ScheduleTimes,
  type WeeklyTemplate,
} from "@/lib/tutorClassFlow";
import { createClass, validateCoupon } from "../actions";
import { bookDisplayLabel, groupBooksByProgram, type BookOption } from "../components/book-options";
import { FormSection } from "../components/FormSection";
import { buildLineInviteMessage } from "../components/lineInvite";
import { ScheduleEditor } from "../components/ScheduleEditor";
import { WizardStepper, type WizardStep } from "../components/WizardStepper";
import { useCopy } from "../[classId]/components/useCopy";

const ReferralQr = dynamic(() => import("../[classId]/components/ReferralQr"), {
  ssr: false,
  loading: () => <Skeleton className="size-[220px] rounded-lg" />,
});

const WIZARD_STEPS: readonly WizardStep[] = [
  { number: 1, title: "1. เลือกหนังสือ / Storytime", shortTitle: "หนังสือ" },
  { number: 2, title: "2. ตั้งตารางเรียน & ราคา (บาท)", shortTitle: "ตาราง" },
  { number: 3, title: "3. แชร์ QR & เชิญเข้า LINE", shortTitle: "แชร์ LINE" },
];

type ProgramFilter = "all" | "reading" | "primary" | "storytime";

const PROGRAM_CHIPS: readonly { id: ProgramFilter; label: string }[] = [
  { id: "all", label: "ทั้งหมด" },
  { id: "reading", label: "Reading Advantage" },
  { id: "primary", label: "Primary Advantage" },
  { id: "storytime", label: "Storytime Advantage" },
];

export function NewClassForm({ books }: { books: BookOption[] }) {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const bookRef = useRef<HTMLSelectElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<1 | 2 | 3>(1);
  const [programFilter, setProgramFilter] = useState<ProgramFilter>("all");
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [created, setCreated] = useState<{ classId: string; referralLink: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    book: "",
    meetingUrl: "",
    couponCode: "",
  });

  // Baht in the field, integer satang on the wire (via src/lib/bookPrice.ts).
  const [priceBaht, setPriceBaht] = useState(DEFAULT_BOOK_PRICE_BAHT);
  const [showPriceError, setShowPriceError] = useState(false);

  const [couponChecking, setCouponChecking] = useState(false);
  const [couponHours, setCouponHours] = useState<number | null>(null);
  const [couponError, setCouponError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const booksByProgram = useMemo(() => groupBooksByProgram(books, "bookCode"), [books]);
  const selectedBook = useMemo(() => books.find((b) => b.bookId === form.book), [books, form.book]);
  const selectedBookLabel = selectedBook ? bookDisplayLabel(selectedBook) : "";

  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [dateTimes, setDateTimes] = useState<ScheduleTimes>({});
  const [genStart, setGenStart] = useState("");

  const { copied: copiedLink, copy: copyLink } = useCopy();
  const { copied: copiedInvite, copy: copyInvite } = useCopy();

  useEffect(() => {
    setGenStart(toLocalDateKey(new Date()));
  }, []);

  const hasUnsaved = !created && Boolean(form.name.trim() || form.book || selectedDates.length > 0 || form.meetingUrl.trim());
  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsaved]);

  const storytime = booksByProgram.storytime.some((book) => book.bookId === form.book);
  const isFreeCoupon = couponHours !== null && Boolean(form.couponCode.trim());
  const freeHours = couponHours ?? 0;
  const maxHours = MAX_CLASS_HOURS + freeHours;
  const totalHours = useMemo(() => totalScheduleHours(selectedDates, dateTimes), [selectedDates, dateTimes]);
  const schedule = useMemo(() => buildScheduleDescription(selectedDates, dateTimes), [selectedDates, dateTimes]);
  const overLimit = totalHours > maxHours;
  const parsedPriceSatang = isFreeCoupon ? 0 : parseBookPriceBaht(priceBaht);

  const lineInviteText = useMemo(
    () =>
      buildLineInviteMessage({
        className: form.name,
        bookTitle: selectedBookLabel,
        schedule,
        priceSatang: parsedPriceSatang,
        isFreeCoupon,
        referralLink: created?.referralLink,
      }),
    [form.name, selectedBookLabel, schedule, parsedPriceSatang, isFreeCoupon, created?.referralLink],
  );

  const clearFieldError = (field: string) => {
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

  const handleCheckCoupon = async () => {
    const code = form.couponCode.trim();
    if (!code) return;
    setCouponChecking(true);
    setCouponError("");
    setCouponHours(null);
    try {
      const result = await validateCoupon(code);
      setCouponHours(result.hours);
      toast.success(t("tutorClass.newClass.couponValid"));
    } catch (err) {
      setCouponError(err instanceof Error && err.message ? err.message : t("tutorClass.errors.coupon"));
    } finally {
      setCouponChecking(false);
    }
  };

  const validateStep1 = () => {
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = t("tutorClass.form.nameRequired");
    if (!form.book) nextErrors.book = t("tutorClass.form.bookRequired");
    setFieldErrors((prev) => ({ ...prev, ...nextErrors }));
    if (Object.keys(nextErrors).length > 0) {
      setErrorText(t("tutorClass.form.fixErrors"));
      if (nextErrors.name) nameRef.current?.focus();
      else if (nextErrors.book) bookRef.current?.focus();
      return false;
    }
    setErrorText("");
    return true;
  };

  const validateStep2 = () => {
    const nextErrors: Record<string, string> = {};
    if (!schedule) nextErrors.schedule = t("tutorClass.form.scheduleRequired");
    if (overLimit) nextErrors.schedule = t("tutorClass.newClass.hoursOverLimit");
    if (!isFreeCoupon && parsedPriceSatang === null) {
      setShowPriceError(true);
      nextErrors.price = t("tutorClass.lessons.priceInvalid");
    }
    setFieldErrors((prev) => ({ ...prev, ...nextErrors }));
    if (Object.keys(nextErrors).length > 0) {
      setErrorText(t("tutorClass.form.fixErrors"));
      if (nextErrors.price) priceRef.current?.focus();
      else scheduleRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      return false;
    }
    setErrorText("");
    return true;
  };

  const goToStep = (target: 1 | 2 | 3) => {
    setErrorText("");
    setStep(target);
    if (target > maxReachedStep) setMaxReachedStep(target);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) goToStep(2);
    else if (step === 2 && validateStep2()) goToStep(3);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    if (!validateStep1()) {
      goToStep(1);
      return;
    }
    if (!validateStep2()) {
      goToStep(2);
      return;
    }

    setLoading(true);
    setErrorText("");
    try {
      const scheduleData = buildScheduleEntries(selectedDates, dateTimes);
      const startsAt = scheduleData[0]?.date ?? "";
      const endsAt = scheduleData[scheduleData.length - 1]?.date ?? "";
      const result = await createClass({
        ...form,
        schedule,
        scheduleData,
        startsAt,
        endsAt,
        totalHours,
        packagePriceSatang: !isFreeCoupon && parsedPriceSatang !== null ? parsedPriceSatang : undefined,
      });
      setCreated({
        classId: result.classId || result.class?.classId || result.class?.id || "",
        referralLink: result.referralLink || "",
      });
      toast.success("เปิดคลาสเรียบร้อย พร้อมแชร์ลิงก์และ QR");
      router.refresh();
    } catch (error) {
      setErrorText(error instanceof Error && error.message ? error.message : t("tutorClass.newClass.createFailed"));
    } finally {
      setLoading(false);
    }
  };

  const today = startOfLocalDay();
  const showReading = programFilter === "all" || programFilter === "reading";
  const showPrimary = programFilter === "all" || programFilter === "primary";
  const showStorytime = programFilter === "all" || programFilter === "storytime";

  if (created) {
    const classHref = created.classId ? `/dashboard/classes/${created.classId}` : "/dashboard/classes";
    return (
      <div className="flex flex-col gap-5">
        <WizardStepper steps={WIZARD_STEPS} currentStep={3} maxReachedStep={3} onSelectStep={() => {}} />

        <Notice tone="success" title="เปิดคลาสเรียนสำเร็จ พร้อมรับสมัครนักเรียนผ่าน LINE">
          ส่งข้อความเชิญหรือให้ผู้ปกครองสแกน QR Code ด้านล่างเพื่อสมัครและชำระเงินเข้าคลาสนี้ได้ทันที
        </Notice>

        <section className="ds-card flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="type-section text-fg">{form.name}</h2>
              <p className="mt-0.5 type-body-s text-fg-muted">
                {selectedBookLabel} · {schedule} ·{" "}
                <span className="tabular font-medium text-fg">
                  {isFreeCoupon ? "ฟรี (คูปอง)" : parsedPriceSatang !== null ? formatSatang(parsedPriceSatang) : "฿3,000"}
                </span>
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-bg px-3 py-1 text-xs font-semibold text-success-fg">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              รับสมัครอยู่
            </span>
          </div>

          {created.referralLink ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              <div className="flex flex-col items-center gap-2 rounded-(--radius-card) border border-clay-rim bg-surface-white p-4">
                <ReferralQr value={created.referralLink} />
                <span className="flex items-center gap-1.5 text-xs font-medium text-fg-muted">
                  <QrCode aria-hidden="true" className="size-3.5" />
                  สแกนเพื่อสมัครผ่าน LINE
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                <div>
                  <p className="type-label text-fg">ลิงก์เชิญนักเรียน</p>
                  <p className="ds-well mt-1 truncate px-3 py-2.5 font-mono text-[0.8125rem] text-fg-muted" title={created.referralLink}>
                    {created.referralLink}
                  </p>
                </div>
                <Button variant="tonal" size="lg" onClick={() => void copyLink(created.referralLink)}>
                  {copiedLink ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copiedLink ? t("tutorClass.detail.copied") : t("tutorClass.detail.copy")}
                </Button>
              </div>
            </div>
          ) : (
            <Notice tone="info" title="ดูลิงก์เชิญและ QR ได้ในหน้าคลาสเรียน">
              เปิดหน้าคลาสเรียนเพื่อคัดลอกลิงก์เชิญและแสดง QR Code ให้ผู้ปกครอง
            </Notice>
          )}

          <div className="border-t border-hairline pt-4">
            <div className="mb-2 flex items-center gap-2">
              <MessageCircle aria-hidden="true" className="size-4 text-brand-fg" />
              <p className="type-label text-fg">ข้อความเชิญเข้ากลุ่ม LINE</p>
            </div>
            <pre className="ds-well overflow-x-auto whitespace-pre-wrap break-words px-3.5 py-3 font-sans text-sm leading-[1.6] text-fg">
              {lineInviteText}
            </pre>
            <Button variant="outline" size="lg" className="mt-3 w-full sm:w-auto" onClick={() => void copyInvite(lineInviteText)}>
              {copiedInvite ? <CheckCircle2 aria-hidden="true" /> : <Share2 aria-hidden="true" />}
              {copiedInvite ? "คัดลอกข้อความเชิญแล้ว" : "คัดลอกข้อความเชิญเข้า LINE"}
            </Button>
          </div>
        </section>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Link href="/dashboard/classes" className={buttonVariants({ variant: "outline", size: "xl" })}>
            ดูคลาสทั้งหมด
          </Link>
          <Link href={classHref} className={buttonVariants({ size: "xl" })}>
            ไปที่คลาสเรียน
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form id="create-class-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 md:gap-5">
      <WizardStepper steps={WIZARD_STEPS} currentStep={step} maxReachedStep={maxReachedStep} onSelectStep={goToStep} />

      {step === 1 ? (
        <>
          <FormSection
            id="new-class-info"
            icon={BookOpen}
            title={t("tutorClass.newClass.classInfo")}
            description={t("tutorClass.classPages.infoHelp")}
          >
            <div className="flex flex-col gap-4">
              <TextField
                ref={nameRef}
                id="class-name"
                label={t("tutorClass.newClass.className")}
                placeholder={t("tutorClass.newClass.classNamePlaceholder")}
                required
                value={form.name}
                error={fieldErrors.name}
                onChange={(event) => {
                  setForm({ ...form, name: event.target.value });
                  clearFieldError("name");
                }}
              />

              <div className="flex flex-col gap-2">
                <p className="type-label text-fg-muted">กรองตามหลักสูตร</p>
                <div role="group" aria-label="กรองตามหลักสูตร" className="flex flex-wrap gap-2">
                  {PROGRAM_CHIPS.map((chip) => {
                    const active = programFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setProgramFilter(chip.id)}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded-full border px-3.5 text-[0.8125rem] font-semibold transition-colors",
                          active
                            ? "border-brand-solid bg-brand-soft text-brand-soft-fg"
                            : "border-clay-rim bg-surface text-fg-muted hover:bg-row-hover hover:text-fg",
                        )}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <SelectField
                ref={bookRef}
                id="book"
                label={t("tutorClass.newClass.book")}
                required
                value={form.book}
                error={fieldErrors.book}
                placeholder={t("tutorClass.newClass.selectBook")}
                onChange={(event) => {
                  setForm({ ...form, book: event.target.value });
                  clearFieldError("book");
                }}
              >
                {showReading && booksByProgram.reading.length > 0 ? (
                  <optgroup label="Reading Advantage">
                    {booksByProgram.reading.map((book) => (
                      <option key={book.bookId} value={book.bookId}>
                        {bookDisplayLabel(book)}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {showPrimary && booksByProgram.primary.length > 0 ? (
                  <optgroup label="Primary Advantage">
                    {booksByProgram.primary.map((book) => (
                      <option key={book.bookId} value={book.bookId}>
                        {bookDisplayLabel(book)}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {showStorytime && booksByProgram.storytime.length > 0 ? (
                  <optgroup label="Storytime Advantage">
                    {booksByProgram.storytime.map((book) => (
                      <option key={book.bookId} value={book.bookId}>
                        {bookDisplayLabel(book)}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </SelectField>

              {storytime ? (
                <Notice tone="info" title="หลักสูตร Storytime Advantage (คาบละ 30 นาที)">
                  ระบบจะตั้งเทมเพลตตารางเรียนเป็นคาบละ 30 นาที จำนวน 40 คาบ (8 สัปดาห์) ให้อัตโนมัติในขั้นตอนถัดไป
                </Notice>
              ) : null}
            </div>
          </FormSection>

          <FormSection
            id="new-class-coupon"
            icon={Ticket}
            tone="amber"
            title={t("tutorClass.newClass.couponTitle")}
            description={t("tutorClass.newClass.couponHelp")}
          >
            <div className="flex items-start gap-2">
              <TextField
                id="coupon-code"
                label={t("tutorClass.newClass.couponLabel")}
                placeholder={t("tutorClass.newClass.couponPlaceholder")}
                containerClassName="flex-1"
                className="font-mono uppercase"
                autoCapitalize="characters"
                value={form.couponCode}
                error={couponError || undefined}
                onChange={(event) => {
                  setForm({ ...form, couponCode: event.target.value });
                  setCouponHours(null);
                  setCouponError("");
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="mt-[1.6875rem] pointer-coarse:min-h-12"
                onClick={handleCheckCoupon}
                loading={couponChecking}
                disabled={!form.couponCode.trim()}
              >
                {couponChecking ? t("tutorClass.newClass.couponChecking") : t("tutorClass.newClass.couponCheck")}
              </Button>
            </div>
            {couponHours !== null ? (
              <p className="mt-3 flex items-center gap-1.5 type-label text-success-fg" role="status">
                <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
                <span>
                  {t("tutorClass.newClass.couponValid")}: <span className="font-semibold tabular">{couponHours}</span>{" "}
                  {t("tutorClass.newClass.couponHoursUnit")}
                </span>
              </p>
            ) : null}
          </FormSection>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <FormSection
            ref={scheduleRef}
            id="new-class-schedule"
            icon={CalendarDays}
            tone="purple"
            required
            title={t("tutorClass.schedule.sectionTitle")}
          >
            <ScheduleEditor
              storytime={storytime}
              idPrefix="new-class"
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
          </FormSection>

          <FormSection
            id="new-class-price"
            icon={Ticket}
            tone="brand"
            title="ราคาแพ็กเกจรวมหนังสือ (บาท)"
            description="กรอกเป็นบาท ระบบจะแปลงเป็นหน่วยสตางค์จำนวนเต็มตอนส่งข้อมูลอย่างปลอดภัย"
          >
            <TextField
              ref={priceRef}
              id="class-price-baht"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              label={t("tutorClass.lessons.priceLabel")}
              value={isFreeCoupon ? "0" : priceBaht}
              readOnly={isFreeCoupon}
              className={cn("max-w-xs tabular", isFreeCoupon && "bg-surface-muted text-fg-muted")}
              hint={
                isFreeCoupon
                  ? "คลาสนี้ใช้คูปองชั่วโมงสอน ค่าเรียนจึงเป็น ฿0 (ฟรี)"
                  : parsedPriceSatang !== null
                    ? `${t("tutorClass.lessons.priceHintPrefix")} ${formatSatang(parsedPriceSatang)}`
                    : t("tutorClass.lessons.priceRangeHint")
              }
              error={!isFreeCoupon && showPriceError && parsedPriceSatang === null ? t("tutorClass.lessons.priceInvalid") : undefined}
              onChange={(event) => {
                setShowPriceError(false);
                clearFieldError("price");
                setPriceBaht(event.target.value);
              }}
              onBlur={() => setShowPriceError(true)}
              endAddon={<span aria-hidden="true">{t("tutorClass.lessons.priceUnit")}</span>}
            />
          </FormSection>

          <FormSection id="new-class-meeting" icon={Link2} tone="blue" title={t("tutorClass.newClass.meetingUrlTitle")}>
            <div className="flex flex-col gap-3">
              <TextField
                id="meeting-url"
                type="url"
                inputMode="url"
                optional
                label={t("tutorClass.newClass.meetingUrlProviderLabel")}
                placeholder="https://meet.google.com/xxx-xxxx-xxx"
                hint={t("tutorClass.newClass.meetingUrlHelp")}
                value={form.meetingUrl}
                onChange={(event) => setForm({ ...form, meetingUrl: event.target.value })}
              />
              <div className="ds-well flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center">
                <span className="type-body-s text-fg-muted sm:mr-auto">{t("tutorClass.newClass.quickCreate")}</span>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => window.open("https://meet.google.com/new", "_blank", "noopener,noreferrer")}>
                    Google Meet
                    <ExternalLink aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="outline" onClick={() => window.open("https://zoom.us/start/videoconference", "_blank", "noopener,noreferrer")}>
                    Zoom
                    <ExternalLink aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </FormSection>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <FormSection
            id="new-class-review"
            icon={Share2}
            tone="brand"
            title="ตรวจสอบข้อมูลก่อนเปิดคลาส"
            description="หลังกดเปิดคลาส ระบบจะสร้างลิงก์เชิญและ QR Code ให้พร้อมแชร์เข้า LINE ทันที"
          >
            <dl className="divide-y divide-hairline overflow-hidden rounded-(--radius-ctl) border border-hairline">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">ชื่อคลาส</dt>
                <dd className="font-semibold text-fg">{form.name}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">หนังสือเรียน</dt>
                <dd className="font-semibold text-fg">{selectedBookLabel}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">ตารางเรียน</dt>
                <dd className="text-right text-sm font-medium text-fg">
                  {schedule} ({totalHours} {t("tutorClass.newClass.hoursUnit")})
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <dt className="type-label text-fg-muted">ราคาแพ็กเกจ (บาท)</dt>
                <dd className="font-semibold text-fg tabular">
                  {isFreeCoupon ? "ฟรี (ใช้คูปองชั่วโมงสอน)" : parsedPriceSatang !== null ? formatSatang(parsedPriceSatang) : "–"}
                </dd>
              </div>
              {form.meetingUrl.trim() ? (
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                  <dt className="type-label text-fg-muted">ลิงก์ห้องเรียน</dt>
                  <dd className="max-w-full truncate font-mono text-xs text-fg-muted">{form.meetingUrl.trim()}</dd>
                </div>
              ) : null}
            </dl>
          </FormSection>

          <FormSection
            id="new-class-line-preview"
            icon={MessageCircle}
            tone="teal"
            title="ตัวอย่างข้อความเชิญเข้า LINE"
            description={thaiCopy("หลังเปิดคลาส ระบบจะเติมลิงก์สมัครและ QR Code ของคลาสนี้ให้อัตโนมัติ")}
          >
            <pre className="ds-well whitespace-pre-wrap break-words px-3.5 py-3 font-sans text-sm leading-[1.6] text-fg">
              {lineInviteText}
            </pre>
            <Button type="button" variant="outline" size="lg" className="mt-3" onClick={() => void copyInvite(lineInviteText)}>
              {copiedInvite ? <CheckCircle2 aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copiedInvite ? "คัดลอกข้อความแล้ว" : "คัดลอกข้อความตัวอย่าง"}
            </Button>
          </FormSection>
        </>
      ) : null}

      <StickyActions className="flex-col items-stretch gap-3 md:flex-row md:items-center lg:static lg:bottom-auto lg:z-auto lg:border-clay-rim lg:bg-surface-elevated lg:shadow-[var(--shadow-card)]">
        {errorText ? (
          <p role="alert" className="flex items-start gap-1.5 type-label text-danger-fg md:mr-auto">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{errorText}</span>
          </p>
        ) : (
          <p className="hidden type-body-s text-fg-muted md:mr-auto md:block">
            <span className="tabular font-medium text-fg">ขั้นที่ {step}/3</span>
            {selectedDates.length > 0 ? (
              <span className="ml-2 tabular">
                · {totalHours} / {maxHours} {t("tutorClass.newClass.hoursUnit")}
              </span>
            ) : null}
          </p>
        )}

        <div className="flex items-center gap-2">
          {step === 1 ? (
            <Link href="/dashboard/classes" className={cn(buttonVariants({ variant: "outline", size: "xl" }), "md:h-11")}>
              {t("shell.cancel")}
            </Link>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xl"
              className="md:h-11"
              disabled={loading}
              onClick={() => goToStep((step - 1) as 1 | 2)}
            >
              <ArrowLeft aria-hidden="true" />
              ย้อนกลับ
            </Button>
          )}

          {step < 3 ? (
            <Button
              type="button"
              size="xl"
              className="flex-1 md:h-11 md:flex-none"
              onClick={handleNext}
              disabled={step === 2 && overLimit}
            >
              {step === 1 ? "ถัดไป: ตั้งตาราง & ราคา" : "ถัดไป: ตรวจสอบ & แชร์"}
              <ArrowRight aria-hidden="true" />
            </Button>
          ) : (
            <Button
              id="btn-submit-create-class"
              type="submit"
              size="xl"
              className="h-auto min-h-12 flex-1 py-2 whitespace-normal md:h-11 md:min-h-0 md:flex-none md:py-0"
              loading={loading}
              disabled={overLimit}
            >
              <span className="min-w-0">
                {thaiLabel(loading ? t("tutorClass.newClass.creating") : "เปิดคลาสและรับ QR เชิญนักเรียน")}
              </span>
            </Button>
          )}
        </div>
      </StickyActions>
    </form>
  );
}
