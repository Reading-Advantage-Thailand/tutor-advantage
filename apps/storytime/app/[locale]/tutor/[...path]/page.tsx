import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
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
const linkStyle = "inline-flex min-h-12 items-center rounded-xl border-2 border-[#92400e] bg-[#fffaf0] px-4 py-2 font-semibold text-[#78350f]";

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
  const returnToClass = <a className={linkStyle} href={backHref}>
    {thai ? "กลับไปยังคลาส Tutor" : "Return to Tutor class"}
  </a>;
  const reviewTitle = thai ? "ทบทวนหน่วยที่ 1" : "Unit 1 review";
  const t = await getTranslations({ locale });

  if (path.length === 1 && path[0] === "review") {
    // Review uses previously released materials. The unpublished week 8 file is never loaded.
    const previous = await Promise.all(access.weeks.map(week => tutorWeek(access, week)));
    return <main className={student ? "mx-auto flex max-w-xl flex-col gap-4 px-4 pb-6" : "mx-auto flex max-w-xl flex-col gap-5 p-6"}>
      {student ? <StudentWeekHeader locale={locale} level={access.level} week={8} title={reviewTitle}
        backHref={backHref} weeks={access.weeks} weekTitles={access.weekTitles} /> : <>
        {returnToClass}<Frame title={reviewTitle} bar="Storytime Advantage" locale={locale} variant="cover" />
      </>}
      <p>{thai ? "เลือกสัปดาห์เพื่ออ่านหนังสือและร้องเพลงอีกครั้ง" : "Choose a week to reread the books and sing the song again."}</p>
      <ul className="grid gap-3">{previous.map(week => week && <li key={week.meta.week}>
        <a className={linkStyle} href={`${base}/st/2/${week.meta.week}`}>{t("barWeek", { week: week.meta.week })} · {week.meta.title}</a>
      </li>)}</ul>
    </main>;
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
    if (!daySegment) return <><nav className="p-4">{returnToClass}</nav><TeacherWeekView {...props} /></>;
    const day = Number(daySegment);
    if (!week.scripts.some(script => script.day === day)) notFound();
    return <><nav className="p-4">{returnToClass}</nav><TeacherLessonFlow {...props} day={day} /></>;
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
  return <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 p-6" data-place={places.place} data-hero={places.hero}
    data-tutor-activity={access.role === "student" ? part : undefined}>
    {student ? <StudentWeekHeader locale={locale} level={access.level} week={weekNumber} title={week.meta.title} part={part}
      backHref={backHref} weeks={access.weeks} weekTitles={access.weekTitles} /> : <>
      {returnToClass}
      <Frame title={week.meta.title} level={2} week={weekNumber} locale={locale} variant={part && part !== "song" ? "band" : "cover"} />
    </>}
    {part ? <>
      {access.role === "student" ? <PracticeProgress key={`${access.userId}:${access.cycleId}:${weekNumber}:${part}`}
        userId={access.userId} cycleId={access.cycleId} week={weekNumber} part={part} completed={saved(part)} locale={locale} backHref={backHref}>
        <section data-part={part}>{player}</section>
      </PracticeProgress> : player}
      <a href={home} className={linkStyle}>{t("homeChoosePart")}</a>
    </> : <>
      <ul className="grid gap-3">{activities.map(item => <li key={item.part}>
        <a href={`${home}?part=${item.part}`} className={`${linkStyle} w-full gap-3`}>
          {item.image?.file && mediaUrls[item.image.file] && <img alt="" className="h-16 w-16 rounded-lg object-cover" src={mediaUrls[item.image.file]} />}
          <span>{item.label} · {item.title}</span>{saved(item.part) && <span aria-label={t("partDone")}>✓</span>}
        </a>
      </li>)}</ul>
      {week.home && <section className="grid gap-2"><h2 className="text-lg font-semibold">{t("homeParentHeading")}</h2>
        <p>{week.home.line?.[locale]}</p><p lang="en">{week.home.words?.join(" · ")}</p><p>{week.home.activity?.[locale]}</p>
      </section>}
      {access.role === "tutor" && <a className={linkStyle} href={`${base}/teacher/2/${weekNumber}`}>{t("stTeacherViewLink")}</a>}
      <a className={linkStyle} href={`${base}/review`}>{reviewTitle}</a>
    </>}
  </main>;
}
