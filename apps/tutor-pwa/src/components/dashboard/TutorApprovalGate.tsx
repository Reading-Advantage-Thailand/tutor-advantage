"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import {
  Card,
  CardHeader,
  IconTile,
  Notice,
  TextAreaField,
  TextField,
  toast,
} from "@/components/app";
import type { TutorApplicationSnapshot } from "@/components/app/ShellContext";
import { Button } from "@/components/ui/button";
import { submitTutorApplicationAction } from "@/app/dashboard/tutor-approval-actions";

export interface TutorApprovalGateProps {
  user: {
    displayName?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    tutorApprovalStatus?: string | null;
    tutorApprovalComment?: string | null;
    tutorApplication?: TutorApplicationSnapshot | null;
    [key: string]: unknown;
  };
}

export function TutorApprovalGate({ user }: TutorApprovalGateProps) {
  const router = useRouter();
  const app = user.tutorApplication;
  const isRejected = user.tutorApprovalStatus === "REJECTED";
  const alreadySubmitted = Boolean(app?.submittedAt);

  const initialName =
    app?.fullName ||
    (user.displayName && user.displayName !== user.email ? user.displayName : "") ||
    "";
  const [fullName, setFullName] = useState(initialName);
  const [phoneNumber, setPhoneNumber] = useState(app?.phoneNumber || user.phoneNumber || "");
  const [lineId, setLineId] = useState(app?.lineId || "");
  const [teachingExperience, setTeachingExperience] = useState(app?.teachingExperience || "");
  const [qualifications, setQualifications] = useState(app?.qualifications || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("กรุณากรอกชื่อ-นามสกุลจริงอย่างน้อย 2 ตัวอักษร");
      return;
    }
    if (phoneNumber.trim().length < 9) {
      setError("กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ (อย่างน้อย 9 หลัก)");
      return;
    }
    if (teachingExperience.trim().length < 10) {
      setError("กรุณาระบุประวัติหรือประสบการณ์การสอนอย่างน้อย 10 ตัวอักษร");
      return;
    }

    setSaving(true);
    try {
      const res = await submitTutorApplicationAction({
        fullName,
        phoneNumber,
        lineId,
        teachingExperience,
        qualifications,
      });
      if (!res.ok) {
        setError(res.message || "ส่งข้อมูลผู้สมัครไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
        return;
      }
      toast.success("ส่งข้อมูลผู้สมัครเรียบร้อยแล้ว ทีมงานจะตรวจสอบและแจ้งผลภายใน 1–3 วันทำการ");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Notice
        tone={isRejected ? "danger" : alreadySubmitted ? "info" : "warning"}
        icon={isRejected ? ShieldAlert : Clock}
        title={
          isRejected
            ? "คำขอเป็นผู้สอนไม่ผ่านการอนุมัติ"
            : alreadySubmitted
              ? "บัญชีของคุณอยู่ระหว่างรอการตรวจสอบและอนุมัติเป็นผู้สอน"
              : "กรุณาส่งข้อมูลผู้สมัครเพื่อรับการอนุมัติก่อนเริ่มสอน"
        }
      >
        <div className="flex flex-col gap-1.5">
          {isRejected && user.tutorApprovalComment ? (
            <p className="font-semibold">เหตุผลจากทีมงาน: {user.tutorApprovalComment}</p>
          ) : null}
          <p>
            {isRejected
              ? "กรุณาแก้ไขข้อมูลผู้สมัครด้านล่างและส่งให้ทีมงานตรวจสอบใหม่อีกครั้ง"
              : "ผู้สมัครครูใหม่ทุกคนต้องผ่านการตรวจสอบคุณสมบัติและการอนุมัติจากทีมงานก่อน จึงจะสามารถสร้างคลาส วางลิงก์ห้องเรียน และเปิดรับนักเรียนได้ (ใช้เวลาตรวจสอบ 1–3 วันทำการ)"}
          </p>
        </div>
      </Notice>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card padding="md" as="section" aria-labelledby="tutor-application-title">
          <CardHeader
            id="tutor-application-title"
            icon={<IconTile icon={UserCheck} tone="brand" />}
            title="ข้อมูลผู้สมัครเป็นผู้สอน"
            description="ทีมงานใช้ข้อมูลนี้เพื่อคัดกรองคุณสมบัติและติดต่อนัดประเมินเบื้องต้นก่อนอนุมัติสิทธิ์การสอน"
          />

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            <TextField
              label="ชื่อ-นามสกุลจริง"
              required
              placeholder="เช่น นางสาวมานี ใจดี"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                label="เบอร์โทรศัพท์ที่ติดต่อได้"
                required
                inputMode="tel"
                placeholder="0812345678"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
              <TextField
                label="LINE ID"
                optional
                placeholder="เช่น @teacher.name"
                value={lineId}
                onChange={(e) => setLineId(e.target.value)}
              />
            </div>
            <TextAreaField
              label="ประวัติและประสบการณ์การสอน"
              required
              rows={3}
              placeholder="ระบุระดับชั้นที่เคยสอน วิชาที่ถนัด หรือประสบการณ์สอนภาษาอังกฤษ (อย่างน้อย 10 ตัวอักษร)"
              value={teachingExperience}
              onChange={(e) => setTeachingExperience(e.target.value)}
            />
            <TextAreaField
              label="วุฒิการศึกษา / ใบรับรองภาษาอังกฤษ (ถ้ามี)"
              optional
              rows={2}
              placeholder="เช่น ปริญญาตรีครุศาสตร์, IELTS 7.5, TOEIC 850, TEFL"
              value={qualifications}
              onChange={(e) => setQualifications(e.target.value)}
            />

            {error ? (
              <Notice tone="danger" role="alert">
                {error}
              </Notice>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {alreadySubmitted && app?.submittedAt ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-success-fg">
                  <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
                  ส่งข้อมูลล่าสุดแล้ว รอทีมงานตรวจสอบ
                </span>
              ) : (
                <span className="text-sm text-fg-muted">กรุณากรอกข้อมูลให้ครบถ้วน</span>
              )}
              <Button type="submit" loading={saving}>
                {alreadySubmitted ? "อัปเดตข้อมูลผู้สมัคร" : "ส่งข้อมูลเพื่อขออนุมัติสอน"}
              </Button>
            </div>
          </form>
        </Card>

        <Card padding="md" as="section" aria-labelledby="tutor-onboarding-steps-title">
          <CardHeader
            id="tutor-onboarding-steps-title"
            icon={<IconTile icon={ShieldCheck} tone="teal" />}
            title="ขั้นตอนก่อนเริ่มสอนและรับรายได้"
          />
          <ol className="mt-4 flex flex-col gap-3 text-sm leading-[1.6] text-fg-muted">
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-fg tabular">
                1
              </span>
              <span>
                <strong className="text-fg">ส่งข้อมูลและรอทีมงานอนุมัติสิทธิ์การสอน:</strong> ทีมงานตรวจสอบประวัติและติดต่อกลับภายใน 1–3 วันทำการ เมื่ออนุมัติแล้วจึงจะสร้างคลาสและเปิดสอนได้
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-fg tabular">
                2
              </span>
              <span>
                <strong className="text-fg">สอนตามหลักสูตรกลางผ่านระบบ:</strong> ใช้ห้องเรียน Interactive บนแพลตฟอร์มควบคู่กับ Google Meet เพื่อให้แพลตฟอร์มติดตามการเข้าสอนและพัฒนาการผู้เรียนได้
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-fg tabular">
                3
              </span>
              <span>
                <strong className="text-fg">ยืนยันตัวตนเพื่อรับโอนเงิน (แยกจากสิทธิ์สอน):</strong> แม้ได้รับอนุมัติสอนแล้ว คุณต้องอัปโหลดบัตรประชาชน/พาสปอร์ตและสมุดบัญชีธนาคารให้ผ่านสถานะยืนยันแล้ว (VERIFIED) จึงจะรับโอนรายได้เข้าบัญชีได้
              </span>
            </li>
          </ol>
          <div className="mt-4 border-t border-hairline pt-3">
            <Link
              href="/dashboard/settings#verify"
              className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-fg underline decoration-brand-fg/40 underline-offset-4 hover:decoration-brand-fg"
            >
              เตรียมส่งเอกสารยืนยันตัวตนเพื่อรับเงินล่วงหน้า →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
