import { redirect } from "next/navigation";
import { LessonShell } from "@/components/app/LessonShell";
import { getActiveTutorSession } from "@/lib/tutor-session";

/**
 * Focused full-screen shell for every /lesson/[id]/* page (hub, select,
 * prepare, rehearsal, live presenter): no sidebar/tab bar, slim exit bar,
 * viewport-height stage. Auth is enforced by middleware (/lesson/:path*).
 */
export default async function LessonLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const [{ id }, session] = await Promise.all([params, getActiveTutorSession()]);
  if (session && session.user.tutorApprovalStatus !== "APPROVED") {
    redirect("/dashboard");
  }
  return <LessonShell exitHref={`/dashboard/classes/${encodeURIComponent(id)}`}>{children}</LessonShell>;
}
