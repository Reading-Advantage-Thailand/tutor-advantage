"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { storytimeParts, type StorytimeOutline } from "@tutor-advantage/shared-config/dist/storytimeView";
import { fieldControlClass } from "@/components/app";
import { Button } from "@/components/ui/button";
import { getStorytimeOutline, markStorytimeDayTaught } from "./storytimeActions";

const teachingDays = ["บทเรียนเสียง", "บทเรียนนิทาน", "สะกดและอ่าน", "อ่านและเขียน", "เล่นและตรวจสอบ"];

export function StorytimeTeaching({ cycleId }: { cycleId: string }) {
  const [outline, setOutline] = useState<StorytimeOutline | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [locale, setLocale] = useState("th");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    getStorytimeOutline(cycleId).then(data => {
      if (active) { setOutline(data); setError(""); }
    }).catch(() => { if (active) setError("โหลดแผนสอนไม่สำเร็จ"); });
    return () => { active = false; };
  }, [cycleId, attempt]);
  const week = outline?.weeks.find(w => w.week === selected)
    ?? outline?.weeks.find(w => w.taughtDays.length < 5)
    ?? outline?.weeks[0];
  const days = [1, 2, 3, 4, 5];
  async function mark(weekNumber: number, day: number) {
    setSaving(true);
    setError("");
    try {
      await markStorytimeDayTaught(cycleId, weekNumber, day);
      setSelected(weekNumber);
      setOutline(prev => prev && ({ ...prev, weeks: prev.weeks.map(w => w.week !== weekNumber || w.taughtDays.includes(day)
        ? w : { ...w, taughtDays: [...w.taughtDays, day] }) }));
    } catch { setError("บันทึกคาบที่สอนไม่สำเร็จ กรุณาลองอีกครั้ง"); }
    finally { setSaving(false); }
  }
  return (
    <div className="space-y-4 p-4 md:p-5">
      {error && <div role="alert" className="flex items-center gap-3"><span>{error}</span>
        <Button size="sm" variant="outline" onClick={() => setAttempt(a => a + 1)}>โหลดใหม่</Button></div>}
      {!outline && !error && <p role="status">กำลังโหลดแผนสอน…</p>}
      {outline && week && <>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="type-section text-fg">แผนสอนรายวัน</h3>
          <p className="text-sm text-fg-muted">สอนแล้ว {outline.weeks.reduce((n, w) => n + w.taughtDays.length, 0)} จาก 40 คาบ</p>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">เลือกสัปดาห์
          <select className={fieldControlClass} value={week.week} onChange={e => setSelected(Number(e.target.value))}>
            {outline.weeks.map(w => <option key={w.week} value={w.week}>{w.week} · {w.title}</option>)}
          </select>
        </label>
        {week.kind === "review" && <p className="text-sm text-fg-muted">ทบทวนกับสื่อที่เผยแพร่แล้วจากสัปดาห์ 1–7</p>}
        <label className="flex items-center gap-3 text-sm font-medium">ภาษาใน Storytime
          <select className={fieldControlClass} value={locale} onChange={e => setLocale(e.target.value)}>
            <option value="th">ไทย</option><option value="en">English</option>
          </select>
        </label>
        <ul className="divide-y divide-hairline">
          {days.map(day => <li key={day} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div><p className="font-semibold">วันที่ {day} · {week.kind === "review" ? "ทบทวน" : teachingDays[day - 1]}</p>
              <span className="text-sm text-fg-muted">30 นาที</span></div>
            <div className="flex flex-wrap items-center gap-2">
              <form action="/api/storytime/enter" method="post">
                <input type="hidden" name="cycleId" value={cycleId} />
                <input type="hidden" name="week" value={week.week} />
                <input type="hidden" name="locale" value={locale} />
                {week.kind === "teach" && <input type="hidden" name="day" value={day} />}
                <Button type="submit" variant="outline" disabled={!week.launchable} aria-label={(week.kind === "review" ? "เปิดกิจกรรมทบทวน" : "เปิดแผนสอน") + " วันที่ " + day}>
                  {week.kind === "review" ? "เปิดสื่อทบทวน" : "เปิดแผนสอน"}<ExternalLink aria-hidden="true" />
                </Button>
              </form>
              <Button variant="ghost-brand" disabled={saving || week.taughtDays.includes(day) || !week.launchable}
                onClick={() => void mark(week.week, day)}>
                {week.taughtDays.includes(day) && <Check aria-hidden="true" />}
                {week.taughtDays.includes(day) ? "สอนแล้ว" : "บันทึกว่าสอนแล้ว"}
              </Button>
            </div>
          </li>)}
        </ul>
        <details className="rounded-xl border border-hairline px-4 py-3">
          <summary className="cursor-pointer font-semibold">กิจกรรมที่นักเรียนทำแล้ว · สัปดาห์ {week.week}</summary>
          {!outline.learners?.length ? <p className="mt-2 text-sm text-fg-muted">ยังไม่มีนักเรียนที่มีสิทธิ์ในเล่มนี้</p> :
            <ul className="mt-2 divide-y divide-hairline">
              {outline.learners.map(learner => {
                const parts = learner.weeks.find(w => w.week === week.week)?.completedParts ?? [];
                return <li key={learner.userId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <strong>{learner.displayName}</strong>
                  <span>{week.kind === "review" ? "ดูผลตามสัปดาห์ของกิจกรรมเดิม" : parts.length ? parts.map(p => storytimeParts[p]).join(" · ") : "ยังไม่มีกิจกรรมที่ทำจบ"}</span>
                </li>;
              })}
            </ul>}
        </details>
      </>}
    </div>
  );
}
