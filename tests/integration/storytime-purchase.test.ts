import { randomUUID } from "node:crypto";
import type { Response } from "express";
import { afterAll, describe, expect, it, vi } from "vitest";
import { STORYTIME_BOOK_CODE, STORYTIME_UNIT_WEEK_TITLES } from "@tutor-advantage/shared-config";
import {
  buildScheduleEntries, generateSchedule, STORYTIME_SCHEDULE_HOURS, STORYTIME_TEMPLATE, templateToSlots,
} from "../../apps/tutor-pwa/src/lib/tutorClassFlow";
import { createClass, getBooks, getClassById } from "../../services/learning-service/src/controllers/classController";
import { directEnroll } from "../../services/learning-service/src/controllers/enrollmentController";
import { getPublicClass } from "../../services/learning-service/src/controllers/publicClassController";
import { storytimeOverview } from "../../services/learning-service/src/services/storytime";
import { createPaymentIntent, confirmMockPayment } from "../../services/finance-mlm-service/src/controllers/paymentController";
import type { AuthenticatedRequest } from "../../services/learning-service/src/middlewares/authMiddleware";
import { prisma, seedStudent, seedTutor } from "./setup";

vi.mock("../../apps/tutor-pwa/src/lib/i18n", () => ({ t: (key: string) => key }));

vi.mock("../../services/finance-mlm-service/src/services/omiseService", async (importOriginal) => ({
  ...await importOriginal<object>(),
  isOmiseConfigured: () => true,
  createOmiseCharge: vi.fn(async () => ({ id: `chrg_test_${randomUUID()}`, status: "pending", paid: false })),
}));

async function call(
  handler: (req: AuthenticatedRequest, res: Response) => Promise<unknown>,
  request: Pick<AuthenticatedRequest, "user"> & { body?: object; params?: object },
) {
  let status = 200;
  let body: any;
  const res = {
    status(code: number) { status = code; return this; },
    json(value: unknown) { body = value; return this; },
  };
  await handler({ headers: {}, params: {}, query: {}, body: {}, ...request } as AuthenticatedRequest, res as Response);
  return { status, body };
}

describe.skipIf(process.env.SKIP_INTEGRATION_TESTS === "1")("Storytime catalogue purchase", () => {
  let tutorId: string, studentId: string, classId: string, otherSeries: string, otherBook: string;

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (classId) {
      const enrollments = await prisma.enrollment.findMany({ where: { classId }, select: { enrollmentId: true } });
      const intent = { enrollmentId: { in: enrollments.map(row => row.enrollmentId) } };
      await prisma.paymentEvent.deleteMany({ where: { paymentIntent: { is: intent } } });
      await prisma.paymentReceipt.deleteMany({ where: { paymentIntent: { is: intent } } });
      await prisma.paymentIntent.deleteMany({ where: intent });
      await prisma.enrollmentPackage.deleteMany({ where: { enrollment: { classId } } });
      await prisma.enrollment.deleteMany({ where: { classId } });
      await prisma.class.delete({ where: { classId } });
    }
    if (otherBook) await prisma.book.delete({ where: { bookId: otherBook } });
    if (otherSeries) await prisma.series.delete({ where: { seriesId: otherSeries } });
    await prisma.user.deleteMany({ where: { userId: { in: [tutorId, studentId].filter(Boolean) } } });
  });

  it("schedules forty half hours and fulfills only the purchased unit when sales close before confirmation", async () => {
    [tutorId, studentId] = await Promise.all([seedTutor(), seedStudent()]);
    const tutor = { userId: tutorId, role: "TUTOR" };
    const student = { userId: studentId, role: "STUDENT" };
    await prisma.user.update({ where: { userId: studentId }, data: { dateOfBirth: new Date("1990-01-01") } });
    const { dates, times } = generateSchedule({
      startDate: "2099-01-05", slots: templateToSlots(STORYTIME_TEMPLATE), maxHours: STORYTIME_SCHEDULE_HOURS,
    });
    const schedule = buildScheduleEntries(dates, times);
    expect(schedule).toHaveLength(40);
    const classData = {
      bookId: STORYTIME_BOOK_CODE, title: "Storytime integration", capacity: 4,
      scheduleData: schedule, totalHours: STORYTIME_SCHEDULE_HOURS,
    };
    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "false");
    expect((await call(createClass, { user: tutor, body: classData })).status).toBe(403);
    expect((await call(getBooks, { user: tutor })).body.books).not.toContainEqual(expect.objectContaining({ bookCode: STORYTIME_BOOK_CODE }));

    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "true");
    const created = await call(createClass, { user: tutor, body: classData });
    expect(created.status).toBe(201);
    classId = created.body.class.classId;
    expect(created.body.class.scheduleData).toEqual(schedule);
    const params = { classId };
    const publicCourse = await call(getPublicClass, { user: undefined, params });
    expect(publicCourse.body.class).toMatchObject({
      program: "Storytime Advantage", packagePriceSatang: 300000, articleCount: 0,
      lessonTitles: STORYTIME_UNIT_WEEK_TITLES, storytimeUnit: { dailyPlans: 40, minutesPerPlan: 30 },
    });
    const detail = await call(getClassById, { user: student, params });
    expect(detail.body.class).toMatchObject({ articleCount: 0, articles: [], highlights: [
      "8 สัปดาห์ รวมสัปดาห์ทบทวน", "40 แผนการสอน แผนละ 30 นาที รวม 20 ชั่วโมง",
    ] });
    const baseCycleId = detail.body.class.activeBookCycleId;
    const reservation = await call(directEnroll, { user: student, body: { classId } });
    expect(reservation.body.status).toBe("PENDING_PAYMENT");
    const enrollmentId: string = reservation.body.enrollmentId;
    await expect(storytimeOverview(studentId, baseCycleId)).rejects.toMatchObject({ status: 403 });
    const order = { enrollmentId, method: "promptpay", amountSatang: 300000 };
    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "false");
    expect((await call(createPaymentIntent, { user: student, body: order })).status).toBe(403);
    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "true");
    const checkout = await call(createPaymentIntent, { user: student, body: order });
    expect(checkout.status).toBe(201);
    const paymentIntentId: string = checkout.body.intent.paymentIntentId;

    // Exercise a late provider success after the seat hold expired.
    await prisma.enrollment.update({ where: { enrollmentId }, data: { status: "CANCELLED" } });
    await prisma.enrollmentPackage.updateMany({ where: { enrollmentId }, data: { status: "CANCELLED" } });
    await prisma.class.update({ where: { classId }, data: { enrolledCount: 0 } });
    const series = await prisma.series.create({ data: { code: randomUUID(), name: "Fixture", cefrLevel: "A1", raLevelStart: 1, raLevelEnd: 1 } });
    otherSeries = series.seriesId;
    const book = await prisma.book.create({ data: { bookCode: randomUUID(), title: "Unpaid upgrade", articleCount: 1, levelNumber: 1, seriesId: otherSeries } });
    otherBook = book.bookId;
    const upgrade = await prisma.classBookCycle.create({ data: { classId, sequence: 2, bookId: otherBook } });
    const unpaid = await prisma.enrollmentPackage.create({ data: {
      classBookCycleId: upgrade.classBookCycleId, enrollmentId, studentUserId: studentId, status: "PENDING_PAYMENT",
    } });

    vi.stubEnv("STORYTIME_CATALOG_ENABLED", "false");
    const confirmation = await call(confirmMockPayment, { user: student, body: { paymentIntentId } });
    expect(confirmation.body.intent).toMatchObject({ status: "SUCCESS" });
    expect(await prisma.paymentReceipt.findUnique({ where: { paymentIntentId } })).toMatchObject({ grossAmountMinor: 300000n });
    expect(await prisma.class.findUnique({ where: { classId } })).toMatchObject({ enrolledCount: 1 });
    expect(await prisma.enrollmentPackage.findUnique({ where: { enrollmentPackageId: unpaid.enrollmentPackageId } })).toMatchObject({ status: "PENDING_PAYMENT" });
    const paidDetail = (await call(getClassById, { user: student, params })).body.class;
    expect(paidDetail).toMatchObject({ isEnrolled: true, saleAvailable: false });
    expect(paidDetail.bookCycles).toContainEqual(expect.objectContaining({ id: baseCycleId, hasAccess: true, saleAvailable: false }));
    await expect(storytimeOverview(studentId, baseCycleId, 1)).resolves.toMatchObject({ week: 1 });
    expect((await call(getPublicClass, { user: undefined, params })).status).toBe(404);
  });
});
