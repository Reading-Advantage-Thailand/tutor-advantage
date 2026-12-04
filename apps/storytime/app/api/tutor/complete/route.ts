import { z } from "zod";
import type { NextRequest } from "next/server";
import { assertSameOrigin, ownOriginOf } from "../../../../lib/auth/same-origin";
import { completeTutorPart, readTutorAccess, tutorEnabled, tutorPart, TUTOR_COOKIE } from "../../../../lib/tutor-access";
import { tutorWeek } from "../../../../lib/tutor-week";
import { readTutorPost } from "../../../../lib/tutor-post";

const completion = z.object({
  userId: z.string().min(1), cycleId: z.string().min(1),
  week: z.number().int().min(1).max(7), part: tutorPart,
});

/** Records a completed activity on the enrollment that rendered this browser tab. */
export async function POST(request: NextRequest) {
  const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!tutorEnabled()) return reply(404);
  try {
    assertSameOrigin(request.headers, ownOriginOf(request.headers, request.nextUrl.origin));
  } catch {
    return reply(403);
  }
  const grant = request.cookies.get(TUTOR_COOKIE)?.value;
  if (!grant) return reply(403);
  const body = await readTutorPost(request, "application/json");
  if ("status" in body) return reply(body.status);
  let payload: unknown;
  try { payload = JSON.parse(body.text); } catch { return reply(400); }
  const entry = completion.safeParse(payload);
  if (!entry.success) return reply(400);
  try {
    const access = await readTutorAccess(grant);
    const { cycleId, userId, week, part } = entry.data;
    if (!access || access.role !== "student" || access.cycleId !== cycleId || access.userId !== userId) return reply(403);
    const content = await tutorWeek(access, week);
    if (!content) return reply(404);
    const available = part === "song" ? !!content.song
      : content.books.some(book => book.kind === (part === "book" ? "readalong" : "decodable"));
    if (!available) return reply(404);
    return reply(await completeTutorPart(grant, week, part) ? 204 : 403);
  } catch {
    return reply(503);
  }
}
