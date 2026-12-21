import path from "node:path";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOpenApiMiddleware,
  openApiValidationErrorHandler,
} from "@tutor-advantage/shared-config";

const prisma = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  enrollment: { findMany: vi.fn(), groupBy: vi.fn() },
  enrollmentPackage: { findMany: vi.fn() },
  sessionParticipant: { findMany: vi.fn() },
  storytimeCompletion: { findMany: vi.fn() },
  assessmentAttempt: { findMany: vi.fn() },
  aiVoiceSession: { findMany: vi.fn() },
  activeAiVoiceSession: { findUnique: vi.fn() },
  sessionAnswer: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  article: { findMany: vi.fn() },
  storytimeTeachingDay: { findMany: vi.fn(), groupBy: vi.fn() },
  class: { findMany: vi.fn() },
}));

const lessonSessionMock = vi.hoisted(() => ({
  getSessionByClassId: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));
vi.mock("../services/LessonSessionService", () => ({
  lessonSessionService: lessonSessionMock,
}));
vi.mock("../services/ReadingAdvantageDB", () => ({
  getArticleDetails: vi.fn().mockResolvedValue(null),
}));

import { getStudentLearningHome, getTutorCockpit } from "./v2ReadController";

const IDS = {
  student: "11111111-1111-4111-8111-111111111111",
  tutor: "22222222-2222-4222-8222-222222222222",
  admin: "33333333-3333-4333-8333-333333333333",
  classRa: "44444444-4444-4444-8444-444444444444",
  classSt: "55555555-5555-4555-8555-555555555555",
  classSetup: "66666666-6666-4666-8666-666666666666",
  bookRa: "77777777-7777-4777-8777-777777777777",
  bookSt: "74ae87e0-12f8-4bd2-97a3-6ce1143f0201",
  cycleRa: "88888888-8888-4888-8888-888888888888",
  cycleSt: "99999999-9999-4999-8999-999999999999",
  pkgRa: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  voiceSess: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  sess1: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

let sharedApp: express.Express | null = null;

function getValidatedApp() {
  if (sharedApp) return sharedApp;
  const prevValidate = process.env.OPENAPI_VALIDATE_RESPONSES;
  process.env.OPENAPI_VALIDATE_RESPONSES = "true";
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const reqWithUser = req as express.Request & { id: string; user?: { userId: string; role: string } };
    reqWithUser.id = "req-test-1";
    const userId = req.get("x-test-user-id");
    const role = req.get("x-test-role");
    if (userId && role) {
      reqWithUser.user = { userId, role };
    }
    next();
  });
  app.use(
    createOpenApiMiddleware(
      path.resolve(process.cwd(), "packages/contracts/openapi/learning.v1.yaml"),
    ),
  );
  app.get("/v1/student/learning-home", getStudentLearningHome);
  app.get("/v1/tutor/cockpit", getTutorCockpit);
  app.use(openApiValidationErrorHandler);
  process.env.OPENAPI_VALIDATE_RESPONSES = prevValidate;
  sharedApp = app;
  return app;
}

function asUser(userId: string, role: string) {
  return { "x-test-user-id": userId, "x-test-role": role };
}

function resetEmptyStudentMocks() {
  prisma.enrollment.findMany.mockResolvedValue([]);
  prisma.enrollmentPackage.findMany.mockResolvedValue([]);
  prisma.sessionParticipant.findMany.mockResolvedValue([]);
  prisma.storytimeCompletion.findMany.mockResolvedValue([]);
  prisma.assessmentAttempt.findMany.mockResolvedValue([]);
  prisma.aiVoiceSession.findMany.mockResolvedValue([]);
  prisma.activeAiVoiceSession.findUnique.mockResolvedValue(null);
  prisma.sessionAnswer.findMany.mockResolvedValue([]);
  prisma.$queryRaw.mockResolvedValue([{ count: 0n }]);
  prisma.user.findMany.mockResolvedValue([]);
  prisma.article.findMany.mockResolvedValue([]);
  prisma.storytimeTeachingDay.findMany.mockResolvedValue([]);
  lessonSessionMock.getSessionByClassId.mockReturnValue(undefined);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T04:00:00.000Z")); // Mon 11:00 ICT
  process.env.STORYTIME_INTEGRATION_ENABLED = "true";
  process.env.STORYTIME_CATALOG_ENABLED = "true";
  process.env.AI_VOICE_ENABLED = "true";
  resetEmptyStudentMocks();
  prisma.class.findMany.mockResolvedValue([]);
  prisma.storytimeTeachingDay.groupBy.mockResolvedValue([]);
  prisma.enrollment.groupBy.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.STORYTIME_INTEGRATION_ENABLED;
  delete process.env.STORYTIME_CATALOG_ENABLED;
  delete process.env.AI_VOICE_ENABLED;
});

describe("v2ReadController auth & role guards", () => {
  it("returns 401 without user, 403 for wrong roles, and 400 on invalid UUID query params", async () => {
    const app = getValidatedApp();
    await request(app).get("/v1/student/learning-home").expect(401);
    await request(app).get("/v1/tutor/cockpit").expect(401);

    await request(app).get("/v1/student/learning-home").set(asUser(IDS.tutor, "TUTOR")).expect(403);
    await request(app).get("/v1/tutor/cockpit").set(asUser(IDS.student, "STUDENT")).expect(403);

    await request(app)
      .get("/v1/student/learning-home?classId=not-a-uuid")
      .set(asUser(IDS.student, "STUDENT"))
      .expect(400);

    const adminRes = await request(app).get("/v1/tutor/cockpit").set(asUser(IDS.admin, "ADMIN")).expect(200);
    expect(adminRes.headers["cache-control"]).toBe("no-store");
    expect(adminRes.body.summary).toEqual({
      openClasses: 0,
      totalStudents: 0,
      openSeats: 0,
      classesThisWeek: 0,
      unreadMessages: 0,
    });
  });
});

describe("GET /v1/student/learning-home (OpenAPI validated)", () => {
  it("handles zero-enrollment student with pending payment and unread messages", async () => {
    prisma.enrollmentPackage.findMany.mockResolvedValue([
      {
        status: "PENDING_PAYMENT",
        enrollment: { paymentExpiresAt: new Date("2026-12-22T04:00:00.000Z") },
        classBookCycle: {
          classBookCycleId: IDS.cycleRa,
          packagePriceMinor: 300000n,
          book: { title: "Origins 3.1", bookCode: "Origins 3.1", series: { cefrLevel: "A1" } },
          class: {
            classId: IDS.classRa,
            title: "Monday Reading",
            tutorUserId: IDS.tutor,
            scheduleDescription: "ทุกวันจันทร์",
            scheduleData: null,
          },
        },
      },
      // Closed Storytime sale should be filtered out
      {
        status: "PENDING_PAYMENT",
        enrollment: { paymentExpiresAt: null },
        classBookCycle: {
          classBookCycleId: IDS.cycleSt,
          packagePriceMinor: 300000n,
          book: { title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", series: { cefrLevel: "A1" } },
          class: {
            classId: IDS.classSt,
            title: "Storytime Pilot",
            tutorUserId: IDS.tutor,
            scheduleDescription: null,
            scheduleData: null,
          },
        },
      },
    ]);
    process.env.STORYTIME_CATALOG_ENABLED = "false";
    prisma.user.findMany.mockResolvedValue([{ userId: IDS.tutor, displayName: "Kru Nok" }]);
    prisma.$queryRaw.mockResolvedValue([{ count: 2n }]);

    const app = getValidatedApp();
    const res = await request(app).get("/v1/student/learning-home").set(asUser(IDS.student, "STUDENT")).expect(200);

    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.activeEnrollments).toBe(0);
    expect(res.body.primaryClass).toBeNull();
    expect(res.body.selectedClassId).toBeNull();
    expect(res.body.unreadMessages).toBe(2);
    expect(res.body.pendingPayments).toHaveLength(1);
    expect(res.body.pendingPayments[0]).toMatchObject({
      classId: IDS.classRa,
      cycleId: null, // initial enrollment, NOT upgrade
      priceThb: 3000,
      tutorName: "Kru Nok",
    });
    expect(res.body.adventurePath.nodes).toEqual([]);
  });

  it("handles Storytime-only student with 8-week Adventure Path and distinct taught days", async () => {
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classSt,
        status: "ACTIVE",
        packageAccess: [{ enrollmentPackageId: IDS.pkgRa, classBookCycleId: IDS.cycleSt, status: "ACTIVE" }],
        class: {
          classId: IDS.classSt,
          title: "Storytime Class",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookSt,
          scheduleDescription: "จันทร์-ศุกร์",
          scheduleData: null,
          book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleSt,
              bookId: IDS.bookSt,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
    ]);
    prisma.user.findMany.mockResolvedValue([{ userId: IDS.tutor, displayName: "Kru Joy" }]);
    prisma.storytimeCompletion.findMany.mockResolvedValue([
      { cycleId: IDS.cycleSt, week: 1, part: "book", completedAt: new Date("2026-12-21T01:00:00.000Z") },
      { cycleId: IDS.cycleSt, week: 1, part: "decodable", completedAt: new Date("2026-12-21T02:00:00.000Z") },
      { cycleId: IDS.cycleSt, week: 1, part: "song", completedAt: new Date("2026-12-21T03:00:00.000Z") },
    ]);
    prisma.storytimeTeachingDay.findMany.mockResolvedValue([
      { cycleId: IDS.cycleSt, week: 1, day: 1 },
      { cycleId: IDS.cycleSt, week: 1, day: 2 },
    ]);

    const app = getValidatedApp();
    const res = await request(app).get("/v1/student/learning-home").set(asUser(IDS.student, "STUDENT")).expect(200);

    expect(res.body.primaryClass).toMatchObject({
      classId: IDS.classSt,
      isStorytime: true,
      seriesCefr: "",
      progressPercent: 14, // 3/21 = 14%
    });
    expect(res.body.adventurePath.isStorytime).toBe(true);
    expect(res.body.adventurePath.totalCount).toBe(21);
    expect(res.body.adventurePath.nodes).toHaveLength(8);
    expect(res.body.adventurePath.nodes[0]).toMatchObject({
      kind: "storytime_week",
      week: 1,
      state: "done",
      taughtDays: [1, 2],
      taught: false,
    });
    expect(res.body.adventurePath.nodes[7]).toMatchObject({ kind: "storytime_review", week: 8 });
    expect(res.body.voice.cycleId).toBeNull();
    expect(res.body.rewards.starsBreakdown).toEqual({
      articles: 0,
      storytimeParts: 3,
      liveSessions: 0,
      voiceSessions: 0,
    });
    expect(res.body.rewards.badges.map((b: { code: string }) => b.code)).toEqual([
      "FIRST_STEP",
      "TRIO_WEEK",
    ]);
  });

  it("handles multi-class student, prioritizes live class, computes voice entitlement and Safe-V1 stars", async () => {
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classSt,
        status: "ACTIVE",
        packageAccess: [],
        class: {
          classId: IDS.classSt,
          title: "Storytime Idle",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookSt,
          scheduleDescription: null,
          scheduleData: null,
          book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleSt,
              bookId: IDS.bookSt,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
      {
        classId: IDS.classRa,
        status: "ACTIVE",
        packageAccess: [{ enrollmentPackageId: IDS.pkgRa, classBookCycleId: IDS.cycleRa, status: "ACTIVE" }],
        class: {
          classId: IDS.classRa,
          title: "RA Live",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookRa,
          scheduleDescription: "ทุกวันจันทร์",
          scheduleData: [{ date: "2026-12-21", start: "17:00", end: "18:00" }],
          book: { bookId: IDS.bookRa, title: "Origins 3.1", bookCode: "Origins 3.1", articleCount: 2, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleRa,
              bookId: IDS.bookRa,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookRa, title: "Origins 3.1", bookCode: "Origins 3.1", articleCount: 2, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
    ]);
    prisma.user.findMany.mockResolvedValue([{ userId: IDS.tutor, displayName: "Kru A" }]);
    prisma.article.findMany.mockResolvedValue([
      { bookId: IDS.bookRa, articleId: "art-1", title: "Lesson 1", createdAt: new Date("2026-01-01") },
      { bookId: IDS.bookRa, articleId: "art-2", title: "Lesson 2", createdAt: new Date("2026-01-02") },
    ]);
    prisma.sessionParticipant.findMany.mockResolvedValue([
      {
        joinedAt: new Date("2026-12-21T02:00:00.000Z"),
        score: 120,
        session: {
          sessionId: IDS.sess1,
          classId: IDS.classRa,
          classBookCycleId: IDS.cycleRa,
          bookId: IDS.bookRa,
          articleId: "art-1",
          createdAt: new Date("2026-12-21T02:00:00.000Z"),
          updatedAt: new Date("2026-12-21T02:30:00.000Z"),
        },
      },
    ]);
    prisma.aiVoiceSession.findMany.mockResolvedValue([
      {
        enrollmentPackageId: IDS.pkgRa,
        classBookCycleId: IDS.cycleRa,
        status: "ENDED",
        consumedSeconds: 90,
        startedAt: new Date("2026-12-21T03:00:00.000Z"),
        createdAt: new Date("2026-12-21T03:00:00.000Z"),
      },
    ]);
    lessonSessionMock.getSessionByClassId.mockImplementation((cid: string) =>
      cid === IDS.classRa ? { articleId: "art-2", currentPhase: 3 } : undefined,
    );

    const app = getValidatedApp();
    const res = await request(app).get("/v1/student/learning-home").set(asUser(IDS.student, "STUDENT")).expect(200);

    expect(res.body.selectedClassId).toBe(IDS.classRa);
    expect(res.body.primaryClass).toMatchObject({
      isLive: true,
      liveArticleId: "art-2",
      livePhase: 3,
      progressPercent: 50,
    });
    expect(res.body.adventurePath.nodes.map((n: { state: string }) => n.state)).toEqual(["done", "current"]);
    // totalArticles=2 => totalSeconds = 2*300+1200 = 1800; completed=1 => unlocked=300+600=900; used=90 => remaining=810
    expect(res.body.voice).toMatchObject({
      enabled: true,
      cycleId: IDS.cycleRa,
      totalSeconds: 1800,
      unlockedSeconds: 900,
      usedSeconds: 90,
      remainingSeconds: 810,
      completedArticles: 1,
      completedSessionsCount: 1,
      activeSession: null,
    });
    expect(res.body.rewards.stars).toBe(3); // 1 article + 1 live + 1 voice
    expect(res.body.rewards.badges.map((b: { code: string }) => b.code)).toEqual([
      "FIRST_STEP",
      "VOICE_BUDDY",
      "LIVE_STAR",
      "HALFWAY_EXPLORER",
    ]);

    // Explicit ?classId switches the expanded Adventure Path to the Storytime class.
    const stSelected = await request(app)
      .get(`/v1/student/learning-home?classId=${IDS.classSt}`)
      .set(asUser(IDS.student, "STUDENT"))
      .expect(200);
    expect(stSelected.body.selectedClassId).toBe(IDS.classSt);
    expect(stSelected.body.adventurePath.isStorytime).toBe(true);
    // Rewards stay aggregated across all of the student's classes.
    expect(stSelected.body.rewards.stars).toBe(3);
  });

  it("populates pendingPayment.cycleId only when upgrading an already-active class enrollment", async () => {
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classRa,
        status: "ACTIVE",
        packageAccess: [],
        class: {
          classId: IDS.classRa,
          title: "RA Active",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookRa,
          scheduleDescription: null,
          scheduleData: null,
          book: { bookId: IDS.bookRa, title: "Origins 3.1", bookCode: "Origins 3.1", articleCount: 2, series: { cefrLevel: "A1" } },
          bookCycles: [],
        },
      },
    ]);
    prisma.enrollmentPackage.findMany.mockResolvedValue([
      {
        status: "PENDING_PAYMENT",
        enrollment: { paymentExpiresAt: null },
        classBookCycle: {
          classBookCycleId: IDS.cycleRa,
          packagePriceMinor: 270000n,
          book: { title: "Origins 3.2", bookCode: "Origins 3.2", series: { cefrLevel: "A1" } },
          class: {
            classId: IDS.classRa,
            title: "RA Active",
            tutorUserId: IDS.tutor,
            scheduleDescription: null,
            scheduleData: null,
          },
        },
      },
    ]);
    prisma.user.findMany.mockResolvedValue([{ userId: IDS.tutor, displayName: "Kru A" }]);

    const app = getValidatedApp();
    const res = await request(app).get("/v1/student/learning-home").set(asUser(IDS.student, "STUDENT")).expect(200);
    expect(res.body.pendingPayments).toHaveLength(1);
    expect(res.body.pendingPayments[0]).toMatchObject({
      classId: IDS.classRa,
      cycleId: IDS.cycleRa,
      priceThb: 2700,
    });
  });

  it("honors explicit REVOKED/EXPIRED packageAccess rows on cycle 1 without falling back to cycles[0]", async () => {
    const cycleSt2 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classSt,
        status: "ACTIVE",
        packageAccess: [{ enrollmentPackageId: IDS.pkgRa, classBookCycleId: IDS.cycleSt, status: "REVOKED" }],
        class: {
          classId: IDS.classSt,
          title: "Storytime Revoked",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookSt,
          scheduleDescription: null,
          scheduleData: null,
          book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleSt,
              bookId: IDS.bookSt,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
    ]);
    prisma.user.findMany.mockResolvedValue([{ userId: IDS.tutor, displayName: "Kru Joy" }]);

    const app = getValidatedApp();
    const revokedRes = await request(app)
      .get(`/v1/student/learning-home?classId=${IDS.classSt}&cycleId=${IDS.cycleSt}`)
      .set(asUser(IDS.student, "STUDENT"))
      .expect(200);

    expect(revokedRes.body.classes[0].cycles[0].hasAccess).toBe(false);
    expect(revokedRes.body.classes[0].activeCycleId).toBeNull();
    expect(revokedRes.body.selectedCycleId).toBeNull();
    expect(revokedRes.body.adventurePath.cycleId).toBeNull();
    expect(revokedRes.body.adventurePath.nodes).toEqual([]);
    expect(prisma.storytimeTeachingDay.findMany).not.toHaveBeenCalled();

    // EXPIRED regular-book cycle 1 must also block access and voice entitlement.
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classRa,
        status: "ACTIVE",
        packageAccess: [{ enrollmentPackageId: IDS.pkgRa, classBookCycleId: IDS.cycleRa, status: "EXPIRED" }],
        class: {
          classId: IDS.classRa,
          title: "RA Expired",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookRa,
          scheduleDescription: null,
          scheduleData: null,
          book: { bookId: IDS.bookRa, title: "Origins 3.1", bookCode: "Origins 3.1", articleCount: 2, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleRa,
              bookId: IDS.bookRa,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookRa, title: "Origins 3.1", bookCode: "Origins 3.1", articleCount: 2, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
    ]);
    prisma.article.findMany.mockResolvedValue([
      { bookId: IDS.bookRa, articleId: "art-1", title: "Lesson 1", createdAt: new Date("2026-01-01") },
    ]);

    const expiredRes = await request(app)
      .get("/v1/student/learning-home")
      .set(asUser(IDS.student, "STUDENT"))
      .expect(200);

    expect(expiredRes.body.classes[0].cycles[0].hasAccess).toBe(false);
    expect(expiredRes.body.classes[0].activeCycleId).toBeNull();
    expect(expiredRes.body.selectedCycleId).toBeNull();
    expect(expiredRes.body.adventurePath.nodes).toEqual([]);
    expect(expiredRes.body.voice.cycleId).toBeNull();

    // When cycle 1 is REVOKED and cycle 2 is ACTIVE, teaching days are fetched only for cycle 2.
    prisma.storytimeTeachingDay.findMany.mockClear();
    prisma.enrollment.findMany.mockResolvedValue([
      {
        classId: IDS.classSt,
        status: "ACTIVE",
        packageAccess: [
          { enrollmentPackageId: IDS.pkgRa, classBookCycleId: IDS.cycleSt, status: "REVOKED" },
          { enrollmentPackageId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", classBookCycleId: cycleSt2, status: "ACTIVE" },
        ],
        class: {
          classId: IDS.classSt,
          title: "Storytime Multi",
          status: "OPEN",
          tutorUserId: IDS.tutor,
          bookId: IDS.bookSt,
          scheduleDescription: null,
          scheduleData: null,
          book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
          bookCycles: [
            {
              classBookCycleId: IDS.cycleSt,
              bookId: IDS.bookSt,
              sequence: 1,
              status: "OPEN",
              book: { bookId: IDS.bookSt, title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
            },
            {
              classBookCycleId: cycleSt2,
              bookId: IDS.bookSt,
              sequence: 2,
              status: "OPEN",
              book: { bookId: IDS.bookSt, title: "Storytime L2 U1 (Retake)", bookCode: "Storytime Level 2 Unit 1", articleCount: 0, series: { cefrLevel: "A1" } },
            },
          ],
        },
      },
    ]);

    const multiRes = await request(app)
      .get(`/v1/student/learning-home?classId=${IDS.classSt}&cycleId=${IDS.cycleSt}`)
      .set(asUser(IDS.student, "STUDENT"))
      .expect(200);

    expect(multiRes.body.selectedCycleId).toBe(cycleSt2);
    expect(multiRes.body.classes[0].cycles[0].hasAccess).toBe(false);
    expect(multiRes.body.classes[0].cycles[1].hasAccess).toBe(true);
    expect(prisma.storytimeTeachingDay.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.storytimeTeachingDay.findMany).toHaveBeenCalledWith({
      where: { cycleId: { in: [cycleSt2] } },
      select: { cycleId: true, week: true, day: true },
    });
  });
});

describe("GET /v1/tutor/cockpit (OpenAPI validated)", () => {
  it("returns schedule counts (ICT), setup queue, satang prices, and distinct Storytime totals", async () => {
    prisma.class.findMany.mockResolvedValue([
      {
        classId: IDS.classSt,
        title: "Storytime Group",
        status: "OPEN",
        enrolledCount: 4,
        capacity: 6,
        packagePriceMinor: 300000n,
        bookId: IDS.bookSt,
        scheduleDescription: "จันทร์ พุธ ศุกร์",
        scheduleData: [
          { date: "2026-12-21", start: "17:00", end: "17:30" },
          { date: "2026-12-23", start: "17:00", end: "17:30" },
          { date: "2026-12-25", start: "17:00", end: "17:30" },
          { date: "2026-12-28", start: "17:00", end: "17:30" }, // next week
        ],
        startsAt: new Date("2026-12-21T00:00:00.000Z"),
        endsAt: new Date("2027-02-15T00:00:00.000Z"),
        isDemo: false,
        expiresAt: null,
        setupRequiredAt: null,
        book: { title: "Storytime L2 U1", bookCode: "Storytime Level 2 Unit 1", series: { cefrLevel: "A1" } },
        bookCycles: [
          {
            classBookCycleId: IDS.cycleSt,
            bookId: IDS.bookSt,
            sequence: 1,
            openedAt: new Date("2026-12-21T00:00:00.000Z"),
            closedAt: null,
            book: { bookCode: "Storytime Level 2 Unit 1", title: "Storytime L2 U1" },
          },
        ],
        referrals: [{ token: "ref-st-1" }],
      },
      {
        classId: IDS.classSetup,
        title: "Admin Created Class",
        status: "OPEN",
        enrolledCount: 2,
        capacity: 5,
        packagePriceMinor: 250000n,
        bookId: IDS.bookRa,
        scheduleDescription: null,
        scheduleData: null,
        startsAt: null,
        endsAt: null,
        isDemo: false,
        expiresAt: null,
        setupRequiredAt: new Date("2026-12-18T05:00:00.000Z"),
        book: { title: "Origins 3.1", bookCode: "Origins 3.1", series: { cefrLevel: "A1" } },
        bookCycles: [],
        referrals: [],
      },
    ]);
    prisma.$queryRaw.mockResolvedValue([{ count: 3n }]);
    prisma.storytimeTeachingDay.groupBy.mockResolvedValue([
      {
        cycleId: IDS.cycleSt,
        _count: { _all: 7 },
        _max: { week: 2, taughtAt: new Date("2026-12-21T03:00:00.000Z") },
      },
    ]);
    prisma.enrollment.groupBy.mockResolvedValue([{ classId: IDS.classSetup, _count: { _all: 2 } }]);
    lessonSessionMock.getSessionByClassId.mockImplementation((cid: string) =>
      cid === IDS.classSt ? { articleId: "w1", currentPhase: 1 } : undefined,
    );

    const app = getValidatedApp();
    const res = await request(app).get("/v1/tutor/cockpit").set(asUser(IDS.tutor, "TUTOR")).expect(200);

    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.summary).toEqual({
      openClasses: 2,
      totalStudents: 6,
      openSeats: 5,
      classesThisWeek: 3, // only Mon/Wed/Fri of 2026-12-21 week
      unreadMessages: 3,
    });
    expect(res.body.storytimeTotals).toEqual({
      activeClasses: 1,
      totalTaughtDays: 7,
      totalPossibleDays: 40,
    });
    expect(res.body.classes[0]).toMatchObject({
      classId: IDS.classSt,
      packagePriceSatang: 300000,
      cefrLevel: null,
      isLive: true,
      isStorytime: true,
      storytime: {
        cycleId: IDS.cycleSt,
        currentWeek: 1,
        taughtDaysCount: 7,
        totalDailyPlans: 40,
        lastTaughtAt: "2026-12-21T03:00:00.000Z",
      },
    });
    expect(res.body.classesNeedingSetup).toEqual([
      {
        classId: IDS.classSetup,
        title: "Admin Created Class",
        bookTitle: "Origins 3.1",
        activeStudents: 2,
        setupRequiredAt: "2026-12-18T05:00:00.000Z",
      },
    ]);
  });
});
