import {
  ALL_VERIFICATION_FIELDS,
  computeTutorVerificationStatus,
  documentExpiryWarnings,
  isExpired,
  isTaxResidency,
  isTutorApprovalStatus,
  logger,
  payoutDocumentBlock,
  requiredVerificationFields,
  requiresWorkPermit,
  type ExpiringDocument,
  type TutorIdentityState,
} from "@tutor-advantage/shared-config";
import { Response } from "express";
import { prisma, Prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { createOmiseRecipient, isOmiseConfigured } from "../services/omiseService";
import { AUDIT_ACTIONS, AUDIT_ENTITY, buildAuditEventData } from "../services/auditService";
import { signVerificationDocument } from "../lib/documentUrl";

/*
 * Admin user directory, verification review, suspension and PDPA erasure.
 *
 * Security notes (admin audit G4):
 * - The list endpoint never returns `settings` (bank account, national ID, address).
 * - The detail endpoint masks PII for FINANCE_CHECKER on the server.
 * - Verification can only approve/reject fields the tutor actually submitted
 *   (status PENDING); every decision writes an audit event in the same transaction.
 * - Anonymize scrubs every PII field (settings, documents, picture, DOB, OAuth
 *   identities, guardian names, payout recipient snapshots) and is idempotent.
 */

const ACTIVE_CLASS_STATUSES = ["ACTIVE", "OPEN", "IN_PROGRESS", "PUBLISHED"];
const ACTIVE_ENROLLMENT_STATUSES = ["ACTIVE", "CONFIRMED", "PAID"];
// workPermit is only required for passport holders teaching from Thailand.
export const VERIFICATION_FIELDS = ALL_VERIFICATION_FIELDS;
export type VerificationField = (typeof VERIFICATION_FIELDS)[number];
const LISTED_ROLES = ["TUTOR", "STUDENT"];
const STAFF_ROLES = ["ADMIN", "FINANCE_CHECKER"];
/** Settlement runs that are still being prepared / reviewed (money not final). */
const OPEN_RUN_STATUSES = ["DRAFT", "SUBMITTED", "REFRESHING", "APPROVING"];
export const ANONYMIZED_DISPLAY_NAME = "Anonymized User";
const REDACTED = "[ลบข้อมูลแล้ว]";

const fieldLabels: Record<VerificationField, string> = {
  idCard: "ID card",
  bankBook: "Bank book",
  address: "Address",
  taxInfo: "Tax info",
  workPermit: "Work permit",
};

type Settings = Record<string, any>;
const asSettings = (value: unknown): Settings =>
  value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Settings) } : {};

function sendError(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function parsePositiveInt(value: unknown, fallback: number, max: number) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function cleanReason(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function isAnonymized(settingsValue: unknown): boolean {
  return Boolean(asSettings(settingsValue).anonymizedAt);
}

export function accountStatusOf(user: { isActive: boolean; settings?: unknown; displayName?: string | null }) {
  if (isAnonymized(user.settings) || user.displayName === ANONYMIZED_DISPLAY_NAME) return "ANONYMIZED";
  return user.isActive ? "ACTIVE" : "SUSPENDED";
}

function getSubmittedVerificationFields(settingsValue: unknown) {
  const verification = asSettings(settingsValue).verification || {};
  return VERIFICATION_FIELDS.filter(
    (field) => verification[field]?.status === "PENDING",
  ).map((field) => ({
    field,
    label: fieldLabels[field],
    updatedAt: verification[field]?.updatedAt,
  }));
}

/* ─── PII masking ─────────────────────────────────────────────────────── */

export function maskTail(value: unknown, visible = 4): string | null {
  if (typeof value !== "string" || !value) return null;
  const digits = value.replace(/\s|-/g, "");
  if (digits.length <= visible) return "•".repeat(digits.length);
  return `${"•".repeat(Math.max(0, digits.length - visible))}${digits.slice(-visible)}`;
}

/**
 * Settings as a given staff role may see them.
 * ADMIN: everything (they review documents). FINANCE_CHECKER: no national ID,
 * no address, bank account last 4 only; booleans say whether the data exists.
 */
export function settingsForRole(settingsValue: unknown, role: string | undefined) {
  const settings = asSettings(settingsValue);
  const verification = settings.verification || {};
  const base = {
    bankBrand: settings.bankBrand ?? null,
    omiseRecipientId: settings.omiseRecipientId ?? null,
    // Exempt from the new-tutor card limit (chargeback protection).
    cardPaymentsTrusted: settings.cardPaymentsTrusted === true,
    verification,
    anonymizedAt: settings.anonymizedAt ?? null,
  };
  if (role === "ADMIN") {
    return {
      ...base,
      address: settings.address ?? null,
      bankAccountNumber: settings.bankAccountNumber ?? null,
      taxName: settings.taxName ?? null,
      nationalId: settings.nationalId ?? null,
      masked: false,
    };
  }
  return {
    ...base,
    address: null,
    hasAddress: Boolean(settings.address),
    bankAccountNumber: maskTail(settings.bankAccountNumber),
    taxName: settings.taxName ?? null,
    nationalId: null,
    hasNationalId: Boolean(settings.nationalId),
    masked: true,
  };
}

type IdentityColumns = TutorIdentityState & {
  role?: string | null;
  passportNumberLast4?: string | null;
  passportNationality?: string | null;
  workPermitImageUrl?: string | null;
  rightToWorkConfirmedAt?: Date | null;
  taxResidency?: string | null;
};

const isoDay = (value: Date | string | null | undefined) =>
  value ? (typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10)) : null;

/**
 * Identity document as staff see it. The passport number is never decrypted
 * for display: everyone (ADMIN included) sees only the last 4 characters.
 * The work permit image is ADMIN only, like the other documents.
 */
export function identityForRole(user: IdentityColumns, role: string | undefined, asOf: Date = new Date()) {
  const isPassport = user.idType === "PASSPORT";
  return {
    idType: isPassport ? "PASSPORT" : "THAI_ID",
    passportNumberMasked: isPassport && user.passportNumberLast4 ? `••••${user.passportNumberLast4}` : null,
    passportNationality: isPassport ? user.passportNationality ?? null : null,
    passportExpiresOn: isPassport ? isoDay(user.passportExpiresOn) : null,
    passportExpired: isPassport ? isExpired(user.passportExpiresOn, asOf) : false,
    teachingLocation: isPassport ? user.teachingLocation ?? null : null,
    workPermitRequired: requiresWorkPermit(user),
    workPermitImageUrl: role === "ADMIN" ? user.workPermitImageUrl ?? null : null,
    hasWorkPermitImage: Boolean(user.workPermitImageUrl),
    workPermitExpiresOn: isoDay(user.workPermitExpiresOn),
    workPermitExpired: isExpired(user.workPermitExpiresOn, asOf),
    rightToWorkConfirmedAt: user.rightToWorkConfirmedAt?.toISOString() ?? null,
    taxResidency: user.taxResidency === "NON_RESIDENT" ? "NON_RESIDENT" : "RESIDENT",
    payoutBlock: payoutDocumentBlock(user, asOf),
    // Still-valid documents that expire within 30 Bangkok days (renew before payouts block).
    expiryWarnings: user.role && user.role !== "TUTOR" ? [] : documentExpiryWarnings(user, asOf),
    requiredFields: requiredVerificationFields(user),
  };
}

/* ─── Document expiry (list filter + row chip) ────────────────────────── */

/** Days ahead that count as "expiring soon" (same window as documentExpiryWarnings). */
export const DOCUMENT_EXPIRY_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Today's Bangkok calendar day as UTC midnight, which is how Prisma reads and
 * writes the DATE columns passport_expires_on / work_permit_expires_on.
 */
export function bangkokToday(asOf: Date = new Date()): Date {
  const day = new Date(asOf.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return new Date(`${day}T00:00:00.000Z`);
}

/**
 * documents=EXPIRING: a document is still valid (expires today or later) but
 * expires within 30 Bangkok days. documents=EXPIRED: a document's last valid
 * day is before today, so payouts are blocked. Mirrors the shared rules: only
 * passport holders, and the work permit only counts when teaching from Thailand.
 */
export function documentExpiryWhere(
  filter: string,
  asOf: Date = new Date(),
): Prisma.UserWhereInput | null {
  if (filter !== "EXPIRING" && filter !== "EXPIRED") return null;
  const today = bangkokToday(asOf);
  const range: Prisma.DateTimeNullableFilter =
    filter === "EXPIRING"
      ? { gte: today, lte: new Date(today.getTime() + DOCUMENT_EXPIRY_WINDOW_DAYS * DAY_MS) }
      : { lt: today };
  return {
    role: "TUTOR",
    idType: "PASSPORT",
    OR: [
      { passportExpiresOn: range },
      { teachingLocation: "THAILAND", workPermitExpiresOn: range },
    ],
  };
}

export type DocumentExpirySummary = {
  document: ExpiringDocument;
  /** YYYY-MM-DD, the last valid day. */
  expiresOn: string;
  /** Bangkok days left; 0 = expires today, negative = already expired. */
  daysLeft: number;
};

/**
 * The soonest-expiring identity document for a list row: expired documents
 * (daysLeft < 0) or ones expiring within 30 days. null when nothing is due.
 */
export function soonestDocumentExpiry(
  user: IdentityColumns,
  asOf: Date = new Date(),
): DocumentExpirySummary | null {
  if ((user.role && user.role !== "TUTOR") || user.idType !== "PASSPORT") return null;
  const today = bangkokToday(asOf).getTime();
  const candidates: Array<[ExpiringDocument, Date | string | null | undefined]> = [
    ["PASSPORT", user.passportExpiresOn],
  ];
  if (requiresWorkPermit(user)) candidates.push(["WORK_PERMIT", user.workPermitExpiresOn]);
  let soonest: DocumentExpirySummary | null = null;
  for (const [document, value] of candidates) {
    const expiresOn = isoDay(value);
    if (!expiresOn || !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) continue;
    const expiry = new Date(`${expiresOn}T00:00:00.000Z`).getTime();
    if (Number.isNaN(expiry)) continue;
    const daysLeft = Math.round((expiry - today) / DAY_MS);
    if (daysLeft > DOCUMENT_EXPIRY_WINDOW_DAYS) continue;
    if (!soonest || daysLeft < soonest.daysLeft) soonest = { document, expiresOn, daysLeft };
  }
  return soonest;
}

/* ─── List ────────────────────────────────────────────────────────────── */

async function getUserClassCounts(userIds: string[]) {
  if (userIds.length === 0) {
    return { tutor: new Map<string, number>(), student: new Map<string, number>() };
  }

  const [tutorCounts, studentCounts] = await Promise.all([
    prisma.class.groupBy({
      by: ["tutorUserId"],
      where: {
        tutorUserId: { in: userIds },
        status: { in: ACTIVE_CLASS_STATUSES },
      },
      _count: { classId: true },
    }),
    prisma.enrollment.groupBy({
      by: ["studentUserId"],
      where: {
        studentUserId: { in: userIds },
        status: { in: ACTIVE_ENROLLMENT_STATUSES },
      },
      _count: { enrollmentId: true },
    }),
  ]);

  return {
    tutor: new Map(tutorCounts.map((item) => [item.tutorUserId, item._count.classId])),
    student: new Map(
      studentCounts.map((item) => [item.studentUserId, item._count.enrollmentId]),
    ),
  };
}

/** Users with at least one verification field waiting for review. */
const pendingFieldsWhere = (): Prisma.UserWhereInput => ({
  OR: VERIFICATION_FIELDS.map((field) => ({
    settings: { path: ["verification", field, "status"], equals: "PENDING" },
  })),
});

/**
 * Anonymize always sets this display name (also the legacy implementation), so
 * it is the SQL-friendly marker; settings.anonymizedAt is the detailed one.
 */
const anonymizedWhere = (): Prisma.UserWhereInput => ({ displayName: ANONYMIZED_DISPLAY_NAME });
const notAnonymizedWhere = (): Prisma.UserWhereInput => ({
  OR: [{ displayName: null }, { displayName: { not: ANONYMIZED_DISPLAY_NAME } }],
});

export function buildUserListWhere(
  query: Record<string, unknown>,
  asOf: Date = new Date(),
): Prisma.UserWhereInput {
  const and: Prisma.UserWhereInput[] = [];
  const role = typeof query.role === "string" ? query.role.toUpperCase() : "";
  and.push({ role: LISTED_ROLES.includes(role) ? role : { in: LISTED_ROLES } });

  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  if (q) {
    const or: Prisma.UserWhereInput[] = [
      { displayName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phoneNumber: { contains: q } },
    ];
    if (isUuid(q)) or.push({ userId: q });
    and.push({ OR: or });
  }

  const status = typeof query.status === "string" ? query.status.toUpperCase() : "";
  if (status === "ACTIVE") and.push({ isActive: true });
  if (status === "SUSPENDED") and.push({ isActive: false }, notAnonymizedWhere());
  if (status === "ANONYMIZED") and.push(anonymizedWhere());

  const verification =
    typeof query.verification === "string" ? query.verification.toUpperCase() : "";
  if (verification === "REVIEW") {
    // "Needs review" = any submitted field still PENDING (also catches tutors whose
    // overall status is REJECTED because another field was rejected).
    and.push(pendingFieldsWhere());
  } else if (["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED"].includes(verification)) {
    and.push({ verificationStatus: verification });
  }

  const tutorApproval =
    typeof query.tutorApproval === "string" ? query.tutorApproval.toUpperCase() : "";
  if (isTutorApprovalStatus(tutorApproval)) {
    and.push({ tutorApprovalStatus: tutorApproval });
    if (tutorApproval === "PENDING") {
      and.push({ isActive: true }, notAnonymizedWhere());
    }
  }

  const documents = typeof query.documents === "string" ? query.documents.toUpperCase() : "";
  const documentsWhere = documentExpiryWhere(documents, asOf);
  if (documentsWhere) and.push(documentsWhere);

  return { AND: and };
}

/**
 * The admin verification queue: tutors with any verification field PENDING.
 * Same rule as GET /v1/users?role=TUTOR&verification=REVIEW (the list the
 * overview queue and the sidebar badge link to), so the count always matches.
 */
export function tutorVerificationReviewWhere(): Prisma.UserWhereInput {
  return buildUserListWhere({ role: "TUTOR", verification: "REVIEW" });
}

/**
 * The admin tutor-approval queue: active tutors awaiting initial teaching approval.
 * Matches GET /v1/users?role=TUTOR&tutorApproval=PENDING.
 */
export function tutorApprovalReviewWhere(): Prisma.UserWhereInput {
  return buildUserListWhere({ role: "TUTOR", tutorApproval: "PENDING" });
}

export const getUsers = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN" && req.user?.role !== "FINANCE_CHECKER") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }

  const page = parsePositiveInt(req.query.page, 1, 10_000);
  // `limit` is the legacy name used by the old admin page.
  const pageSize = parsePositiveInt(req.query.pageSize ?? req.query.limit, 20, 100);
  const sortKey = req.query.sort === "name" ? "name" : "createdAt";
  const order: Prisma.SortOrder = req.query.order === "asc" ? "asc" : "desc";
  const orderBy: Prisma.UserOrderByWithRelationInput[] =
    sortKey === "name"
      ? [{ displayName: { sort: order, nulls: "last" } }, { createdAt: "desc" }]
      : [{ createdAt: order }, { userId: "asc" }];

  try {
    const where = buildUserListWhere(req.query as Record<string, unknown>);
    const [total, users, counts] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: {
          userId: true,
          displayName: true,
          role: true,
          email: true,
          profilePictureUrl: true,
          verificationStatus: true,
          tutorApprovalStatus: true,
          tutorApprovedAt: true,
          tutorApplication: true,
          // Read only to compute pending fields / anonymized flag; never returned.
          settings: true,
          isActive: true,
          createdAt: true,
          // Document expiry chip (dates only; the passport number is never read here).
          idType: true,
          teachingLocation: true,
          passportExpiresOn: true,
          workPermitExpiresOn: true,
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      Promise.all([
        prisma.user.count({ where: { role: { in: LISTED_ROLES } } }),
        prisma.user.count({ where: { role: "TUTOR" } }),
        prisma.user.count({ where: { role: "STUDENT" } }),
        prisma.user.count({ where: { AND: [{ role: "TUTOR" }, pendingFieldsWhere()] } }),
        prisma.user.count({ where: tutorApprovalReviewWhere() }),
        prisma.user.count({ where: { role: { in: LISTED_ROLES }, isActive: false } }),
      ]),
    ]);

    const userIds = users.map((user) => user.userId);
    const [classCounts, guardianCounts] = await Promise.all([
      getUserClassCounts(userIds),
      prisma.guardianConsent.groupBy({
        by: ["studentUserId"],
        where: { studentUserId: { in: userIds } },
        _count: { consentId: true },
      }),
    ]);
    const guardianMap = new Map(
      guardianCounts.map((item) => [item.studentUserId, item._count.consentId]),
    );

    const asOf = new Date();
    const formattedUsers = users.map((user) => {
      const submittedVerificationFields = getSubmittedVerificationFields(user.settings);
      const activeClasses =
        user.role === "TUTOR"
          ? (classCounts.tutor.get(user.userId) ?? 0)
          : (classCounts.student.get(user.userId) ?? 0);

      return {
        id: user.userId,
        // displayName may be null (LINE sign-ups) and email may be null too.
        name: user.displayName || user.email || null,
        displayName: user.displayName ?? null,
        role: user.role,
        email: user.email ?? null,
        profilePictureUrl: user.profilePictureUrl ?? null,
        activeClasses,
        status: user.isActive ? "ACTIVE" : "INACTIVE",
        accountStatus: accountStatusOf(user),
        verificationStatus: user.verificationStatus,
        tutorApprovalStatus: user.tutorApprovalStatus,
        tutorApprovedAt: user.tutorApprovedAt?.toISOString() ?? null,
        hasTutorApplication: Boolean(user.tutorApplication),
        submittedVerificationFields,
        pendingVerificationCount: submittedVerificationFields.length,
        guardianSetup:
          user.role === "STUDENT" ? (guardianMap.get(user.userId) ?? 0) > 0 : true,
        documentExpiry: user.role === "TUTOR" ? soonestDocumentExpiry(user, asOf) : null,
        joined: user.createdAt.toISOString().split("T")[0],
        createdAt: user.createdAt.toISOString(),
      };
    });

    const [all, tutors, students, pendingReview, pendingTutorApprovals, inactive] = counts;
    res.status(200).json({
      users: formattedUsers,
      items: formattedUsers,
      total,
      page,
      pageSize,
      counts: { all, tutors, students, pendingReview, pendingTutorApprovals, inactive },
    });
  } catch (error) {
    logger.error("Get Users Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not fetch users");
  }
};

/* ─── Detail ──────────────────────────────────────────────────────────── */

export const getUserDetails = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const viewerRole = req.user?.role;
  const isAdmin = viewerRole === "ADMIN";

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      include: {
        userConsents: { orderBy: { createdAt: "desc" } },
        oauthIdentities: { select: { provider: true, createdAt: true } },
      },
    });

    if (!user) {
      return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    }

    const [guardianConsents, tutorClasses, enrollments, sponsor] = await Promise.all([
      prisma.guardianConsent.findMany({
        where: { studentUserId: id },
        select: { consentId: true, guardianName: true, relation: true, consentedAt: true },
        orderBy: { consentedAt: "desc" },
      }),
      prisma.class.findMany({
        where: { tutorUserId: id },
        include: { book: { select: { title: true } } },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.enrollment.findMany({
        where: { studentUserId: id },
        include: { class: { include: { book: { select: { title: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      user.sponsorTutorId
        ? prisma.user.findUnique({
            where: { userId: user.sponsorTutorId },
            select: { userId: true, displayName: true },
          })
        : Promise.resolve(null),
    ]);

    const classes =
      user.role === "TUTOR"
        ? tutorClasses.map((cls) => ({
            id: cls.classId,
            name: cls.title,
            students: cls.enrolledCount,
            capacity: cls.capacity,
            status: cls.status,
            bookTitle: cls.book.title,
            startsAt: cls.startsAt?.toISOString() ?? null,
          }))
        : enrollments.map((enrollment) => ({
            id: enrollment.class.classId,
            enrollmentId: enrollment.enrollmentId,
            name: enrollment.class.title,
            students: enrollment.class.enrolledCount,
            capacity: enrollment.class.capacity,
            status: enrollment.status,
            bookTitle: enrollment.class.book.title,
            startsAt: enrollment.class.startsAt?.toISOString() ?? null,
            enrolledAt: enrollment.createdAt.toISOString(),
          }));

    const settings = settingsForRole(user.settings, viewerRole);
    // Stored values are object keys; the browser needs short-lived signed URLs (ADMIN only).
    const [idCardImageUrl, bankBookImageUrl, workPermitImageUrl] = isAdmin
      ? await Promise.all([
          signVerificationDocument(user.idCardImageUrl, user.userId),
          signVerificationDocument(user.bankBookImageUrl, user.userId),
          signVerificationDocument(user.workPermitImageUrl, user.userId),
        ])
      : [null, null, null];

    res.status(200).json({
      user: {
        id: user.userId,
        name: user.displayName ?? null,
        email: user.email ?? null,
        phone: isAdmin ? user.phoneNumber : maskTail(user.phoneNumber, 3),
        dateOfBirth: isAdmin ? (user.dateOfBirth?.toISOString().slice(0, 10) ?? null) : null,
        role: user.role,
        status: user.isActive ? "ACTIVE" : "INACTIVE",
        accountStatus: accountStatusOf(user),
        anonymizedAt: settings.anonymizedAt,
        joinedAt: user.createdAt.toISOString(),
        profilePictureUrl: user.profilePictureUrl ?? null,
        // Document images are identity documents: ADMIN only.
        idCardImageUrl,
        bankBookImageUrl,
        hasIdCardImage: Boolean(user.idCardImageUrl),
        hasBankBookImage: Boolean(user.bankBookImageUrl),
        verificationStatus: user.verificationStatus,
        verificationComment: user.verificationComment,
        tutorApprovalStatus: user.tutorApprovalStatus,
        tutorApprovedAt: user.tutorApprovedAt?.toISOString() ?? null,
        tutorApprovedBy: isAdmin ? user.tutorApprovedBy : null,
        tutorApprovalComment: user.tutorApprovalComment ?? null,
        tutorApplication: formatTutorApplicationForRole(user.tutorApplication, isAdmin),
        settings,
        identity: { ...identityForRole(user, viewerRole), workPermitImageUrl },
        piiMasked: settings.masked,
        sponsor: sponsor ? { id: sponsor.userId, name: sponsor.displayName } : null,
        loginProviders: user.oauthIdentities.map((identity) => identity.provider),
        guardianSetup: user.role === "STUDENT" ? guardianConsents.length > 0 : true,
        guardians: guardianConsents.map((consent) => ({
          id: consent.consentId,
          name: isAdmin ? consent.guardianName : null,
          relation: consent.relation,
          consentedAt: consent.consentedAt.toISOString(),
        })),
        consentLogs: user.userConsents.map((consent) => ({
          id: consent.userConsentId,
          version: consent.effectiveAt.toISOString().split("T")[0],
          type: consent.consentType,
          status: consent.status,
          timestamp: consent.createdAt.toISOString(),
        })),
        classes,
      },
    });
  } catch (error) {
    logger.error("Get User Details Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not fetch user details");
  }
};

/* ─── Payments / payouts for one user ─────────────────────────────────── */

export const getUserPayments = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const take = parsePositiveInt(req.query.pageSize, 50, 100);

  try {
    const user = await prisma.user.findUnique({ where: { userId: id }, select: { role: true } });
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");

    const [payments, payoutLines] = await Promise.all([
      prisma.paymentIntent.findMany({
        where: { OR: [{ studentUserId: id }, { earningTutorUserId: id }] },
        select: {
          paymentIntentId: true,
          enrollmentId: true,
          studentUserId: true,
          earningTutorUserId: true,
          amountMinor: true,
          currency: true,
          method: true,
          status: true,
          paidAt: true,
          createdAt: true,
          receipt: { select: { receiptNumber: true } },
        },
        orderBy: { createdAt: "desc" },
        take,
      }),
      user.role === "TUTOR"
        ? prisma.payoutLine.findMany({
            where: { tutorUserId: id },
            select: {
              payoutLineId: true,
              grossVolumeMinor: true,
              payoutAmountMinor: true,
              withholdingTaxMinor: true,
              netPayoutMinor: true,
              eligibilityStatus: true,
              createdAt: true,
              settlementRun: { select: { settlementRunId: true, periodMonth: true, status: true } },
              payoutDocument: {
                select: { documentNumber: true, transferStatus: true, transferredAt: true },
              },
            },
            orderBy: { createdAt: "desc" },
            take,
          })
        : Promise.resolve([]),
    ]);

    res.status(200).json({
      payments: payments.map((payment) => ({
        id: payment.paymentIntentId,
        enrollmentId: payment.enrollmentId,
        direction: payment.studentUserId === id ? "PAID_BY_USER" : "EARNED_BY_TUTOR",
        amountMinor: payment.amountMinor.toString(),
        currency: payment.currency,
        method: payment.method,
        status: payment.status,
        paidAt: payment.paidAt?.toISOString() ?? null,
        createdAt: payment.createdAt.toISOString(),
        receiptNumber: payment.receipt?.receiptNumber ?? null,
      })),
      payouts: payoutLines.map((line) => ({
        id: line.payoutLineId,
        settlementRunId: line.settlementRun.settlementRunId,
        periodMonth: line.settlementRun.periodMonth,
        runStatus: line.settlementRun.status,
        grossVolumeMinor: line.grossVolumeMinor.toString(),
        payoutAmountMinor: line.payoutAmountMinor.toString(),
        withholdingTaxMinor: line.withholdingTaxMinor.toString(),
        netPayoutMinor: line.netPayoutMinor.toString(),
        eligibilityStatus: line.eligibilityStatus,
        documentNumber: line.payoutDocument?.documentNumber ?? null,
        transferStatus: line.payoutDocument?.transferStatus ?? null,
        transferredAt: line.payoutDocument?.transferredAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    logger.error("Get User Payments Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not fetch user payments");
  }
};

/* ─── Audit trail for one user ────────────────────────────────────────── */

export const getUserAuditEvents = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const page = parsePositiveInt(req.query.page, 1, 1000);
  const pageSize = parsePositiveInt(req.query.pageSize, 20, 100);

  try {
    const where = { entityType: "User", entityId: id };
    const [total, events] = await Promise.all([
      prisma.auditEvent.count({ where }),
      prisma.auditEvent.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const actorIds = [...new Set(events.map((event) => event.actorId))].filter(isUuid);
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { userId: { in: actorIds } },
          select: { userId: true, displayName: true, email: true },
        })
      : [];
    const actorMap = new Map(actors.map((actor) => [actor.userId, actor]));

    res.status(200).json({
      items: events.map((event) => ({
        id: event.auditEventId,
        action: event.action,
        actorId: event.actorId,
        actorName: actorMap.get(event.actorId)?.displayName ?? actorMap.get(event.actorId)?.email ?? null,
        payload: event.payload,
        createdAt: event.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    });
  } catch (error) {
    logger.error("Get User Audit Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not fetch user audit events");
  }
};

/* ─── Verification ────────────────────────────────────────────────────── */

type VerifiableUser = {
  idCardImageUrl?: string | null;
  bankBookImageUrl?: string | null;
  settings?: unknown;
  idType?: string | null;
  teachingLocation?: string | null;
  passportNumberEnc?: string | null;
  passportNationality?: string | null;
  passportExpiresOn?: Date | null;
  workPermitImageUrl?: string | null;
  workPermitExpiresOn?: Date | null;
};

/** True when the data behind a verification field is actually on file. */
export function hasSubmittedData(field: VerificationField, user: VerifiableUser) {
  const settings = asSettings(user.settings);
  switch (field) {
    case "idCard":
      return Boolean(user.idCardImageUrl);
    case "bankBook":
      return Boolean(settings.bankAccountNumber);
    case "address":
      return Boolean(settings.address);
    case "taxInfo":
      if (user.idType === "PASSPORT") {
        return Boolean(settings.taxName && user.passportNumberEnc && user.passportNationality && user.passportExpiresOn);
      }
      return Boolean(settings.taxName && settings.nationalId);
    case "workPermit":
      return Boolean(user.workPermitImageUrl && user.workPermitExpiresOn);
  }
}

/** Overall status; only the fields this tutor needs (work permit or not) count. */
export function computeVerificationStatus(
  verification: Record<string, { status?: string } | undefined>,
  user: TutorIdentityState = {},
) {
  return computeTutorVerificationStatus(verification, user);
}

export type VerificationPlan =
  | { ok: true; targets: VerificationField[] }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

/**
 * Which fields a verify request acts on. Only fields the tutor submitted and
 * that are still PENDING can be approved or rejected; "ALL" means "every
 * PENDING field" (never fields that were not submitted). `fields` (what the
 * admin saw in the confirm dialog) must match the PENDING set exactly so a
 * stale screen cannot approve something new.
 */
export function planVerification(input: {
  field?: unknown;
  fields?: unknown;
  status: "VERIFIED" | "REJECTED";
  user: VerifiableUser;
  asOf?: Date;
}): VerificationPlan {
  const verification = asSettings(input.user.settings).verification || {};
  const pending = VERIFICATION_FIELDS.filter((field) => verification[field]?.status === "PENDING");

  let targets: VerificationField[];
  if (typeof input.field === "string" && (VERIFICATION_FIELDS as readonly string[]).includes(input.field)) {
    targets = [input.field as VerificationField];
  } else if (input.field === undefined || input.field === "ALL") {
    if (pending.length === 0) {
      return { ok: false, status: 409, code: "NO_PENDING_VERIFICATION", message: "No submitted fields are waiting for review" };
    }
    if (Array.isArray(input.fields)) {
      const expected = [...new Set(input.fields.filter((f): f is string => typeof f === "string"))].sort();
      if (expected.join(",") !== [...pending].sort().join(",")) {
        return {
          ok: false,
          status: 409,
          code: "VERIFICATION_CHANGED",
          message: "The submitted fields changed since the page was loaded",
          details: { pending },
        };
      }
    }
    targets = pending;
  } else {
    return { ok: false, status: 400, code: "INVALID_VERIFICATION_FIELD", message: "Unknown verification field" };
  }

  const notPending = targets.filter((field) => verification[field]?.status !== "PENDING");
  if (notPending.length > 0) {
    return {
      ok: false,
      status: 409,
      code: "VERIFICATION_NOT_SUBMITTED",
      message: "Only submitted fields waiting for review can be approved or rejected",
      details: { fields: notPending },
    };
  }
  if (input.status === "VERIFIED") {
    const missing = targets.filter((field) => !hasSubmittedData(field, input.user));
    if (missing.length > 0) {
      return {
        ok: false,
        status: 409,
        code: "VERIFICATION_DATA_MISSING",
        message: "The document or data for this field is missing",
        details: { fields: missing },
      };
    }
    // An expired passport or work permit cannot be approved.
    const asOf = input.asOf ?? new Date();
    const expired = targets.filter(
      (field) =>
        (field === "taxInfo" && input.user.idType === "PASSPORT" && isExpired(input.user.passportExpiresOn, asOf)) ||
        (field === "workPermit" && isExpired(input.user.workPermitExpiresOn, asOf)),
    );
    if (expired.length > 0) {
      return {
        ok: false,
        status: 409,
        code: "VERIFICATION_DOCUMENT_EXPIRED",
        message: "The passport or work permit has expired",
        details: { fields: expired },
      };
    }
    // The payout account name must match the ID. For passport holders the
    // name on the passport (taxName) must be on file before the bank account
    // can be approved; the Thai ID flow keeps its existing order.
    if (
      targets.includes("bankBook") &&
      input.user.idType === "PASSPORT" &&
      !asSettings(input.user.settings).taxName
    ) {
      return {
        ok: false,
        status: 409,
        code: "BANK_NAME_ID_MISSING",
        message: "The name on the ID must be on file before the bank account can be approved",
        details: { fields: ["bankBook"] },
      };
    }
  }
  return { ok: true, targets };
}

export const verifyUser = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status, comment, field, fields, fieldComments } = req.body ?? {};
  const actorId = req.user?.userId || "SYSTEM";

  if (req.user?.role !== "ADMIN") {
    // Checkers only get masked PII and no documents, so they cannot review.
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }
  if (status !== "VERIFIED" && status !== "REJECTED") {
    return sendError(res, 400, "INVALID_STATUS", "Invalid status");
  }
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");

  const globalComment = cleanReason(comment);
  const commentsByField: Record<string, unknown> =
    fieldComments && typeof fieldComments === "object" ? fieldComments : {};
  const getCommentForField = (fieldName: string) => {
    const fieldComment = cleanReason(commentsByField[fieldName]);
    return fieldComment || globalComment;
  };

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      select: {
        role: true,
        settings: true,
        displayName: true,
        email: true,
        idCardImageUrl: true,
        bankBookImageUrl: true,
        payoutIdentityVersion: true,
        verificationStatus: true,
        idType: true,
        teachingLocation: true,
        passportNumberEnc: true,
        passportNationality: true,
        passportExpiresOn: true,
        workPermitImageUrl: true,
        workPermitExpiresOn: true,
      },
    });

    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    if (isAnonymized(user.settings)) {
      return sendError(res, 409, "USER_ANONYMIZED", "This account has been anonymized");
    }

    const plan = planVerification({ field, fields, status, user });
    if (!plan.ok) return sendError(res, plan.status, plan.code, plan.message, plan.details);
    const targets = plan.targets;

    if (status === "REJECTED") {
      const missingReason = targets.filter((fieldName) => getCommentForField(fieldName).length < 3);
      if (missingReason.length > 0) {
        return sendError(res, 400, "REJECT_REASON_REQUIRED", "Reject reason is required", { fields: missingReason });
      }
    }

    const currentSettings = asSettings(user.settings);
    const verification = { ...(currentSettings.verification || {}) };
    const now = new Date().toISOString();
    const previous: Record<string, string | null> = {};

    for (const target of targets) {
      previous[target] = verification[target]?.status ?? null;
      verification[target] = {
        ...verification[target],
        status,
        comment: status === "REJECTED" ? getCommentForField(target) : "",
        updatedAt: verification[target]?.updatedAt ?? now,
        reviewedAt: now,
        reviewedBy: actorId,
      };
    }

    const nextStatus = computeVerificationStatus(verification, user);
    const nextSettings = { ...currentSettings, verification };
    const rejectionSummary =
      status === "REJECTED" ? targets.map((target) => getCommentForField(target)).join(" / ") : null;

    // Optimistic concurrency: the tutor re-submitting documents bumps
    // payoutIdentityVersion, so a stale review cannot overwrite it. The audit
    // row is written in the same transaction (both or neither).
    const applied = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { userId: id, payoutIdentityVersion: user.payoutIdentityVersion },
        data: {
          settings: nextSettings,
          payoutIdentityVersion: { increment: 1 },
          verificationStatus: nextStatus,
          verificationComment:
            nextStatus === "VERIFIED" ? null : rejectionSummary ?? (globalComment || null),
        },
      });
      if (updated.count === 0) return false;
      await tx.auditEvent.create({
        data: buildAuditEventData({
          actorId,
          action: AUDIT_ACTIONS.USER_VERIFY,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: {
            status,
            fields: targets,
            previous,
            scope: field === undefined || field === "ALL" ? "ALL_PENDING" : "FIELD",
            reasons:
              status === "REJECTED"
                ? Object.fromEntries(targets.map((target) => [target, getCommentForField(target)]))
                : undefined,
            fromStatus: user.verificationStatus,
            toStatus: nextStatus,
          },
        }),
      });
      return true;
    });

    if (!applied) {
      return sendError(res, 409, "VERIFICATION_CHANGED", "The tutor changed their documents while you were reviewing. Reload and review again.");
    }

    // Auto-create the Omise recipient when the bank book was just verified.
    let omiseRecipientId: string | null = null;
    if (status === "VERIFIED" && targets.includes("bankBook") && isOmiseConfigured()) {
      const accountNumber = currentSettings.bankAccountNumber as string | undefined;
      const bankBrand = currentSettings.bankBrand as string | undefined;
      const existingRecipientId = currentSettings.omiseRecipientId as string | undefined;

      if (accountNumber && bankBrand && !existingRecipientId) {
        try {
          const recipient = await createOmiseRecipient({
            name: user.displayName || `Tutor ${id}`,
            email: user.email || undefined,
            bankAccountBrand: bankBrand,
            bankAccountNumber: accountNumber,
            // Account name must match the ID: the name on the ID when on file.
            bankAccountName: currentSettings.taxName || user.displayName || `Tutor ${id}`,
          });
          omiseRecipientId = recipient.id;

          await prisma.$transaction([
            prisma.user.update({
              where: { userId: id },
              data: {
                settings: { ...nextSettings, omiseRecipientId: recipient.id },
                payoutIdentityVersion: { increment: 1 },
              },
            }),
            prisma.auditEvent.create({
              data: buildAuditEventData({
                actorId,
                action: AUDIT_ACTIONS.USER_OMISE_RECIPIENT_UPDATE,
                entityType: AUDIT_ENTITY.USER,
                entityId: id,
                payload: { from: null, to: recipient.id, source: "AUTO_ON_BANKBOOK_VERIFY" },
              }),
            }),
          ]);
          logger.info(`[verifyUser] Created Omise recipient ${recipient.id} for tutor ${id}`);
        } catch (omiseErrorRaw) {
          const omiseError = omiseErrorRaw as Error;
          // Non-fatal: the admin can set the recipient ID manually.
          logger.error(`[verifyUser] Failed to auto-create Omise recipient for ${id}:`, omiseError.message);
        }
      }
    }

    res.status(200).json({
      success: true,
      message: `User ${id} ${targets.join(", ")} verification status updated to ${status}`,
      fields: targets,
      verificationStatus: nextStatus,
      verificationDetails: verification,
      omiseRecipientId,
    });
  } catch (error) {
    logger.error("Verify User Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not update verification status");
  }
};

/* ─── Suspend / reactivate ────────────────────────────────────────────── */

export const suspendUser = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const body = req.body ?? {};
  // Explicit target state makes retries idempotent; no body = legacy toggle.
  const desired = typeof body.isActive === "boolean" ? body.isActive : undefined;
  const reason = cleanReason(body.reason);

  if (id === req.user.userId) {
    return sendError(res, 409, "CANNOT_CHANGE_SELF", "You cannot suspend your own account");
  }

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      select: { isActive: true, role: true, settings: true, displayName: true },
    });
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    if (STAFF_ROLES.includes(user.role)) {
      return sendError(res, 409, "STAFF_ACCOUNT", "Manage staff accounts from the roles page");
    }
    const nextActive = desired ?? !user.isActive;
    if (nextActive && accountStatusOf(user) === "ANONYMIZED") {
      return sendError(res, 409, "USER_ANONYMIZED", "An anonymized account cannot be reactivated");
    }
    if (nextActive === user.isActive) {
      return res.status(200).json({ success: true, isActive: user.isActive, unchanged: true });
    }

    const [updated] = await prisma.$transaction([
      prisma.user.update({
        where: { userId: id },
        data: { isActive: nextActive, payoutIdentityVersion: { increment: 1 } },
        select: { userId: true, isActive: true },
      }),
      // The auth middleware reads isActive on every request, so this takes
      // effect immediately even when the existing JWT is still valid.
      prisma.auditEvent.create({
        data: buildAuditEventData({
          actorId: req.user.userId,
          action: nextActive ? AUDIT_ACTIONS.USER_UNSUSPEND : AUDIT_ACTIONS.USER_SUSPEND,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: { isActive: nextActive, reason: reason || undefined },
        }),
      }),
    ]);

    return res.status(200).json({
      success: true,
      isActive: updated.isActive,
      message: `User has been ${updated.isActive ? "unsuspended" : "suspended"}`,
    });
  } catch (error) {
    logger.error("Suspend User Error:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not update user status");
  }
};

/* ─── Omise recipient ─────────────────────────────────────────────────── */

export const updateOmiseRecipient = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }

  const { id } = req.params;
  const { omiseRecipientId } = req.body ?? {};
  const reason = cleanReason(req.body?.reason);

  if (typeof omiseRecipientId !== "string") {
    return sendError(res, 400, "BAD_REQUEST", "omiseRecipientId must be a string");
  }

  const trimmed = omiseRecipientId.trim();
  if (trimmed && !/^recp_[A-Za-z0-9_]+$/.test(trimmed)) {
    return sendError(res, 400, "INVALID_OMISE_RECIPIENT", "Invalid Omise recipient ID format (must start with recp_)");
  }

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      select: { settings: true, role: true },
    });
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    if (user.role !== "TUTOR") return sendError(res, 400, "NOT_A_TUTOR", "User is not a TUTOR");
    if (isAnonymized(user.settings)) {
      return sendError(res, 409, "USER_ANONYMIZED", "This account has been anonymized");
    }

    const currentSettings = asSettings(user.settings);
    const previousId = (currentSettings.omiseRecipientId as string | undefined) ?? null;
    if ((previousId ?? "") === trimmed) {
      return res.status(200).json({ message: "Omise recipient ID unchanged", omiseRecipientId: previousId, unchanged: true });
    }
    const updatedSettings = { ...currentSettings };
    if (trimmed) {
      updatedSettings.omiseRecipientId = trimmed;
    } else {
      delete updatedSettings.omiseRecipientId;
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { userId: id },
        data: {
          settings: updatedSettings,
          payoutIdentityVersion: { increment: 1 },
        },
      }),
      prisma.auditEvent.create({
        data: buildAuditEventData({
          actorId: req.user.userId,
          action: AUDIT_ACTIONS.USER_OMISE_RECIPIENT_UPDATE,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: { from: previousId, to: trimmed || null, reason: reason || undefined },
        }),
      }),
    ]);

    return res.status(200).json({
      message: "Omise recipient ID updated",
      omiseRecipientId: trimmed || null,
    });
  } catch (error) {
    logger.error("Update Omise Recipient Error:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not update Omise recipient ID");
  }
};

/* ─── Tax residency ───────────────────────────────────────────────────── */

/**
 * ADMIN sets a tutor's tax residency. RESIDENT: 3% withholding with 50 ทวิ;
 * NON_RESIDENT: 15% reported on PND.54. Bumps payoutIdentityVersion so an
 * open settlement run calculated at the old rate cannot be approved as-is.
 */
export const updateTaxResidency = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const { taxResidency } = req.body ?? {};
  const reason = cleanReason(req.body?.reason);
  if (!isTaxResidency(taxResidency)) {
    return sendError(res, 400, "INVALID_TAX_RESIDENCY", "taxResidency must be RESIDENT or NON_RESIDENT");
  }
  if (reason.length < 3) {
    return sendError(res, 400, "REASON_REQUIRED", "A reason is required");
  }

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      select: { role: true, settings: true, taxResidency: true },
    });
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    if (user.role !== "TUTOR") return sendError(res, 400, "NOT_A_TUTOR", "User is not a TUTOR");
    if (isAnonymized(user.settings)) {
      return sendError(res, 409, "USER_ANONYMIZED", "This account has been anonymized");
    }
    if (user.taxResidency === taxResidency) {
      return res.status(200).json({ taxResidency, unchanged: true });
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { userId: id },
        data: { taxResidency, payoutIdentityVersion: { increment: 1 } },
      }),
      prisma.auditEvent.create({
        data: buildAuditEventData({
          actorId: req.user.userId,
          action: AUDIT_ACTIONS.USER_TAX_RESIDENCY_UPDATE,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: { from: user.taxResidency, to: taxResidency, reason },
        }),
      }),
    ]);

    return res.status(200).json({ taxResidency });
  } catch (error) {
    logger.error("Update Tax Residency Error:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not update tax residency");
  }
};

/* ─── Anonymize (PDPA right to erasure) ───────────────────────────────── */

/**
 * The settings object after erasure: every PII key, the verification
 * comments (free text) and the Omise recipient pointer are dropped; only the
 * erasure marker remains. Returns the list of removed keys for the audit log
 * (names only, never values).
 */
export function scrubSettings(settingsValue: unknown, marker: { anonymizedAt: string; anonymizedBy: string }) {
  const settings = asSettings(settingsValue);
  const removed = Object.keys(settings).filter(
    (key) => key !== "anonymizedAt" && key !== "anonymizedBy" && settings[key] !== undefined && settings[key] !== null,
  );
  const next: Settings = {
    anonymizedAt: settings.anonymizedAt ?? marker.anonymizedAt,
    anonymizedBy: settings.anonymizedBy ?? marker.anonymizedBy,
  };
  return { settings: next, removed };
}

export const anonymizeUser = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }

  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
  const reason = cleanReason(req.body?.reason);
  if (id === req.user.userId) {
    return sendError(res, 409, "CANNOT_CHANGE_SELF", "You cannot anonymize your own account");
  }

  try {
    const user = await prisma.user.findUnique({
      where: { userId: id },
      select: {
        role: true,
        settings: true,
        displayName: true,
        email: true,
        phoneNumber: true,
        profilePictureUrl: true,
        dateOfBirth: true,
        idCardImageUrl: true,
        bankBookImageUrl: true,
        verificationComment: true,
        isActive: true,
        passportNumberEnc: true,
        workPermitImageUrl: true,
      },
    });
    if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
    if (STAFF_ROLES.includes(user.role)) {
      return sendError(res, 409, "STAFF_ACCOUNT", "Revoke the staff role before anonymizing this account");
    }

    // Money still owed to / being reviewed for this tutor needs the payout
    // identity; erase only after every payout is final.
    if (user.role === "TUTOR") {
      const openPayouts = await prisma.payoutLine.count({
        where: {
          tutorUserId: id,
          netPayoutMinor: { gt: 0 },
          OR: [
            { settlementRun: { status: { in: OPEN_RUN_STATUSES } } },
            {
              settlementRun: { status: "APPROVED" },
              OR: [
                { payoutDocument: { is: null } },
                { payoutDocument: { transferStatus: { notIn: ["PAID"] } } },
              ],
            },
          ],
        },
      });
      if (openPayouts > 0) {
        return sendError(
          res,
          409,
          "USER_HAS_OPEN_PAYOUTS",
          "This tutor has payouts that are not settled yet",
          { openPayouts },
        );
      }
    }

    const alreadyAnonymized = isAnonymized(user.settings);
    const now = new Date().toISOString();
    const scrubbed = scrubSettings(user.settings, { anonymizedAt: now, anonymizedBy: req.user.userId });
    const scrubbedColumns = (
      [
        ["displayName", user.displayName && user.displayName !== ANONYMIZED_DISPLAY_NAME],
        ["email", user.email],
        ["phoneNumber", user.phoneNumber],
        ["profilePictureUrl", user.profilePictureUrl],
        ["dateOfBirth", user.dateOfBirth],
        ["idCardImageUrl", user.idCardImageUrl],
        ["bankBookImageUrl", user.bankBookImageUrl],
        ["verificationComment", user.verificationComment],
        ["passportNumberEnc", user.passportNumberEnc],
        ["workPermitImageUrl", user.workPermitImageUrl],
      ] as const
    )
      .filter(([, value]) => Boolean(value))
      .map(([key]) => key);

    const [oauthCount, guardianCount, snapshotCount] = await Promise.all([
      prisma.oAuthIdentity.count({ where: { userId: id } }),
      prisma.guardianConsent.count({ where: { studentUserId: id, NOT: { guardianName: REDACTED } } }),
      prisma.payoutLine.count({ where: { tutorUserId: id, recipientSnapshot: { not: null } } }),
    ]);

    const nothingLeft =
      alreadyAnonymized &&
      scrubbed.removed.length === 0 &&
      scrubbedColumns.length === 0 &&
      oauthCount === 0 &&
      guardianCount === 0 &&
      snapshotCount === 0 &&
      !user.isActive;
    if (nothingLeft) {
      return res.status(200).json({ success: true, alreadyAnonymized: true, message: `User ${id} is already anonymized` });
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { userId: id },
        data: {
          displayName: ANONYMIZED_DISPLAY_NAME,
          email: null,
          phoneNumber: null,
          profilePictureUrl: null,
          dateOfBirth: null,
          idCardImageUrl: null,
          bankBookImageUrl: null,
          verificationComment: null,
          verificationStatus: "UNVERIFIED",
          tutorApprovalComment: null,
          tutorApplication: Prisma.DbNull,
          passportNumberEnc: null,
          passportNumberLast4: null,
          passportNationality: null,
          passportExpiresOn: null,
          workPermitImageUrl: null,
          workPermitExpiresOn: null,
          settings: scrubbed.settings,
          isActive: false,
          // Invalidates any settlement review that still references this payout identity.
          payoutIdentityVersion: { increment: 1 },
        },
      }),
      // Social logins would otherwise let the person sign back into the erased account.
      prisma.oAuthIdentity.deleteMany({ where: { userId: id } }),
      prisma.guardianConsent.updateMany({
        where: { studentUserId: id },
        data: { guardianName: REDACTED },
      }),
      // Payout history keeps amounts, tax and transfer status; only the pointer
      // to the bank recipient (personal data held at Omise) is dropped.
      prisma.payoutLine.updateMany({
        where: { tutorUserId: id, recipientSnapshot: { not: null } },
        data: { recipientSnapshot: null },
      }),
      prisma.auditEvent.create({
        data: buildAuditEventData({
          actorId: req.user.userId,
          action: AUDIT_ACTIONS.USER_ANONYMIZE,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: {
            reason: reason || undefined,
            repeat: alreadyAnonymized || undefined,
            scrubbedColumns,
            scrubbedSettingsKeys: scrubbed.removed,
            oauthIdentitiesRemoved: oauthCount,
            guardianNamesRedacted: guardianCount,
            payoutSnapshotsCleared: snapshotCount,
          },
        }),
      }),
    ]);

    res.status(200).json({
      success: true,
      alreadyAnonymized,
      message: `User ${id} has been anonymized`,
      scrubbed: {
        columns: scrubbedColumns,
        settingsKeys: scrubbed.removed,
        oauthIdentities: oauthCount,
        guardianNames: guardianCount,
        payoutSnapshots: snapshotCount,
      },
    });
  } catch (error) {
    logger.error("Anonymize User Error:", error);
    sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not anonymize user");
  }
};

function formatTutorApplicationForRole(raw: unknown, isAdmin: boolean) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const app = raw as Record<string, unknown>;
  const fullName = typeof app.fullName === "string" ? app.fullName : null;
  const phoneNumber = typeof app.phoneNumber === "string" ? app.phoneNumber : null;
  const lineId = typeof app.lineId === "string" ? app.lineId : null;
  const teachingExperience = typeof app.teachingExperience === "string" ? app.teachingExperience : null;
  const qualifications = typeof app.qualifications === "string" ? app.qualifications : null;
  const submittedAt = typeof app.submittedAt === "string" ? app.submittedAt : null;

  return {
    fullName,
    phoneNumber: isAdmin ? phoneNumber : maskTail(phoneNumber, 3),
    lineId: isAdmin ? lineId : null,
    teachingExperience,
    qualifications,
    submittedAt,
  };
}

/**
 * Admin approves or rejects a tutor's initial teaching application.
 * Separate from payout KYC (`verifyUser`): an approved tutor may teach
 * immediately, while payouts still require `verificationStatus === "VERIFIED"`.
 */
export const reviewTutorApproval = async (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.role !== "ADMIN") {
    return sendError(res, 403, "FORBIDDEN", "Requires Admin privileges");
  }
  const { id } = req.params;
  if (!isUuid(id)) return sendError(res, 404, "USER_NOT_FOUND", "User not found");

  const decision = typeof req.body?.decision === "string" ? req.body.decision.toUpperCase() : "";
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return sendError(res, 400, "INVALID_DECISION", "decision must be APPROVED or REJECTED");
  }
  const reason = cleanReason(req.body?.reason);
  if (decision === "REJECTED" && reason.length < 5) {
    return sendError(res, 400, "REJECT_REASON_REQUIRED", "Reject reason must be at least 5 characters");
  }

  try {
    const actorId = req.user.userId;
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { userId: id },
        select: {
          userId: true,
          role: true,
          isActive: true,
          settings: true,
          tutorApprovalStatus: true,
        },
      });
      if (!user) return { error: { status: 404, code: "USER_NOT_FOUND", message: "User not found" } } as const;
      if (isAnonymized(user.settings)) {
        return { error: { status: 409, code: "USER_ANONYMIZED", message: "This account has been anonymized" } } as const;
      }
      if (user.role !== "TUTOR") {
        return { error: { status: 400, code: "NOT_A_TUTOR", message: "Only tutor accounts can be approved for teaching" } } as const;
      }
      if (!user.isActive) {
        return { error: { status: 409, code: "USER_SUSPENDED", message: "Suspended accounts cannot be approved" } } as const;
      }

      const approvedAt = decision === "APPROVED" ? new Date() : null;
      const saved = await tx.user.update({
        where: { userId: id },
        data: {
          tutorApprovalStatus: decision,
          tutorApprovedAt: approvedAt,
          tutorApprovedBy: actorId,
          tutorApprovalComment: reason || null,
        },
        select: {
          userId: true,
          tutorApprovalStatus: true,
          tutorApprovedAt: true,
          tutorApprovalComment: true,
        },
      });

      await tx.auditEvent.create({
        data: buildAuditEventData({
          actorId,
          action: decision === "APPROVED" ? AUDIT_ACTIONS.TUTOR_APPROVAL_APPROVE : AUDIT_ACTIONS.TUTOR_APPROVAL_REJECT,
          entityType: AUDIT_ENTITY.USER,
          entityId: id,
          payload: {
            previousStatus: user.tutorApprovalStatus,
            newStatus: decision,
            reason: reason || undefined,
          },
        }),
      });

      return { saved } as const;
    });

    if ("error" in updated && updated.error) {
      return sendError(res, updated.error.status, updated.error.code, updated.error.message);
    }

    return res.status(200).json({
      id: updated.saved.userId,
      tutorApprovalStatus: updated.saved.tutorApprovalStatus,
      tutorApprovedAt: updated.saved.tutorApprovedAt?.toISOString() ?? null,
      tutorApprovalComment: updated.saved.tutorApprovalComment ?? null,
    });
  } catch (error) {
    logger.error("Review Tutor Approval Error:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "Could not update tutor approval status");
  }
};
