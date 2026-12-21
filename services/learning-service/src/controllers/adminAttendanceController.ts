import { Response } from "express";
import { prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { assertAttendanceAvailable, loadAttendanceOverview, loadClass, sendAttendanceError } from "./attendanceController";
import { errorBody } from "./ticketController";

/* Admin console /classes/:id/attendance: read-only. An admin is not a tutor and cannot mark. */

// GET /v1/admin/classes/:classId/attendance
export async function getAdminClassAttendance(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.userId) return res.status(401).json(errorBody(req, "UNAUTHORIZED", "Authentication required"));
  if (req.user.role !== "ADMIN") {
    return res.status(403).json(errorBody(req, "FORBIDDEN", "Only admins can view this"));
  }
  try {
    const cls = await loadClass(prisma, req.params.classId);
    assertAttendanceAvailable(cls);
    const [tutor, overview, classMeta, sessions, reviews] = await Promise.all([
      prisma.user.findUnique({ where: { userId: cls.tutorUserId }, select: { displayName: true } }),
      loadAttendanceOverview(cls, new Date()),
      prisma.class.findUnique({
        where: { classId: cls.classId },
        select: {
          meetingUrl: true,
          scheduleDescription: true,
          book: { select: { bookCode: true, title: true } },
        },
      }),
      prisma.interactiveSession.findMany({
        where: { classId: cls.classId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          sessionId: true,
          articleId: true,
          status: true,
          assessmentMode: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { participants: true, answers: true } },
        },
      }),
      prisma.tutorReview.findMany({
        where: { classId: cls.classId },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          reviewId: true,
          rating: true,
          comment: true,
          createdAt: true,
          updatedAt: true,
          student: { select: { displayName: true } },
        },
      }),
    ]);

    const articleIds = [...new Set(sessions.map((s) => s.articleId).filter(Boolean))];
    const articles = articleIds.length
      ? await prisma.article.findMany({
          where: { articleId: { in: articleIds } },
          select: { articleId: true, title: true },
        })
      : [];
    const articleTitles = new Map(articles.map((a) => [a.articleId, a.title]));

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) * 10) / 10
        : null;

    return res.status(200).json({
      class: {
        classId: cls.classId,
        title: cls.title,
        tutorName: tutor?.displayName ?? null,
        meetingUrl: classMeta?.meetingUrl ?? null,
        bookCode: classMeta?.book?.bookCode ?? null,
        bookTitle: classMeta?.book?.title ?? null,
        scheduleDescription: classMeta?.scheduleDescription ?? null,
      },
      ...overview,
      teachingSessions: sessions.map((session) => ({
        sessionId: session.sessionId,
        articleId: session.articleId,
        articleTitle: articleTitles.get(session.articleId) ?? null,
        status: session.status,
        assessmentMode: session.assessmentMode,
        participantCount: session._count.participants,
        answerCount: session._count.answers,
        createdAt: session.createdAt.toISOString(),
        updatedAt: session.updatedAt.toISOString(),
      })),
      reviews: {
        averageRating,
        totalCount: totalReviews,
        items: reviews.map((review) => ({
          reviewId: review.reviewId,
          studentName: review.student.displayName ?? null,
          rating: review.rating,
          comment: review.comment ?? null,
          createdAt: review.createdAt.toISOString(),
          updatedAt: review.updatedAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    return sendAttendanceError(req, res, error, "Load class attendance");
  }
}
