"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { BookOpen, Check, ChevronDown, ChevronRight, Globe2, Music2, RotateCcw, Volume2 } from "lucide-react";
import { storytimeParts, type StorytimeOutline, type StorytimePart } from "@tutor-advantage/shared-config/dist/storytimeView";
import { BottomSheet, ProgressBar, Surface } from "../../../../components/mobile";
import { useLiff } from "../../../../components/providers/LiffProvider";
import { Button } from "@/components/ui/button";
import { fetchWithAuth } from "../../../../lib/api";
import { useCachedResource } from "@/lib/cachedResource";
import { cn } from "@/lib/utils";

const parts = ["book", "decodable", "song"] as const;
const activityIcons = { book: BookOpen, decodable: Volume2, song: Music2, review: RotateCcw };
const tileColors = { book: "bg-tile-brand text-icon-brand", decodable: "bg-tile-orange text-icon-orange", song: "bg-tile-purple text-icon-purple" };
type Action = StorytimePart | "review";

function initialLocale(key: string) {
  try { return localStorage.getItem(key) === "en" ? "en" : "th"; }
  catch { return "th"; }
}

function weekForPractice({ weeks, currentWeek }: StorytimeOutline, pickedWeek: number | null) {
  const available = weeks.filter(w => w.launchable);
  return available.find(w => w.week === pickedWeek)
    ?? available.find(w => w.week === currentWeek)
    ?? available.find(w => w.kind === "teach" && w.completedParts.length < parts.length)
    ?? available.find(w => w.kind === "review")
    ?? available[0];
}

function PracticeCard({ outline, userId, refetch }: { outline: StorytimeOutline; userId: string; refetch: () => Promise<unknown> }) {
  const languageKey = `storytime:locale:${userId}`;
  const [pickedWeek, setPickedWeek] = useState<number | null>(null);
  const [locale, setLocale] = useState(() => initialLocale(languageKey));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [opening, setOpening] = useState<Action | null>(null);
  const submitting = useRef(false);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      submitting.current = false;
      setOpening(null);
      if (event.persisted) {
        setPickedWeek(null);
        void refetch();
      }
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [refetch]);

  const week = weekForPractice(outline, pickedWeek);
  if (!week) return <Surface><p role="status">ยังไม่มีสัปดาห์ที่เปิดให้เรียน</p></Surface>;
  const isReview = week.kind === "review";
  const primary: Action = isReview ? "review" : parts.find(part => !week.completedParts.includes(part)) ?? "book";
  const PrimaryIcon = activityIcons[primary];
  const published = outline.weeks.filter(w => w.launchable && w.kind === "teach");
  const completed = published.reduce((sum, w) => sum + w.completedParts.length, 0);
  const total = published.length * parts.length;
  const primaryLabel = primary === "review" ? "ทบทวนสัปดาห์ 1–7" : storytimeParts[primary] + (week.completedParts.includes(primary) ? "อีกครั้ง" : "");

  function chooseWeek(weekNumber: number) {
    setPickedWeek(weekNumber);
    setPickerOpen(false);
  }

  function changeLanguage(value: string) {
    const language = value === "en" ? "en" : "th";
    setLocale(language);
    try { localStorage.setItem(languageKey, language); } catch { /* The device may block storage. */ }
  }

  function launch(event: FormEvent<HTMLFormElement>) {
    if (submitting.current) {
      event.preventDefault();
      return;
    }
    submitting.current = true;
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setOpening((button?.value || primary) as Action);
  }

  return (
    <>
      <Surface as="section" aria-labelledby={titleId} padding="none" className="overflow-hidden">
        <div className="px-4 pt-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <button ref={pickerButton} type="button" aria-haspopup="dialog" aria-expanded={pickerOpen}
              aria-label={`เลือกสัปดาห์ กำลังดูสัปดาห์ที่ ${week.week}`} onClick={() => setPickerOpen(true)}
              className="flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-brand-fg hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand-fg">
              สัปดาห์ที่ {week.week}<ChevronDown className="size-4" aria-hidden="true" />
            </button>
            <label className="relative flex min-h-11 min-w-16 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm text-fg-muted hover:bg-surface-muted focus-within:outline-2 focus-within:outline-brand-fg">
              <Globe2 className="size-4" aria-hidden="true" />
              <span aria-hidden="true">{locale === "en" ? "English" : "ไทย"}</span>
              <select aria-label="ภาษาใน Storytime" name="localePreference" value={locale} onChange={e => changeLanguage(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer touch-manipulation bg-surface text-base text-fg opacity-0">
                <option value="th">ไทย</option><option value="en">English</option>
              </select>
            </label>
          </div>
          <h3 id={titleId} className="mt-0.5 break-words font-heading text-[2rem] font-semibold leading-tight text-balance text-fg" lang={isReview ? "th" : "en"}>
            {isReview ? "สัปดาห์ทบทวน" : week.title}
          </h3>
          <form method="post" action="/api/storytime/enter" onSubmit={launch} className="mt-4">
            <input type="hidden" name="cycleId" value={outline.cycleId} />
            <input type="hidden" name="week" value={week.week} />
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" name={primary === "review" ? undefined : "part"} value={primary}
              aria-disabled={!!opening} variant="brand" size="cta" className="w-full touch-manipulation">
              <PrimaryIcon aria-hidden="true" />
              {opening === primary ? "กำลังเปิด…" : primaryLabel}
            </Button>
            {!isReview && (
              <div className="mt-2 divide-y divide-hairline">
                {parts.filter(part => part !== primary).map(part => {
                  const Icon = activityIcons[part];
                  return (
                    <button key={part} type="submit" name="part" value={part} aria-disabled={!!opening}
                      className="flex min-h-14 w-full touch-manipulation items-center gap-3 rounded-lg px-1 text-start text-base font-medium text-fg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-fg">
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", tileColors[part])}>
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="flex-1">{opening === part ? "กำลังเปิด…" : storytimeParts[part]}</span>
                      {week.completedParts.includes(part) && <span className="flex items-center gap-1 text-xs text-success-fg"><Check className="size-4" aria-hidden="true" />ทำแล้ว</span>}
                      <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </form>
          <span role="status" className="sr-only">{opening ? "กำลังเปิดกิจกรรม Storytime…" : ""}</span>
        </div>
        {total > 0 && <div className="mt-3 border-t border-hairline bg-surface-muted/50 px-4 py-3 sm:px-5">
          <p className="mb-1.5 text-sm text-fg-muted">ทำแล้ว <strong className="font-semibold tabular-nums text-fg">{completed} จาก {total}</strong> กิจกรรม</p>
          <ProgressBar size="sm" label="กิจกรรมที่ทำจบทั้งเล่ม" value={completed / total * 100} />
        </div>}
      </Surface>
      <BottomSheet open={pickerOpen} onOpenChange={setPickerOpen} onClosed={() => pickerButton.current?.focus({ preventScroll: true })} title="เลือกสัปดาห์">
        <ul className="divide-y divide-hairline">
          {outline.weeks.map(w => (
            <li key={w.week}>
              <button type="button" disabled={!w.launchable} aria-current={w.week === week.week ? "true" : undefined}
                onClick={() => chooseWeek(w.week)}
                className="flex min-h-14 w-full touch-manipulation items-center gap-3 rounded-lg px-2 text-start hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand-fg disabled:opacity-50">
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl font-semibold tabular-nums", w.week === week.week ? "bg-brand-soft text-brand-fg" : "bg-surface-muted text-fg-muted")}>
                  <span className="sr-only">สัปดาห์ที่ </span>{w.week}
                </span>
                <span className="min-w-0 flex-1 break-words font-medium" lang={w.kind === "review" ? "th" : "en"}>{w.kind === "review" ? "ทบทวน" : w.title}</span>
                {!w.launchable ? <span className="text-xs text-fg-muted">ยังไม่เปิด</span> :
                  w.week === outline.currentWeek ? <span className="text-xs text-brand-fg">สัปดาห์นี้</span> :
                  w.kind === "teach" && w.completedParts.length === parts.length ? <span className="text-xs text-success-fg">ครบแล้ว</span> : null}
                {w.week === week.week && <Check className="size-5 text-brand-fg" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  );
}

export function StorytimeActivities({ cycleId }: { cycleId: string }) {
  const { profile } = useLiff();
  const cacheKey = profile ? profile.userId + ":storytime:" + cycleId : null;
  const { data, error, refetch } = useCachedResource<StorytimeOutline>(
    cacheKey, () => fetchWithAuth("/book-cycles/" + encodeURIComponent(cycleId) + "/storytime"), { staleTime: 0 },
  );
  if (error) return <Surface><div role="alert">โหลดกิจกรรม Storytime ไม่สำเร็จ</div>
    <Button variant="outline" size="touch" className="mt-2" onClick={() => void refetch()}>ลองอีกครั้ง</Button></Surface>;
  if (!data || !profile) return <Surface><p role="status">กำลังโหลดกิจกรรม…</p></Surface>;
  return <PracticeCard key={cacheKey} outline={data} userId={profile.userId} refetch={refetch} />;
}
