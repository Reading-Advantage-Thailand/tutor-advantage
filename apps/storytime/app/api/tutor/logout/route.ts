import { grantCookie, trustedOrigin } from "../../../../lib/tutor-access";

/** Clear this host's grant even if Tutor Learning is offline or the course has been disabled. */
export function POST(request: Request): Response {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  const origin = request.headers.get("origin");
  const studentOrigin = process.env.STORYTIME_TUTOR_STUDENT_ORIGIN;
  const teacherOrigin = process.env.STORYTIME_TUTOR_TEACHER_ORIGIN;
  if (!origin || !trustedOrigin(origin) || (origin !== studentOrigin && origin !== teacherOrigin)) {
    return new Response(null, { status: 403, headers });
  }
  headers.set("Set-Cookie", grantCookie("", 0));
  headers.set("Location", origin + (origin === studentOrigin && origin !== teacherOrigin ? "/login" : "/"));
  return new Response(null, { status: 303, headers });
}
