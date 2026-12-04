import { createHash, randomBytes } from "node:crypto";
import { Prisma, prisma } from "@tutor-advantage/database";
import { isStorytimeBook, STORYTIME_BOOK_CODE, STORYTIME_UNIT, STORYTIME_UNIT_WEEK_TITLES as titles } from "@tutor-advantage/shared-config";
import { scheduledStorytimeWeek } from "./storytimeWeek";

// Published content in the Level 2 Unit 1 manifest. Week 8 uses the review hub.
const releasedWeeks = [1, 2, 3, 4, 5, 6, 7];
const parts = ["book", "decodable", "song"] as const;
type Part = typeof parts[number];
type Role = "student" | "tutor";
type Db = Prisma.TransactionClient;
interface Target { week: number; locale: "th" | "en"; part?: Part; day?: number }
type Context = Awaited<ReturnType<typeof authorize>>;
interface SourceSession { digest: string; expiresAt: Date }
const codeLifetime = 60_000;
const grantLifetime = 4 * 60 * 60 * 1000;

export class StorytimeError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function denied(): never {
  throw new StorytimeError(403, "STORYTIME_ACCESS_DENIED", "Access to this Storytime book is unavailable.");
}

function invalidTarget(): never {
  throw new StorytimeError(400, "STORYTIME_INVALID_TARGET", "Invalid Storytime week, day, or activity.");
}

export function weekNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > titles.length) invalidTarget();
  return value;
}

export function dayNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) invalidTarget();
  return value;
}

function partName(value: unknown): Part {
  if (!parts.includes(value as Part)) invalidTarget();
  return value as Part;
}

export function launchTarget(body: Record<string, unknown>): Target {
  const week = weekNumber(body.week);
  const locale = body.locale === undefined ? "th" : body.locale;
  if (locale !== "th" && locale !== "en") invalidTarget();
  // Week 8 opens a review hub linking to published material, not the draft week file.
  if (week === 8 && (body.part !== undefined || body.day !== undefined)) invalidTarget();
  return {
    week, locale,
    ...(body.part === undefined ? {} : { part: partName(body.part) }),
    ...(body.day === undefined ? {} : { day: dayNumber(body.day) }),
  };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function tokenDigest(token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) invalidGrant();
  return digest(token);
}

function invalidGrant(): never {
  throw new StorytimeError(401, "STORYTIME_INVALID_GRANT", "The Storytime credential has expired or is invalid.");
}

function enrolledInCycle(classId: string, cycleId: string, base: boolean, studentUserId?: string): Prisma.EnrollmentWhereInput {
  const paid = { packageAccess: { some: { classBookCycleId: cycleId, status: "ACTIVE", studentUserId } } };
  return {
    classId, status: "ACTIVE", studentUserId,
    // Older first-book enrollments had no package row. An explicit row always governs access.
    ...(base ? { OR: [paid, { packageAccess: { none: { classBookCycleId: cycleId } } }] } : paid),
  };
}

async function authorize(db: Db, userId: string, cycleId: string, expectedRole?: string) {
  const [user, cycle] = await Promise.all([
    db.user.findUnique({ where: { userId }, select: { isActive: true, role: true } }),
    db.classBookCycle.findUnique({
      where: { classBookCycleId: cycleId },
      select: { classId: true, sequence: true, bookId: true, openedAt: true, closedAt: true, book: { select: { bookCode: true } },
        class: { select: { bookId: true, tutorUserId: true } } },
    }),
  ]);
  if (!user?.isActive || !cycle || !isStorytimeBook(cycle.book.bookCode)) denied();
  const role = user.role.toLowerCase();
  if ((role !== "tutor" && role !== "student") || (expectedRole && role !== expectedRole)) denied();
  const base = cycle.sequence === 1 && cycle.class.bookId === cycle.bookId;
  if (role === "tutor") {
    if (cycle.class.tutorUserId !== userId) denied();
  } else if (!await db.enrollment.findFirst({
    where: enrolledInCycle(cycle.classId, cycleId, base, userId), select: { enrollmentId: true },
  })) denied();
  return { userId, cycleId, classId: cycle.classId, role: role as Role, base, openedAt: cycle.openedAt, closedAt: cycle.closedAt };
}

function scope(context: Context) {
  const { userId, cycleId, classId, role } = context;
  return { userId, cycleId, classId, role, level: STORYTIME_UNIT.level, unit: STORYTIME_UNIT.unit, weeks: releasedWeeks };
}

// A revocation racing a write must have a serial ordering. Retry the complete
// transaction if Postgres chooses this request as the serialization victim.
async function transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel: "Serializable" });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034" || attempt >= 2) throw error;
    }
  }
}

function ownProgress(db: Db, userId: string, cycleId: string) {
  return db.storytimeCompletion.findMany({
    where: { userId, cycleId }, select: { week: true, part: true }, orderBy: [{ week: "asc" }, { part: "asc" }],
  });
}

async function learnerProgress(db: Db, context: Context) {
  const enrolled = await db.enrollment.findMany({
    where: enrolledInCycle(context.classId, context.cycleId, context.base),
    select: { studentUserId: true, packageAccess: {
      where: { classBookCycleId: context.cycleId, status: "ACTIVE" }, select: { studentUserId: true },
    } },
  });
  const studentIds = enrolled.filter(row =>
    row.packageAccess.length === 0 || row.packageAccess.some(access => access.studentUserId === row.studentUserId),
  ).map(row => row.studentUserId);
  const users = await db.user.findMany({
    where: { userId: { in: studentIds }, isActive: true, role: "STUDENT" },
    select: { userId: true, displayName: true, storytimeCompletions: {
      where: { cycleId: context.cycleId }, select: { week: true, part: true },
    } }, orderBy: [{ displayName: "asc" }, { userId: "asc" }],
  });
  return users.map(user => ({
    userId: user.userId, displayName: user.displayName ?? "",
    weeks: releasedWeeks.map(week => ({
      week, completedParts: parts.filter(part => user.storytimeCompletions.some(row => row.week === week && row.part === part)),
    })),
  }));
}

export function storytimeOverview(userId: string, cycleId: string, onlyWeek?: number) {
  return prisma.$transaction(async db => {
    const context = await authorize(db, userId, cycleId);
    const [progress, teaching, learners] = await Promise.all([
      context.role === "student" ? ownProgress(db, userId, cycleId) : [],
      db.storytimeTeachingDay.findMany({ where: { cycleId }, select: { week: true, day: true }, orderBy: { day: "asc" } }),
      context.role === "tutor" && onlyWeek === undefined ? learnerProgress(db, context) : undefined,
    ]);
    const weeks = titles.map((title, index) => {
      const week = index + 1;
      const review = week === 8;
      const taughtDays = teaching.filter(row => row.week === week).map(row => row.day);
      return {
        week, title, kind: review ? "review" : "teach", launchable: true,
        reviewWeeks: review ? releasedWeeks : [], taughtDays, taught: taughtDays.length === 5,
        completedParts: parts.filter(part => progress.some(row => row.week === week && row.part === part)),
      };
    });
    if (onlyWeek !== undefined) return weeks[weekNumber(onlyWeek) - 1];
    const calendar = await db.class.findUniqueOrThrow({
      where: { classId: context.classId }, select: { startsAt: true, endsAt: true, scheduleData: true },
    });
    const currentWeek = scheduledStorytimeWeek({ ...calendar, ...context }, new Date())
      ?? weeks.filter(week => week.taughtDays.length > 0).at(-1)?.week ?? null;
    return { cycleId, classId: context.classId, bookCode: STORYTIME_BOOK_CODE, level: STORYTIME_UNIT.level,
      unit: STORYTIME_UNIT.unit, role: context.role, currentWeek, weeks, ...(learners ? { learners } : {}) };
  }, { isolationLevel: "RepeatableRead" });
}

export function markStorytimeTaught(userId: string, cycleId: string, week: number, day: number) {
  weekNumber(week);
  dayNumber(day);
  return transaction(async db => {
    await authorize(db, userId, cycleId, "tutor");
    await db.storytimeTeachingDay.createMany({ data: [{ tutorId: userId, cycleId, week, day }], skipDuplicates: true });
    return { week, day, taught: true };
  });
}

export function createStorytimeLaunch(userId: string, cycleId: string, target: Target, source: SourceSession | undefined) {
  return transaction(async db => {
    if (!source || source.expiresAt.getTime() <= Date.now()) invalidGrant();
    const context = await authorize(db, userId, cycleId);
    const code = randomBytes(32).toString("base64url");
    const now = new Date();
    await db.storytimeGrant.deleteMany({ where: { expiresAt: { lte: now } } });
    await db.storytimeSession.deleteMany({ where: { expiresAt: { lte: now } } });
    await db.storytimeSession.createMany({ data: [source], skipDuplicates: true });
    const session = await db.storytimeSession.findUniqueOrThrow({ where: { digest: source.digest } });
    if (session.revoked || session.expiresAt <= now) invalidGrant();
    const expiresAt = new Date(Math.min(now.getTime() + codeLifetime, session.expiresAt.getTime()));
    await db.storytimeGrant.create({ data: {
      codeDigest: digest(code), sessionDigest: session.digest, userId, cycleId, role: context.role, ...target, codeExpiresAt: expiresAt, expiresAt,
    } });
    return { code, expiresIn: Math.ceil((expiresAt.getTime() - now.getTime()) / 1000) };
  });
}

export function revokeStorytimeSession(source: SourceSession) {
  return transaction(async db => {
    await db.storytimeSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    await db.storytimeSession.upsert({
      where: { digest: source.digest }, create: { ...source, revoked: true }, update: { revoked: true },
    });
  });
}

export function redeemStorytimeLaunch(code: unknown) {
  const codeDigest = tokenDigest(code);
  return transaction(async db => {
    const grant = randomBytes(32).toString("base64url");
    const now = new Date();
    const record = await db.storytimeGrant.findUnique({ where: { codeDigest }, include: { session: true } });
    if (!record?.session || record.session.revoked || record.session.expiresAt <= now) invalidGrant();
    const expiresAt = new Date(Math.min(now.getTime() + grantLifetime, record.session.expiresAt.getTime()));
    const claimed = await db.storytimeGrant.updateMany({
      where: { codeDigest, grantDigest: null, codeExpiresAt: { gt: now } },
      data: { grantDigest: digest(grant), expiresAt },
    });
    if (claimed.count !== 1) invalidGrant();
    const context = await authorize(db, record.userId, record.cycleId, record.role);
    return { grant, ...scope(context), week: record.week, locale: record.locale,
      ...(record.part ? { part: record.part } : {}), ...(record.day ? { day: record.day } : {}), expiresAt: expiresAt.toISOString() };
  });
}

async function authorizedGrant(db: Db, grant: unknown) {
  const record = await db.storytimeGrant.findUnique({
    where: { grantDigest: tokenDigest(grant) }, include: { session: { select: { revoked: true } } },
  });
  if (!record?.session || record.session.revoked || record.expiresAt.getTime() <= Date.now()) invalidGrant();
  return { context: await authorize(db, record.userId, record.cycleId, record.role), expiresAt: record.expiresAt.toISOString() };
}

export function storytimeAccess(grant: unknown) {
  return prisma.$transaction(async db => {
    const { context, expiresAt } = await authorizedGrant(db, grant);
    const progress = context.role === "student" ? await ownProgress(db, context.userId, context.cycleId) : [];
    const weekTitles = Object.fromEntries(releasedWeeks.map(week => [week, titles[week - 1]]));
    return { ...scope(context), expiresAt, progress, weekTitles };
  }, { isolationLevel: "RepeatableRead" });
}

export function completeStorytimePart(grant: unknown, selectedWeek: unknown, selectedPart: unknown) {
  const week = weekNumber(selectedWeek);
  if (!releasedWeeks.includes(week)) invalidTarget();
  const part = partName(selectedPart);
  return transaction(async db => {
    const { context } = await authorizedGrant(db, grant);
    if (context.role !== "student") denied();
    await db.storytimeCompletion.createMany({
      data: [{ cycleId: context.cycleId, userId: context.userId, week, part }], skipDuplicates: true,
    });
    return { week, part, completed: true };
  });
}
