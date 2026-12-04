"use client";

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

/** Let a learner revisit the same activity in another released week. */
export function StudentWeekHeader({ locale, level, week, title, part, backHref, weeks, weekTitles }: HeaderProps) {
  const thai = locale === "th";
  const weekLabel = (number: number) => thai ? `สัปดาห์ที่ ${number}` : `Week ${number}`;
  const backLabel = thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class";
  function changeWeek(next: number) {
    if (next === week || (next !== 8 && !weeks.includes(next))) return;
    const route = next === 8 ? "review" : `st/${level}/${next}${part ? "?part=" + part : ""}`;
    window.location.assign(`/${locale}/tutor/${route}`);
  }
  return (
    <nav className={styles.bar} aria-label="Storytime">
      <a href={backHref} aria-label={backLabel} title={backLabel} className={styles.back}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m14.5 5-7 7 7 7" />
        </svg>
      </a>
      <div className={styles.picker}>
        <div className={styles.context}>{thai ? "ระดับ" : "Level"} {level} · {weekLabel(week)}</div>
        <div className={styles.titleLine}>
          <h1 lang={week === 8 ? locale : "en"}>{title}</h1>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </div>
        <select aria-label={thai ? "เลือกสัปดาห์" : "Choose week"} value={week} onChange={event => changeWeek(Number(event.target.value))}>
          {weeks.map(n => {
            const name = n === week ? title : weekTitles?.[n];
            return <option key={n} value={n}>{name ? `${weekLabel(n)} · ${name}` : weekLabel(n)}</option>;
          })}
          <option value={8}>{weekLabel(8)} · {thai ? "ทบทวน" : "Review"}</option>
        </select>
      </div>
    </nav>
  );
}
