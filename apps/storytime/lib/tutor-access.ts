import { z } from "zod";

/** The Storytime-only cookie carrying an opaque, revocable grant from Tutor. */
export const TUTOR_COOKIE = "__Host-st_tutor";

export function grantCookie(value: string, maxAge: number) {
  return `${TUTOR_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}
/** A single-use launch code or grant generated from 32 random bytes by Tutor. */
export const tutorToken = z.string().regex(/^[\w-]{43}$/);
/** Activities for which Tutor stores an independent completion. */
export const tutorPart = z.enum(["book", "decodable", "song"]);
const studyWeek = z.number().int().min(1).max(7);
const scope = z.object({
  userId: z.string().min(1),
  role: z.enum(["student", "tutor"]),
  cycleId: z.string().min(1),
  classId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  level: z.literal(2),
  unit: z.literal(1),
  weeks: z.array(studyWeek),
  expiresAt: z.string().datetime().refine(value => Date.parse(value) > Date.now()),
});
const accessSchema = scope.extend({
  weekTitles: z.record(z.string(), z.string()).optional(),
  progress: z.array(z.object({ week: studyWeek, part: tutorPart })),
});
const launchSchema = scope.extend({
  grant: tutorToken,
  locale: z.enum(["th", "en"]),
  week: z.number().int().min(1).max(8),
  part: tutorPart.optional(),
  day: z.number().int().min(1).max(5).optional(),
}).refine(value => value.week === 8
  ? !value.day && !value.part
  : value.weeks.includes(value.week));

/** The current course permissions and completion state verified by Tutor. */
export type TutorAccess = z.infer<typeof accessSchema>;
/** A grant exchanged by the server after a single-use browser handoff. */
export type TutorLaunch = z.infer<typeof launchSchema>;

/** Checks the opt-in switch for the Tutor pilot. */
export function tutorEnabled() {
  return process.env.STORYTIME_TUTOR_ENABLED === "1";
}

/** Accepts an exact configured browser origin for cross-site form POSTs. */
export function allowedLaunchOrigin(origin: string | null) {
  if (!origin || origin === "null") return false;
  return (process.env.STORYTIME_TUTOR_LAUNCH_ORIGINS ?? "").split(",").some(value =>
    value.trim() === origin && trustedOrigin(origin));
}

/** Limits transport to TLS in production and permits local HTTP for development. */
export function trustedOrigin(value: string) {
  try {
    const url = new URL(value);
    return url.origin === value && (url.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" && url.protocol === "http:" &&
       ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
  } catch {
    return false;
  }
}

/** A rejected grant is distinct from temporary loss of the private Tutor service. */
export class TutorUnavailable extends Error {}

/** Builds a class return link exclusively from server configuration and the authorized class. */
export function tutorClassUrl(scope: Pick<TutorAccess, "classId" | "cycleId" | "role">) {
  const student = scope.role === "student";
  const origin = (student ? process.env.STORYTIME_TUTOR_STUDENT_ORIGIN : process.env.STORYTIME_TUTOR_TEACHER_ORIGIN) ?? "";
  if (!trustedOrigin(origin)) throw new TutorUnavailable();
  return student
    ? `${origin}/classes/${encodeURIComponent(scope.classId)}?cycleId=${encodeURIComponent(scope.cycleId)}#storytime-activities`
    : `${origin}/dashboard/classes/${encodeURIComponent(scope.classId)}?cycleId=${encodeURIComponent(scope.cycleId)}`;
}

/** Posts one narrowly scoped request to the fixed Tutor service, without caching bearer data. */
async function requestTutor(action: "redeem" | "access" | "complete", body: object) {
  if (!tutorEnabled()) return null;
  const origin = process.env.STORYTIME_TUTOR_API_ORIGIN ?? "";
  const secret = process.env.STORYTIME_SERVICE_SECRET;
  if (!trustedOrigin(origin) || !secret) throw new TutorUnavailable();
  try {
    const result = await fetch(`${origin}/v1/internal/storytime/${action}`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify(body),
    });
    if ([400, 401, 403, 404, 409, 410].includes(result.status)) return null;
    if (!result.ok) throw new TutorUnavailable();
    return await result.json() as unknown;
  } catch {
    throw new TutorUnavailable();
  }
}

/** Redeems a one-time launch code and validates Tutor's destination and scope. */
export async function redeemLaunch(code: string): Promise<TutorLaunch | null> {
  if (!tutorToken.safeParse(code).success) return null;
  const result = launchSchema.safeParse(await requestTutor("redeem", { code }));
  return result.success ? result.data : null;
}

/** Rechecks a grant and its current completion state against the Tutor enrollment. */
export async function readTutorAccess(grant?: string): Promise<TutorAccess | null> {
  if (!grant || !tutorToken.safeParse(grant).success) return null;
  const result = accessSchema.safeParse(await requestTutor("access", { grant }));
  return result.success ? result.data : null;
}

/** Stores an idempotent completion, bound to the same grant checked by the caller. */
export async function completeTutorPart(grant: string, week: number, part: z.infer<typeof tutorPart>) {
  const reply = z.object({ week: z.literal(week), part: z.literal(part), completed: z.literal(true) });
  return reply.safeParse(await requestTutor("complete", { grant, week, part })).success;
}

/** Returns a relative in-app destination derived entirely from the trusted service response. */
export function tutorDestination(launch: TutorLaunch) {
  const base = `/${launch.locale}/tutor`;
  if (launch.week === 8) return `${base}/review`;
  if (launch.role === "tutor" && !launch.part) {
    return `${base}/teacher/2/${launch.week}${launch.day ? `/${launch.day}` : ""}`;
  }
  const activity = launch.part ? `?part=${launch.part}` : launch.day ? `?day=${launch.day}` : "";
  return `${base}/st/2/${launch.week}${activity}`;
}
