import express, { Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import dotenv from "dotenv";
import path from "path";
import {
  requestLoggerMiddleware,
  requestIdMiddleware,
  errorHandlerMiddleware,
  assertProductionSecurityConfig,
  getAllowedOrigins,
  isOriginAllowed,
  logger,
  createOpenApiMiddleware,
  openApiValidationErrorHandler,
  trustProxySetting,
  installProcessErrorHandlers,
} from "@tutor-advantage/shared-config";
import { learningRateLimitKey } from "./middlewares/rateLimitKey";

// Load the monorepo .env file from both ts-node src/ and compiled dist/ starts.
dotenv.config({
  path: path.resolve(__dirname, "../../../.env"),
});
// Log crashes and stray rejections at error level (Error Reporting + Discord).
installProcessErrorHandlers("learning-service");
const { prisma } = require("@tutor-advantage/database") as typeof import("@tutor-advantage/database");

import { createServer } from "http";
import { Server } from "socket.io";
import { authMiddleware, requireRoles } from "./middlewares/authMiddleware";
import {
  getStorytimeOverview, getStorytimeWeek, postStorytimeAccess, postStorytimeComplete, postStorytimeLaunch,
  postStorytimeLogout, postStorytimeRedeem, putStorytimeDay, storytimeServiceGuard, storytimeUserGuard,
} from "./controllers/storytimeController";
import {
  createClass,
  closeClass,
  getClasses,
  getClassById,
  getBooks,
  deleteClass,
  updateMeetingUrl,
  rescheduleClass,
  setupClass,
  getAvailableClasses,
  getClassArticles,
  createClassBookCycle,
  prepareClassBookCycleAccess,
  updateClassStatus,
  notifyClassLobby,
} from "./controllers/classController";
import { createAdminClass, getAdminClasses } from "./controllers/adminClassController";
import { getDemoLessonCatalog } from "./controllers/demoController";
import { getPublicClass, getPublicClasses } from "./controllers/publicClassController";
import { getAssessment, startAssessment, submitAssessment, getAssessmentReport, openPostAssessment, commentAssessment } from "./controllers/assessmentController";
import { generateReferral } from "./controllers/referralController";
import {
  enrollStudent,
  directEnroll,
  getReferralDetails,
} from "./controllers/enrollmentController";
import { getDashboardSummary, getStudentProgress, getStudentArticle, generateStudentShareLink } from "./controllers/dashboardController";
import { getStudentLearningHome, getTutorCockpit } from "./controllers/v2ReadController";
import {
  getStudentStudyHub,
  saveStudentStudyReview,
  saveStudentSoloArcadeResult,
  getClassStudySummary,
} from "./controllers/studyController";
import {
  getConversations,
  getMessages,
  sendMessage,
  initiateChat,
} from "./controllers/chatController";
import {
  getAuctionClasses,
  claimAuctionClass,
} from "./controllers/auctionController";
import { getPerformanceSummary, getTeamCoachingSummary } from "./controllers/performanceController";
import { getMyTutorReviewForClass, submitTutorReview } from "./controllers/reviewController";
import { getNotificationSummary } from "./controllers/notificationsController";
import {
  validateCouponCode,
  applyCouponToClass,
  getMyCoupons,
} from "./controllers/couponController";
import { getStudentLessonHistory, getLessonSessionDetails } from "./controllers/lessonHistoryController";
import { handleLineWebhook } from "./controllers/lineWebhookController";
import { runBookPaymentReminders, runClassSessionReminders } from "./controllers/reminderController";
import {
  createTicket,
  getMyTicket,
  listMyTickets,
  replyToMyTicket,
  resolveMyTicket,
} from "./controllers/ticketController";
import {
  assignAdminTicket,
  getAdminTicket,
  getAdminTickets,
  postAdminTicketMessage,
  setAdminTicketStatus,
} from "./controllers/adminTicketController";
import { runTicketOverdueDigest } from "./controllers/ticketDigestController";
import { getAttendanceMeeting, getClassAttendance, saveAttendanceMeeting } from "./controllers/attendanceController";
import { getAdminClassAttendance } from "./controllers/adminAttendanceController";
import {
  connectVoiceSession,
  createVoiceSession,
  endVoiceSession,
  submitReadingIntent,
  getVoiceOperationsMetrics,
  getClassVoiceSummary,
  getEntitlement,
  getVoiceSessions,
} from "./controllers/aiVoiceController";
import { recoverVoiceSessions } from "./services/AiVoiceService";
import {
  devSeedLessonHistory,
  devPurgeLessonHistory,
  devActivateEnrollments,
  devSeedFullProgress,
  devSeedClassAllProgress,
} from "./controllers/devController";
import { registerDevRoutes } from "./routes/devRoutes";

const app = express();
const port = process.env.PORT || 3002;
assertProductionSecurityConfig();

app.set("trust proxy", trustProxySetting());

const ALLOWED_ORIGINS = getAllowedOrigins();

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server calls (no origin) and whitelisted origins
      if (isOriginAllowed(origin, ALLOWED_ORIGINS)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
  }),
);
app.use(
  express.json({
    limit: "1mb",
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }),
);
app.use(
  "/v1",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: learningRateLimitKey,
  }),
);

// Apply shared middleware
app.use(requestIdMiddleware);
app.use(requestLoggerMiddleware);
app.use(
  createOpenApiMiddleware(
    path.resolve(__dirname, "../../../packages/contracts/openapi/learning.v1.yaml"),
  ),
);

// Base endpoints — health check verifies DB connectivity
app.get("/health", async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: "ok", service: "learning-service" });
  } catch {
    res.status(503).json({ status: "error", service: "learning-service", reason: "db_unreachable" });
  }
});

app.get("/version", (_req: Request, res: Response) => {
  res.status(200).json({ version: "1.0.0", service: "learning-service" });
});

app.get("/v1/book-cycles/:cycleId/storytime", storytimeUserGuard, getStorytimeOverview);
app.post("/v1/storytime/logout", postStorytimeLogout);
app.get("/v1/book-cycles/:cycleId/storytime/weeks/:week", storytimeUserGuard, getStorytimeWeek);
app.put("/v1/book-cycles/:cycleId/storytime/weeks/:week/days/:day/taught", storytimeUserGuard, putStorytimeDay);
app.post("/v1/book-cycles/:cycleId/storytime/launch", storytimeUserGuard, postStorytimeLaunch);
app.post("/v1/internal/storytime/redeem", storytimeServiceGuard, postStorytimeRedeem);
app.post("/v1/internal/storytime/access", storytimeServiceGuard, postStorytimeAccess);
app.post("/v1/internal/storytime/complete", storytimeServiceGuard, postStorytimeComplete);

// Public sales information only; enrollment and learning routes remain protected.
app.get("/v1/public/classes", getPublicClasses);
app.get("/v1/public/classes/:classId", getPublicClass);

// Admin console: classes created on a tutor's behalf (route guard + in-handler ADMIN check).
app.get("/v1/admin/classes", authMiddleware, requireRoles("ADMIN"), getAdminClasses);
app.post("/v1/admin/classes", authMiddleware, requireRoles("ADMIN"), createAdminClass);
app.get("/v1/admin/classes/:classId/attendance", authMiddleware, requireRoles("ADMIN"), getAdminClassAttendance);

// Protected Class Routes
app.get("/v1/books", authMiddleware, getBooks);
app.get("/v1/demo/lessons", authMiddleware, getDemoLessonCatalog);
app.post("/v1/classes", authMiddleware, createClass);
app.post("/v1/classes/:classId/close", authMiddleware, closeClass);
app.get("/v1/classes", authMiddleware, getClasses);
app.get("/v1/classes/available", authMiddleware, getAvailableClasses);
app.get("/v1/classes/:classId", authMiddleware, getClassById);
app.delete("/v1/classes/:classId", authMiddleware, deleteClass);
app.patch("/v1/classes/:classId/meeting-url", authMiddleware, updateMeetingUrl);
app.patch("/v1/classes/:classId/schedule", authMiddleware, rescheduleClass);
app.post("/v1/classes/:classId/setup", authMiddleware, setupClass);
app.patch("/v1/classes/:classId/status", authMiddleware, updateClassStatus);
app.post("/v1/classes/:classId/lobby-notifications", authMiddleware, notifyClassLobby);
app.get("/v1/classes/:classId/articles", authMiddleware, getClassArticles);
app.post("/v1/classes/:classId/book-cycles", authMiddleware, createClassBookCycle);
app.post("/v1/classes/:classId/book-cycles/:cycleId/access", authMiddleware, prepareClassBookCycleAccess);

// Attendance: owning tutor marks, student reads their own (roles checked in the handlers).
app.get("/v1/classes/:classId/attendance", authMiddleware, getClassAttendance);
app.get("/v1/classes/:classId/attendance/meeting", authMiddleware, getAttendanceMeeting);
app.put("/v1/classes/:classId/attendance/meeting", authMiddleware, saveAttendanceMeeting);

// Protected Referral Routes
app.get("/v1/book-cycles/:cycleId/assessment", authMiddleware, getAssessment);
app.post("/v1/book-cycles/:cycleId/assessment/start", authMiddleware, startAssessment);
app.post("/v1/book-cycles/:cycleId/assessment/submit", authMiddleware, submitAssessment);
app.get("/v1/book-cycles/:cycleId/assessment/report", authMiddleware, getAssessmentReport);
app.post("/v1/book-cycles/:cycleId/assessment/open-post", authMiddleware, openPostAssessment);
app.patch("/v1/book-cycles/:cycleId/assessment/attempts/:attemptId/comment", authMiddleware, commentAssessment);

app.post("/v1/referrals/generate", authMiddleware, generateReferral);

// Protected Enrollment Route
app.post("/v1/enroll/direct", authMiddleware, directEnroll);
app.get("/v1/enroll/:referralToken/details", authMiddleware, getReferralDetails);
app.post("/v1/enroll/:referralToken", authMiddleware, enrollStudent);

// Protected Dashboard API
app.get("/v1/dashboard/summary", authMiddleware, getDashboardSummary);
app.get("/v1/student/progress", authMiddleware, getStudentProgress);
app.get("/v1/student/learning-home", authMiddleware, requireRoles("STUDENT"), getStudentLearningHome);
app.get("/v1/tutor/cockpit", authMiddleware, requireRoles("TUTOR", "ADMIN"), getTutorCockpit);
app.get("/v1/student/articles/:articleId", authMiddleware, getStudentArticle);
app.get("/v1/student/study/:articleId", authMiddleware, getStudentStudyHub);
app.post("/v1/student/study/:articleId/review", authMiddleware, saveStudentStudyReview);
app.post("/v1/student/study/:articleId/arcade", authMiddleware, saveStudentSoloArcadeResult);
app.post("/v1/student/share-link", authMiddleware, generateStudentShareLink);

// Protected Lesson History Routes
app.get("/v1/lessons/history", authMiddleware, getStudentLessonHistory);
app.get("/v1/lessons/history/:sessionId", authMiddleware, getLessonSessionDetails);

// Metered AI voice practice
app.get("/v1/book-cycles/:cycleId/voice-entitlement", authMiddleware, getEntitlement);
app.get("/v1/book-cycles/:cycleId/voice-sessions", authMiddleware, getVoiceSessions);
app.post("/v1/book-cycles/:cycleId/voice-sessions", authMiddleware, createVoiceSession);
app.post("/v1/voice-sessions/:sessionId/connected", authMiddleware, connectVoiceSession);
app.post("/v1/voice-sessions/:sessionId/end", authMiddleware, endVoiceSession);
app.post("/v1/voice-sessions/:sessionId/reading-intent", authMiddleware, submitReadingIntent);
app.get("/v1/classes/:classId/voice-practice-summary", authMiddleware, getClassVoiceSummary);
app.get("/v1/classes/:classId/study-summary", authMiddleware, getClassStudySummary);
// Route-level role guard (defence in depth; the controller re-checks ADMIN).
app.get("/v1/admin/voice-operations", authMiddleware, requireRoles("ADMIN"), getVoiceOperationsMetrics);

// Protected Chat Routes
app.get("/v1/chat/conversations", authMiddleware, getConversations);
app.get(
  "/v1/chat/conversations/:conversationId/messages",
  authMiddleware,
  getMessages,
);
app.post(
  "/v1/chat/conversations/:conversationId/messages",
  authMiddleware,
  sendMessage,
);
app.post(
  "/v1/chat/initiate",
  authMiddleware,
  initiateChat,
);

// Protected Auction Routes
app.get("/v1/classes/auction", authMiddleware, getAuctionClasses);
app.post(
  "/v1/classes/auction/:transferId/claim",
  authMiddleware,
  claimAuctionClass,
);

// Protected Performance Route
app.get("/v1/tutors/performance", authMiddleware, getPerformanceSummary);
app.get("/v1/tutors/team-coaching", authMiddleware, getTeamCoachingSummary);

// Protected Review Routes
app.get("/v1/classes/:classId/review", authMiddleware, getMyTutorReviewForClass);
app.post("/v1/classes/:classId/review", authMiddleware, submitTutorReview);

// Protected Notifications Summary
app.get("/v1/notifications/summary", authMiddleware, getNotificationSummary);

// Support tickets: requester side (STUDENT/TUTOR, checked in the handlers).
app.get("/v1/tickets", authMiddleware, listMyTickets);
app.post("/v1/tickets", authMiddleware, createTicket);
app.get("/v1/tickets/:ticketId", authMiddleware, getMyTicket);
app.post("/v1/tickets/:ticketId/messages", authMiddleware, replyToMyTicket);
app.post("/v1/tickets/:ticketId/resolve", authMiddleware, resolveMyTicket);

// Support tickets: admin console queue (route guard + in-handler ADMIN check).
app.get("/v1/admin/tickets", authMiddleware, requireRoles("ADMIN"), getAdminTickets);
app.get("/v1/admin/tickets/:ticketId", authMiddleware, requireRoles("ADMIN"), getAdminTicket);
app.post("/v1/admin/tickets/:ticketId/messages", authMiddleware, requireRoles("ADMIN"), postAdminTicketMessage);
app.post("/v1/admin/tickets/:ticketId/status", authMiddleware, requireRoles("ADMIN"), setAdminTicketStatus);
app.post("/v1/admin/tickets/:ticketId/assign", authMiddleware, requireRoles("ADMIN"), assignAdminTicket);

// Protected Coupon Routes (tutor)
app.get("/v1/coupons/mine", authMiddleware, getMyCoupons);
app.post("/v1/coupons/validate", authMiddleware, validateCouponCode);
app.post("/v1/classes/:classId/apply-coupon", authMiddleware, applyCouponToClass);

// Public LINE OA webhook
app.post("/v1/line/webhook", handleLineWebhook);

// ── Internal Routes (protected by X-Internal-Key, NOT JWT) ────────────────
// Called by Google Cloud Scheduler — no authMiddleware
app.post("/v1/internal/reminders/class-sessions", runClassSessionReminders);
app.post("/v1/internal/reminders/book-payments", runBookPaymentReminders);
app.post("/v1/internal/tickets/overdue-digest", runTicketOverdueDigest);

// DEV-ONLY seed routes: mounted (and re-checked per request) only when
// NODE_ENV !== "production" && ENABLE_DEV_ROUTES === "true". Self-scoped seeds
// accept the caller's own token (dev student toolbar); class-wide stays ADMIN.
registerDevRoutes(app, authMiddleware, {
  seedLessonHistory: devSeedLessonHistory,
  purgeLessonHistory: devPurgeLessonHistory,
  seedFullProgress: devSeedFullProgress,
  activateEnrollments: devActivateEnrollments,
  seedClassAllProgress: devSeedClassAllProgress,
});

// Apply error handler last
app.use(openApiValidationErrorHandler);
app.use(errorHandlerMiddleware);

const httpServer = createServer(app);
const io = new Server(httpServer, {
  path: "/socket.io",
  addTrailingSlash: false,
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, ALLOWED_ORIGINS)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// We will create this file in the next step
import { setupLessonSocket } from "./websockets/lessonHandler";
import { stopLessonSocketBus } from "./websockets/LessonSocketBus";
setupLessonSocket(io);
void recoverVoiceSessions();

httpServer.listen(port, () => {
  logger.info(`Learning Service running on port ${port}`);
});

// Graceful shutdown — drain HTTP + WebSocket connections then disconnect DB
const shutdown = (signal: string) => async () => {
  logger.info(`[Learning] ${signal} received — shutting down gracefully`);
  io.close(() => {
    httpServer.close(async () => {
      await stopLessonSocketBus();
      await prisma.$disconnect();
      logger.info("[Learning] Shutdown complete");
      process.exit(0);
    });
  });
  setTimeout(() => {
    logger.error("[Learning] Shutdown timeout — forcing exit");
    process.exit(1);
  }, 10_000).unref();
};
process.on("SIGTERM", shutdown("SIGTERM"));
process.on("SIGINT", shutdown("SIGINT"));
