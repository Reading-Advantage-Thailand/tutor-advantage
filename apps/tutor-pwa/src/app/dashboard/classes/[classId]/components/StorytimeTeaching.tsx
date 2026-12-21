"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { storytimeParts, type StorytimeOutline } from "@tutor-advantage/shared-config/dist/storytimeView";
import { StarProgressBar } from "@tutor-advantage/ui";
import { Chip, Notice, Skeleton, fieldControlClass, toast } from "@/components/app";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getStorytimeOutline, markStorytimeDayTaught } from "./storytimeActions";

const teachingDays = ["บทเรียนเสียง", "บทเรียนนิทาน", "สะกดและอ่าน", "อ่านและเขียน", "เล่นและตรวจสอบ"];
const TOTAL_STORYTIME_PLANS = 40;

/**
 * Storytime daily teaching plan & 1-tap `บันทึกการสอนวันนี้ X/40 คาบ` bar.
 * Strictly separate from scheduled AttendanceRecord (เช็กชื่อเข้าเรียน).
 */
export function StorytimeTeaching({ cycleId }: { cycleId: string }) {
  const [outline, setOutline] = useState<StorytimeOutline | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [locale, setLocale] = useState("th");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getStorytimeOutline(cycleId)
      .then((data) => {
        if (active) {
          setOutline(data);
          setError("");
        }
      })
      .catch(() => {
        if (active) setError("โหลดแผนสอนไม่สำเร็จ");
      });
    return () => {
      active = false;
    };
  }, [cycleId, attempt]);

  const week =
    outline?.weeks.find((w) => w.week === selected) ??
    outline?.weeks.find((w) => w.taughtDays.length < 5) ??
    outline?.weeks[0];
  const days = [1, 2, 3, 4, 5];

  const totalTaught = outline?.weeks.reduce((n, w) => n + w.taughtDays.length, 0) ?? 0;
  const nextUntaughtDay = week ? days.find((d) => !week.taughtDays.includes(d)) : undefined;

  async function mark(weekNumber: number, day: number) {
    setSaving(true);
    setError("");
    try {
      await markStorytimeDayTaught(cycleId, weekNumber, day);
      setSelected(weekNumber);
      setOutline(
        (prev) =>
          prev && {
            ...prev,
            weeks: prev.weeks.map((w) =>
              w.week !== weekNumber || w.taughtDays.includes(day)
                ? w
                : { ...w, taughtDays: [...w.taughtDays, day] },
            ),
          },
      );
      toast.success(`บันทึกการสอนสัปดาห์ที่ ${weekNumber} วันที่ ${day} เรียบร้อย`);
    } catch {
      setError("บันทึกคาบที่สอนไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 border-t border-hairline p-4 md:p-5">
      {error ? (
        <Notice
          tone="danger"
          role="alert"
          title={error}
          action={
            <Button size="sm" variant="outline" onClick={() => setAttempt((a) => a + 1)}>
              โหลดใหม่
            </Button>
          }
        />
      ) : null}

      {!outline && !error ? (
        <div role="status" className="space-y-3" aria-label="กำลังโหลดแผนสอน">
          <Skeleton className="h-14 w-full rounded-(--radius-ctl)" />
          <Skeleton className="h-11 w-full rounded-(--radius-ctl)" />
          <Skeleton className="h-11 w-full rounded-(--radius-ctl)" />
        </div>
      ) : null}

      {outline && week ? (
        <>
          <div className="ds-well flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="type-section text-fg">แผนสอนรายวัน Storytime</h3>
                <span className="text-sm font-semibold text-fg tabular">
                  สอนแล้ว {totalTaught}/{TOTAL_STORYTIME_PLANS} คาบ
                </span>
              </div>
              <StarProgressBar
                value={totalTaught}
                max={TOTAL_STORYTIME_PLANS}
                tone="brand"
                size="sm"
                label={`สอนแล้ว ${totalTaught} จาก ${TOTAL_STORYTIME_PLANS} คาบ`}
              />
              <p className="text-xs leading-[1.5] text-fg-muted">
                แยกจากการเช็กชื่อนักเรียนเข้าเรียน
              </p>
            </div>
            {nextUntaughtDay !== undefined && week.launchable ? (
              <Button
                size="lg"
                className="w-full shrink-0 sm:w-auto"
                disabled={saving}
                loading={saving}
                onClick={() => void mark(week.week, nextUntaughtDay)}
              >
                <Check aria-hidden="true" />
                <span className="tabular">
                  บันทึกการสอนวันนี้ {Math.min(TOTAL_STORYTIME_PLANS, totalTaught + 1)}/{TOTAL_STORYTIME_PLANS} คาบ
                </span>
              </Button>
            ) : (
              <Chip tone="success" dot>
                {week.taughtDays.length >= 5 ? "สอนครบสัปดาห์นี้แล้ว" : "ยังไม่เปิด"}
              </Chip>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label className="flex flex-col gap-1 text-sm font-medium text-fg">
              เลือกสัปดาห์
              <select className={fieldControlClass} value={week.week} onChange={(e) => setSelected(Number(e.target.value))}>
                {outline.weeks.map((w) => (
                  <option key={w.week} value={w.week}>
                    สัปดาห์ {w.week} · {w.title} ({w.taughtDays.length}/5 คาบ)
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-fg">
              ภาษาใน Storytime
              <select className={fieldControlClass} value={locale} onChange={(e) => setLocale(e.target.value)}>
                <option value="th">ไทย</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>

          {week.kind === "review" ? (
            <Notice tone="info">ทบทวนกับสื่อที่เผยแพร่แล้วจากสัปดาห์ 1–7</Notice>
          ) : null}

          <ul className="divide-y divide-hairline overflow-hidden rounded-(--radius-ctl) border border-hairline">
            {days.map((day) => {
              const taught = week.taughtDays.includes(day);
              return (
                <li
                  key={day}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
                    taught && "bg-surface-muted",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-fg">
                        วันที่ {day} · {week.kind === "review" ? "ทบทวน" : teachingDays[day - 1]}
                      </p>
                      {taught ? (
                        <Chip tone="success" size="sm" icon={Check}>
                          สอนแล้ว
                        </Chip>
                      ) : (
                        <Chip tone="neutral" size="sm" dot>
                          รอสอน
                        </Chip>
                      )}
                    </div>
                    <span className="text-xs text-fg-muted tabular">30 นาที</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <form action="/api/storytime/enter" method="post">
                      <input type="hidden" name="cycleId" value={cycleId} />
                      <input type="hidden" name="week" value={week.week} />
                      <input type="hidden" name="locale" value={locale} />
                      {week.kind === "teach" ? <input type="hidden" name="day" value={day} /> : null}
                      <Button
                        type="submit"
                        variant="outline"
                        disabled={!week.launchable}
                        aria-label={`${week.kind === "review" ? "เปิดกิจกรรมทบทวน" : "เปิดแผนสอน"} วันที่ ${day}`}
                      >
                        {week.kind === "review" ? "เปิดสื่อทบทวน" : "เปิดแผนสอน"}
                        <ExternalLink aria-hidden="true" />
                      </Button>
                    </form>
                    <Button
                      variant={taught ? "ghost" : "tonal"}
                      disabled={saving || taught || !week.launchable}
                      onClick={() => void mark(week.week, day)}
                    >
                      {taught ? <Check aria-hidden="true" /> : null}
                      {taught ? "สอนแล้ว" : "บันทึกว่าสอนแล้ว"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          <details className="rounded-(--radius-ctl) border border-hairline px-4 py-3">
            <summary className="cursor-pointer font-semibold text-fg">
              กิจกรรมบ้านที่นักเรียนทำแล้ว · สัปดาห์ {week.week}
            </summary>
            {!outline.learners?.length ? (
              <p className="mt-2 text-sm text-fg-muted">ยังไม่มีนักเรียนที่มีสิทธิ์ในเล่มนี้</p>
            ) : (
              <ul className="mt-2 divide-y divide-hairline">
                {outline.learners.map((learner) => {
                  const parts = learner.weeks.find((w) => w.week === week.week)?.completedParts ?? [];
                  return (
                    <li key={learner.userId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                      <strong className="text-fg">{learner.displayName}</strong>
                      <span className="text-fg-muted">
                        {week.kind === "review"
                          ? "ดูผลตามสัปดาห์ของกิจกรรมเดิม"
                          : parts.length
                            ? parts.map((p) => storytimeParts[p]).join(" · ")
                            : "ยังไม่มีกิจกรรมที่ทำจบ"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </details>
        </>
      ) : null}
    </div>
  );
}
