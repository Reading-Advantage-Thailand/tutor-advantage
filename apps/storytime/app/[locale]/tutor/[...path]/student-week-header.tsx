"use client";

import { ChevronDown, ChevronLeft, Volume2, VolumeX } from "lucide-react";
import { useSoundEffects } from "@tutor-advantage/ui";
import styles from "./student-week-header.module.css";

type HeaderProps = {
  locale: "th" | "en";
  level: number;
  week: number;
  title: string;
  part?: "book" | "decodable" | "song" | null;
  backHref: string;
  weeks: number[];
  weekTitles?: Record<string, string>;
};

/** Reedy Universe unified Return Bar: back to Tutor Adventure Path + week switcher + sound toggle. */
export function StudentWeekHeader({ locale, level, week, title, part, backHref, weeks, weekTitles }: HeaderProps) {
  const { muted, setMuted } = useSoundEffects();
  const thai = locale === "th";
  const weekLabel = (number: number) => thai ? `สัปดาห์ที่ ${number}` : `Week ${number}`;
  const backLabel = thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class";
  const muteLabel = muted
    ? (thai ? "เปิดเสียงเอฟเฟกต์" : "Unmute sound effects")
    : (thai ? "ปิดเสียงเอฟเฟกต์" : "Mute sound effects");

  function changeWeek(next: number) {
    if (next === week || (next !== 8 && !weeks.includes(next))) return;
    const route = next === 8 ? "review" : `st/${level}/${next}${part ? "?part=" + part : ""}`;
    window.location.assign(`/${locale}/tutor/${route}`);
  }

  return (
    <nav className={styles.bar} aria-label="Storytime">
      <a href={backHref} aria-label={backLabel} title={backLabel} className={styles.back}>
        <ChevronLeft aria-hidden="true" width={22} height={22} strokeWidth={2.5} />
      </a>
      <div className={styles.picker}>
        <div className={styles.context}>{thai ? "ระดับ" : "Level"} {level} · {weekLabel(week)}</div>
        <div className={styles.titleLine}>
          <h1 lang={week === 8 ? locale : "en"}>{title}</h1>
          <ChevronDown aria-hidden="true" width={16} height={16} strokeWidth={2.2} />
        </div>
        <select aria-label={thai ? "เลือกสัปดาห์" : "Choose week"} value={week} onChange={event => changeWeek(Number(event.target.value))}>
          {weeks.map(n => {
            const name = n === week ? title : weekTitles?.[n];
            return <option key={n} value={n}>{name ? `${weekLabel(n)} · ${name}` : weekLabel(n)}</option>;
          })}
          <option value={8}>{weekLabel(8)} · {thai ? "ทบทวน" : "Review"}</option>
        </select>
      </div>
      <button
        type="button"
        onClick={() => setMuted(!muted)}
        aria-pressed={muted}
        aria-label={muteLabel}
        title={muteLabel}
        className={styles.sfxBtn}
      >
        {muted
          ? <VolumeX aria-hidden="true" width={20} height={20} strokeWidth={2.2} />
          : <Volume2 aria-hidden="true" width={20} height={20} strokeWidth={2.2} />}
      </button>
    </nav>
  );
}
