import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Check, ChevronRight } from "lucide-react";
import { readTutorAccess, TUTOR_COOKIE, tutorClassUrl, tutorEnabled, tutorPart } from "../../../../lib/tutor-access";
import { tutorWeek } from "../../../../lib/tutor-week";
import { signWeekMedia } from "../../../../lib/media/sign";
import { dayPartOf } from "../../../../lib/teacher-media";
import { questionScreenShows } from "../../../../lib/questions";
import { learnerContent } from "../../../../lib/learner-content";
import { placeFor } from "../../../../lib/look/places";
import { Frame } from "../../frame";
import { StorytimeReader, StorytimeDecodable } from "../../st/[level]/[week]/reader";
import { StorytimeSong } from "../../st/[level]/[week]/song";
import { TeacherWeekView } from "../../teacher/[level]/[week]/week-view";
import { TeacherLessonFlow } from "../../teacher/[level]/[week]/[day]/lesson-flow";
import { PracticeProgress } from "./practice-progress";
import { StudentWeekHeader } from "./student-week-header";

export const dynamic = "force-dynamic";
export const metadata = { robots: "noindex, nofollow" };

const tileLinkStyle =
  "inline-flex min-h-12 items-center rounded-[var(--radius-ctl)] border-2 border-clay-rim bg-surface px-4 py-2 font-semibold text-fg shadow-[0_var(--ledge-sm)_0_var(--clay-ledge)] transition-[transform,box-shadow,background-color] duration-[var(--duration-press)] ease-[var(--ease-out)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--clay-ledge)]";

const tonalLinkStyle =
  "inline-flex min-h-12 items-center rounded-[var(--radius-ctl)] border-2 border-brand-soft-border bg-brand-soft px-4 py-2 font-semibold text-brand-soft-fg shadow-[0_var(--ledge-sm)_0_var(--brand-soft-border)] transition-[transform,box-shadow,background-color] duration-[var(--duration-press)] ease-[var(--ease-out)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--brand-soft-border)]";

/** Renders the student or assigned teacher's authorized workbook on the Storytime host. */
export default async function TutorPage({ params, searchParams }: {
  params: Promise<{ locale: string; path: string[] }>;
  searchParams: Promise<{ part?: string | string[]; day?: string | string[] }>;
}) {
  const { locale, path } = await params;
  if (!tutorEnabled() || (locale !== "th" && locale !== "en")) notFound();
  const grant = (await cookies()).get(TUTOR_COOKIE)?.value;
  const access = await readTutorAccess(grant);
  if (!access) notFound();
  const base = `/${locale}/tutor`;
  const thai = locale === "th";
  const backHref = tutorClassUrl(access);
  const student = access.role === "student";
  const returnToClass = (
    <a className={tonalLinkStyle} href={backHref}>
      {thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class"}
    </a>
  );
  const reviewTitle = thai ? "ทบทวนหน่วยที่ 1" : "Unit 1 review";
  const t = await getTranslations({ locale });

  if (path.length === 1 && path[0] === "review") {
    // Review uses previously released materials. The unpublished week 8 file is never loaded.
    const previous = await Promise.all(access.weeks.map(week => tutorWeek(access, week)));
    return (
      <main
        className={student
          ? "mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 pb-8"
          : "mx-auto flex min-h-dvh max-w-xl flex-col gap-5 p-6"}
        data-place={student ? "meadow" : undefined}
        data-hero={student ? "path" : undefined}
      >
        {student ? (
          <StudentWeekHeader
            locale={locale}
            level={access.level}
            week={8}
            title={reviewTitle}
            backHref={backHref}
            weeks={access.weeks}
            weekTitles={access.weekTitles}
          />
        ) : (
          <>
            {returnToClass}
            <Frame title={reviewTitle} bar="Storytime Advantage" locale={locale} variant="cover" />
          </>
        )}
        <p className="rounded-[var(--radius-card)] border-2 border-clay-rim bg-surface px-4 py-3 text-[16px] leading-[1.65] text-fg shadow-[var(--shadow-card)]">
          {thai ? "เลือกสัปดาห์เพื่ออ่านหนังสือและร้องเพลงอีกครั้ง" : "Choose a week to reread the books and sing the song again."}
        </p>
        <ul className="grid gap-3">
          {previous.map(week => week && (
            <li key={week.meta.week}>
              <a className={`${tileLinkStyle} w-full justify-between gap-3`} href={`${base}/st/2/${week.meta.week}`}>
                <span>{t("barWeek", { week: week.meta.week })} · {week.meta.title}</span>
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-soft-fg" aria-hidden="true">
                  <ChevronRight className="size-5" strokeWidth={2.4} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const [view, level, weekSegment, daySegment] = path;
  const isTeacher = view === "teacher";
  if ((view !== "st" && !isTeacher) || (isTeacher && access.role !== "tutor") ||
    level !== "2" || !/^[1-7]$/.test(weekSegment ?? "") ||
    (daySegment !== undefined && (!isTeacher || !/^[1-5]$/.test(daySegment))) || path.length > 4) notFound();
  const weekNumber = Number(weekSegment);
  const week = await tutorWeek(access, weekNumber);
  if (!week) notFound();
  const seconds = Math.min(900, Math.floor((Date.parse(access.expiresAt) - Date.now()) / 1000));
  if (seconds <= 0) notFound();
  const mediaUrls = await signWeekMedia(week, {
    expiresIn: seconds, learnerView: !isTeacher, weekScope: { level: access.level, week: weekNumber },
  });
  if (isTeacher) {
    // The teaching routine only reads the loop status. Keep review comments and sources on the server.
    const loopStatus = week.approval?.loops?.status;
    const classroomWeek = { ...week, approval: loopStatus ? { loops: { status: loopStatus } } : undefined };
    const props = { week: classroomWeek, locale, mediaUrls, routePrefix: base, childViewLabel: t("teacherChildViewLink") };
    const teacherBar = (
      <nav className="sticky top-0 z-[var(--z-appbar)] flex flex-wrap items-center justify-between gap-3 border-b border-clay-rim bg-surface-nav px-4 py-3 shadow-[var(--shadow-bar)]">
        {returnToClass}
        <p className="text-[14px] leading-[1.5] text-fg-muted">
          {thai
            ? "สอนจบแล้วกลับไปบันทึกคาบสอนในคลาส Tutor (40 คาบทั้งหมด)"
            : "Return to your Tutor class after teaching to record today's period (40 total)."}
        </p>
      </nav>
    );
    if (!daySegment) return <>{teacherBar}<TeacherWeekView {...props} /></>;
    const day = Number(daySegment);
    if (!week.scripts.some(script => script.day === day)) notFound();
    return <>{teacherBar}<TeacherLessonFlow {...props} day={day} /></>;
  }

  const query = await searchParams;
  const explicit = tutorPart.safeParse(query.part);
  const day = typeof query.day === "string" && /^[1-5]$/.test(query.day) ? Number(query.day) : null;
  const part = explicit.success ? explicit.data : dayPartOf(day, week);
  const home = `${base}/st/2/${weekNumber}`;
  const learner = learnerContent(week);
  const reader = learner.books.find(book => book.kind === "readalong");
  const decodable = learner.books.find(book => book.kind === "decodable");
  const activities = [
    { part: "book", title: reader?.title, label: t("tileReadalong"), image: reader?.cover ?? reader?.pages[0]?.image },
    { part: "decodable", title: decodable?.title, label: t("tileDecodable"), image: decodable?.cover ?? decodable?.pages[0]?.image },
    { part: "song", title: week.song?.title, label: t("tileSong"), image: week.song?.poster ? { file: week.song.poster } : undefined },
  ].filter(item => item.title);
  if (part && !activities.some(item => item.part === part)) notFound();
  const saved = (activity: string) => access.progress.some(item => item.week === weekNumber && item.part === activity);
  const doneKey = access.role === "student" ? part ?? undefined : undefined;
  const places = placeFor(part);
  const player = part === "book" && reader
    ? <StorytimeReader book={reader} locale={locale} mediaUrls={mediaUrls} doneKey={doneKey} weekHref={home}
        tutorBar={access.role === "student" ? { label: t("tutorReaderControls"), listen: t("tutorReaderListen") } : undefined}
        questions={questionScreenShows(week, 2) ? reader.questions ?? [] : []}
        labels={{
          readToMe: t("playerReadToMe"), myTurn: t("playerMyTurn"), slow: t("playerSlow"),
          previousPage: t("playerPreviousPage"), nextPage: t("playerNextPage"), audioError: t("playerAudioError"),
          finished: t("playerFinished"), playing: t("playerPlaying"),
        }}
        questionLabels={{ skip: t("questionSkip"), right: t("questionRight"), gentle: t("questionGentle"), picture: t("questionPicture", { n: "{n}" }) }}
      />
    : part === "decodable" ? <StorytimeDecodable week={{
      books: decodable ? [decodable] : [],
      tags: learner.tags, focus: learner.focus,
    }} locale={locale} mediaUrls={mediaUrls} doneKey={doneKey} />
    : part === "song" && learner.song ? <StorytimeSong song={learner.song} mediaUrls={mediaUrls} doneKey={doneKey}
        labels={{ play: t("songPlay"), pause: t("songPause") }} /> : null;

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 p-6"
      data-place={places.place}
      data-hero={places.hero}
      data-tutor-activity={access.role === "student" ? part : undefined}
    >
      {student ? (
        <StudentWeekHeader
          locale={locale}
          level={access.level}
          week={weekNumber}
          title={week.meta.title}
          part={part}
          backHref={backHref}
          weeks={access.weeks}
          weekTitles={access.weekTitles}
        />
      ) : (
        <>
          {returnToClass}
          <Frame title={week.meta.title} level={2} week={weekNumber} locale={locale} variant={part && part !== "song" ? "band" : "cover"} />
        </>
      )}
      {part ? (
        <>
          {access.role === "student" ? (
            <PracticeProgress
              key={`${access.userId}:${access.cycleId}:${weekNumber}:${part}`}
              userId={access.userId}
              cycleId={access.cycleId}
              week={weekNumber}
              part={part}
              completed={saved(part)}
              locale={locale}
              backHref={backHref}
            >
              <section data-part={part}>{player}</section>
            </PracticeProgress>
          ) : player}
          <a href={home} className={tonalLinkStyle}>{t("homeChoosePart")}</a>
        </>
      ) : (
        <>
          <ul className="grid gap-4">
            {activities.map(item => {
              const isDone = saved(item.part);
              return (
                <li key={item.part} className="relative">
                  <a href={`${home}?part=${item.part}`} className={`${tileLinkStyle} min-h-[92px] w-full gap-4 rounded-[var(--radius-card)] px-3.5 py-2.5 pr-14 shadow-[var(--shadow-tap)]`}>
                    {item.image?.file && mediaUrls[item.image.file] && (
                      <img
                        alt=""
                        className="size-[72px] shrink-0 rounded-full border-[3px] border-[var(--st-tile-thumb-ring)] bg-surface-muted object-cover"
                        src={mediaUrls[item.image.file]}
                      />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-heading text-[20px] font-bold leading-[1.35] text-fg">{item.label}</span>
                      <span className="truncate text-[14px] font-normal leading-[1.5] text-fg-muted" lang="en">{item.title}</span>
                    </span>
                    {!isDone && (
                      <span className="absolute right-4 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-brand-soft-border bg-brand-soft text-brand-soft-fg" aria-hidden="true">
                        <ChevronRight className="size-5" strokeWidth={2.5} />
                      </span>
                    )}
                  </a>
                  {isDone && (
                    <span data-done-badge aria-label={t("partDone")}>
                      <Check className="size-5" strokeWidth={3} aria-hidden="true" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {week.home && (
            <section
              aria-label={t("homeParentHeading")}
              className="relative grid gap-2 rounded-[var(--radius-card)] border-2 border-clay-rim bg-surface p-5 text-fg shadow-[var(--shadow-card)]"
            >
              <span aria-hidden="true" className="pointer-events-none absolute inset-[7px] rounded-[17px] border-[1.5px] border-dashed border-[var(--st-stitch-ring)]" />
              <h2 className="font-heading text-[18px] font-bold leading-[1.35] text-brand-fg">{t("homeParentHeading")}</h2>
              <p className="text-[16px] leading-[1.7] text-fg">{week.home.line?.[locale]}</p>
              <p className="font-heading text-[18px] font-semibold leading-[1.5] text-brand-soft-fg" lang="en">{week.home.words?.join(" · ")}</p>
              <p className="text-[16px] leading-[1.7] text-fg-muted">{week.home.activity?.[locale]}</p>
            </section>
          )}
          <div className="flex flex-wrap gap-3">
            {access.role === "tutor" && <a className={tonalLinkStyle} href={`${base}/teacher/2/${weekNumber}`}>{t("stTeacherViewLink")}</a>}
            <a className={tileLinkStyle} href={`${base}/review`}>{reviewTitle}</a>
          </div>
        </>
      )}
    </main>
  );
}
