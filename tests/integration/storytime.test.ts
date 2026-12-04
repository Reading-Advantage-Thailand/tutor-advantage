import { createHash, randomUUID } from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getJwtSecret, STORYTIME_BOOK_ID } from "@tutor-advantage/shared-config";
import { prisma, seedClass, seedStudent, seedTutor } from "./setup";
import { addDays, bangkokDateKey } from "../../services/learning-service/src/services/bangkokTime";
import { postStorytimeLogout } from "../../services/learning-service/src/controllers/storytimeController";
import {
  completeStorytimePart, createStorytimeLaunch as createLaunch, launchTarget, markStorytimeTaught,
  redeemStorytimeLaunch, storytimeAccess, storytimeOverview,
} from "../../services/learning-service/src/services/storytime";

describe.skipIf(process.env.SKIP_INTEGRATION_TESTS === "1")("Storytime cycle access in Postgres", () => {
  let tutor: string, outsider: string, student: string, otherStudent: string;
  let baseClass: string, upgradeClass: string, base: string, upgrade: string, paidPackage: string;
  let otherBook: string, otherSeries: string;
  const target = launchTarget({ week: 1, locale: "en", part: "book" });
  const sessionDigests: string[] = [];
  function sourceSession(lifetime = 5 * 60 * 60 * 1000) {
    const digest = createHash("sha256").update(randomUUID()).digest("hex");
    sessionDigests.push(digest);
    return { digest, expiresAt: new Date(Date.now() + lifetime) };
  }
  function createStorytimeLaunch(user: string, cycle: string, activity: ReturnType<typeof launchTarget>, source = sourceSession()) {
    return createLaunch(user, cycle, activity, source);
  }

  beforeAll(async () => {
    [tutor, outsider, student, otherStudent] = await Promise.all([seedTutor(), seedTutor(), seedStudent(), seedStudent()]);
    // Use an ordinary book as the first book of one class, to exercise the
    // independent paid upgrade entitlement for the same Storytime unit.
    const series = await prisma.series.create({ data: {
      code: randomUUID(), name: "Integration test", cefrLevel: "A1", raLevelStart: 1, raLevelEnd: 1,
    } });
    otherSeries = series.seriesId;
    const book = await prisma.book.create({ data: {
      seriesId: otherSeries, bookCode: randomUUID(), title: "Base book", articleCount: 1, levelNumber: 1,
    } });
    otherBook = book.bookId;
    baseClass = await seedClass({ tutorUserId: tutor, bookId: STORYTIME_BOOK_ID });
    upgradeClass = await seedClass({ tutorUserId: tutor, bookId: otherBook });
    base = (await prisma.classBookCycle.create({ data: { classId: baseClass, bookId: STORYTIME_BOOK_ID, sequence: 1 } })).classBookCycleId;
    await prisma.classBookCycle.create({ data: { classId: upgradeClass, bookId: otherBook, sequence: 1 } });
    upgrade = (await prisma.classBookCycle.create({ data: { classId: upgradeClass, bookId: STORYTIME_BOOK_ID, sequence: 2 } })).classBookCycleId;
    await prisma.enrollment.createMany({ data: [
      { studentUserId: student, classId: baseClass, status: "ACTIVE" },
      { studentUserId: otherStudent, classId: baseClass, status: "PENDING_PAYMENT" },
      { studentUserId: otherStudent, classId: upgradeClass, status: "ACTIVE" },
    ] });
    const enrollment = await prisma.enrollment.create({ data: { studentUserId: student, classId: upgradeClass, status: "ACTIVE" } });
    const access = await prisma.enrollmentPackage.create({ data: {
      enrollmentId: enrollment.enrollmentId, classBookCycleId: upgrade, studentUserId: student, status: "ACTIVE",
    } });
    paidPackage = access.enrollmentPackageId;
  });

  afterAll(async () => {
    await prisma.storytimeSession.deleteMany({ where: { digest: { in: sessionDigests } } });
    const classes = [baseClass, upgradeClass].filter(Boolean);
    await prisma.enrollmentPackage.deleteMany({ where: { enrollment: { classId: { in: classes } } } });
    await prisma.enrollment.deleteMany({ where: { classId: { in: classes } } });
    await prisma.class.deleteMany({ where: { classId: { in: classes } } });
    if (otherBook) await prisma.book.delete({ where: { bookId: otherBook } });
    if (otherSeries) await prisma.series.delete({ where: { seriesId: otherSeries } });
    await prisma.user.deleteMany({ where: { userId: { in: [tutor, outsider, student, otherStudent].filter(Boolean) } } });
  });

  it("atomically consumes one code, deduplicates concurrent completions and isolates the cycle", async () => {
    const { code } = await createStorytimeLaunch(student, base, target);
    const redeemed = await Promise.allSettled([redeemStorytimeLaunch(code), redeemStorytimeLaunch(code)]);
    expect(redeemed.filter(result => result.status === "rejected")).toHaveLength(1);
    const winning = redeemed.find(result => result.status === "fulfilled");
    expect(winning?.status).toBe("fulfilled");
    if (!winning || winning.status !== "fulfilled") throw new Error("Neither request redeemed the code");
    const session = winning.value;
    expect(session).toMatchObject({ userId: student, role: "student", cycleId: base, week: 1, part: "book" });
    await Promise.all([completeStorytimePart(session.grant, 1, "book"), completeStorytimePart(session.grant, 1, "book")]);
    expect(await storytimeAccess(session.grant)).toMatchObject({ weeks: [1, 2, 3, 4, 5, 6, 7], progress: [{ week: 1, part: "book" }] });
    expect(await storytimeOverview(student, upgrade, 1)).toMatchObject({ completedParts: [] });
    const overview = await storytimeOverview(student, base);
    expect(overview).not.toHaveProperty("learners");
    expect(overview).toHaveProperty("currentWeek", null);
    expect(await storytimeOverview(tutor, base)).toMatchObject({ learners: [{ userId: student, weeks: expect.arrayContaining([{ week: 1, completedParts: ["book"] }]) }] });
    expect(() => completeStorytimePart(session.grant, 8, "song")).toThrow("Invalid Storytime week");
  });

  it("checks the current enrollment, package, role and account on subsequent reads and writes", async () => {
    await expect(createStorytimeLaunch(otherStudent, base, target)).rejects.toMatchObject({ status: 403 });
    await expect(createStorytimeLaunch(otherStudent, upgrade, target)).rejects.toMatchObject({ status: 403 });
    await expect(createStorytimeLaunch(outsider, base, target)).rejects.toMatchObject({ status: 403 });
    const { code } = await createStorytimeLaunch(student, upgrade, target);
    const session = await redeemStorytimeLaunch(code);
    await prisma.enrollmentPackage.update({ where: { enrollmentPackageId: paidPackage }, data: { status: "PENDING_PAYMENT" } });
    await expect(storytimeAccess(session.grant)).rejects.toMatchObject({ status: 403 });
    await expect(completeStorytimePart(session.grant, 1, "book")).rejects.toMatchObject({ status: 403 });
    expect(await storytimeOverview(tutor, upgrade)).toMatchObject({ learners: [] });
    await prisma.enrollmentPackage.update({ where: { enrollmentPackageId: paidPackage }, data: { status: "ACTIVE" } });
    await prisma.user.update({ where: { userId: student }, data: { isActive: false } });
    await expect(storytimeAccess(session.grant)).rejects.toMatchObject({ status: 403 });
    await prisma.user.update({ where: { userId: student }, data: { isActive: true } });
  });

  it("separates teacher day delivery, including review, from student completions", async () => {
    const session = await redeemStorytimeLaunch((await createStorytimeLaunch(tutor, base, launchTarget({ week: 8 }))).code);
    expect(session).toMatchObject({ role: "tutor", week: 8, weeks: [1, 2, 3, 4, 5, 6, 7] });
    await expect(completeStorytimePart(session.grant, 1, "song")).rejects.toMatchObject({ status: 403 });
    await expect(markStorytimeTaught(outsider, base, 8, 4)).rejects.toMatchObject({ status: 403 });
    await expect(markStorytimeTaught(student, base, 8, 4)).rejects.toMatchObject({ status: 403 });
    await Promise.all([markStorytimeTaught(tutor, base, 8, 4), markStorytimeTaught(tutor, base, 8, 4)]);
    expect(await storytimeOverview(tutor, base, 8)).toMatchObject({ kind: "review", reviewWeeks: [1, 2, 3, 4, 5, 6, 7], taughtDays: [4], taught: false });
    expect(await storytimeOverview(tutor, base)).toHaveProperty("currentWeek", 8);
  });

  it("honors explicit first-book package status for a learner and the tutor roster", async () => {
    const enrollment = await prisma.enrollment.findFirstOrThrow({ where: { classId: baseClass, studentUserId: student } });
    const before = await redeemStorytimeLaunch((await createStorytimeLaunch(student, base, target)).code);
    const pkg = await prisma.enrollmentPackage.create({ data: {
      enrollmentId: enrollment.enrollmentId, classBookCycleId: base, studentUserId: student, status: "CANCELLED",
    } });
    try {
      await expect(storytimeAccess(before.grant)).rejects.toMatchObject({ status: 403 });
      await expect(createStorytimeLaunch(student, base, target)).rejects.toMatchObject({ status: 403 });
      await expect(completeStorytimePart(before.grant, 1, "song")).rejects.toMatchObject({ status: 403 });
      expect(await storytimeOverview(tutor, base)).toMatchObject({ learners: [] });
      await prisma.enrollmentPackage.update({ where: { enrollmentPackageId: pkg.enrollmentPackageId }, data: { status: "ACTIVE" } });
      expect(await storytimeAccess(before.grant)).toMatchObject({ userId: student });
    } finally {
      await prisma.enrollmentPackage.delete({ where: { enrollmentPackageId: pkg.enrollmentPackageId } });
    }
  });

  it("binds codes and grants to one sign-in, honors signout and caps them at source expiry", async () => {
    const exp = Math.floor(Date.now() / 1000) + 30;
    const token = jwt.sign({ userId: student, exp }, getJwtSecret(), { jwtid: randomUUID() });
    const first = { digest: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(exp * 1000) };
    sessionDigests.push(first.digest);
    const second = sourceSession();
    const pending = await createStorytimeLaunch(student, base, target, first);
    expect(pending.expiresIn).toBeGreaterThan(0);
    expect(pending.expiresIn).toBeLessThanOrEqual(30);
    const active = await redeemStorytimeLaunch((await createStorytimeLaunch(student, base, target, first)).code);
    expect(active.expiresAt).toBe(first.expiresAt.toISOString());
    const independent = await redeemStorytimeLaunch((await createStorytimeLaunch(student, base, target, second)).code);
    const app = express().post("/v1/storytime/logout", postStorytimeLogout);
    await request(app).post("/v1/storytime/logout").auth(token, { type: "bearer" }).expect(204);
    await request(app).post("/v1/storytime/logout").auth(token, { type: "bearer" }).expect(204);
    await expect(createStorytimeLaunch(student, base, target, first)).rejects.toMatchObject({ status: 401 });
    await expect(redeemStorytimeLaunch(pending.code)).rejects.toMatchObject({ status: 401 });
    await expect(storytimeAccess(active.grant)).rejects.toMatchObject({ status: 401 });
    await expect(completeStorytimePart(active.grant, 2, "song")).rejects.toMatchObject({ status: 401 });
    expect(await storytimeAccess(independent.grant)).toMatchObject({ userId: student });
    const legacy = await createStorytimeLaunch(student, base, target, second);
    await prisma.storytimeGrant.update({ where: { codeDigest: createHash("sha256").update(legacy.code).digest("hex") }, data: { sessionDigest: null } });
    await expect(redeemStorytimeLaunch(legacy.code)).rejects.toMatchObject({ status: 401 });
  });

  it("rejects expired codes and grants", async () => {
    const expired = await createStorytimeLaunch(student, base, target);
    const codeDigest = createHash("sha256").update(expired.code).digest("hex");
    await prisma.storytimeGrant.update({ where: { codeDigest }, data: { codeExpiresAt: new Date(0) } });
    await expect(redeemStorytimeLaunch(expired.code)).rejects.toMatchObject({ status: 401 });
    const current = await createStorytimeLaunch(student, base, target);
    const session = await redeemStorytimeLaunch(current.code);
    const grantDigest = createHash("sha256").update(session.grant).digest("hex");
    await prisma.storytimeGrant.update({ where: { grantDigest }, data: { expiresAt: new Date(0) } });
    await expect(storytimeAccess(session.grant)).rejects.toMatchObject({ status: 401 });
  });

  it("opens the scheduled week even when a learner has unfinished earlier activities", async () => {
    const first = addDays(bangkokDateKey(new Date()), -14);
    await prisma.class.update({ where: { classId: baseClass }, data: {
      scheduleData: [{ date: first, start: "09:00", end: "09:30" }],
    } });
    expect(await storytimeOverview(student, base)).toHaveProperty("currentWeek", 3);
  });
});
