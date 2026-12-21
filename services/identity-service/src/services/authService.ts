import { prisma } from "@tutor-advantage/database";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import {
  CONSENT_STATUS_GRANTED,
  GUARDIAN_CONSENT_TYPE,
  getJwtSecret,
  requiresGuardianConsent,
} from "@tutor-advantage/shared-config";
import { isStaffRole } from "../controllers/roleController";

export interface AuthResult {
  sessionToken: string;
  roleUpgraded: boolean;
  user: {
    id: string;
    name: string;
    role: string;
    dateOfBirth: string | null;
    requiresGuardian: boolean;
  };
}

export async function processOAuthLogin(
  provider: string,
  providerSubject: string,
  email: string | undefined,
  name: string,
  picture: string = "",
  sponsorTutorId?: string | null,
  verifiedPhoneNumber?: string,
  emailVerified?: boolean,
  signupIntent?: "tutor",
): Promise<AuthResult> {
  // Tutor registration is open through verified Google login. Other login
  // flows keep their existing role; clients cannot request arbitrary roles.
  if (signupIntent === "tutor" && (provider !== "google" || !email || emailVerified !== true)) {
    throw new Error("EMAIL_NOT_VERIFIED");
  }
  return processLogin(
    provider,
    providerSubject,
    email,
    name,
    picture,
    sponsorTutorId,
    verifiedPhoneNumber,
    emailVerified,
    signupIntent === "tutor" ? "TUTOR" : "STUDENT",
  );
}

/**
 * Development-only login entry point. Production OAuth never accepts an arbitrary role;
 * this separate function keeps the local tutor fixture available without
 * exposing that capability through the public callback.
 */
export async function processDevLogin(
  providerSubject: string,
  email: string,
  name: string,
  role: "STUDENT" | "TUTOR",
): Promise<AuthResult> {
  return processLogin(
    "dev",
    providerSubject,
    email,
    name,
    "",
    null,
    undefined,
    undefined,
    role,
  );
}

async function processLogin(
  provider: string,
  providerSubject: string,
  email: string | undefined,
  name: string,
  picture: string,
  sponsorTutorId: string | null | undefined,
  verifiedPhoneNumber: string | undefined,
  emailVerified: boolean | undefined,
  requestedRole: "STUDENT" | "TUTOR",
): Promise<AuthResult> {
  let user;
  let roleUpgraded = false;
  const normalizedEmail = (email && email.trim() !== "") ? email.trim() : null;
  // Only LINE's verified profile may supply a phone number. No other caller
  // can use an arbitrary phone number to discover or attach to an account.
  const normalizedPhone =
    provider === "line" && verifiedPhoneNumber && verifiedPhoneNumber.trim() !== ""
      ? verifiedPhoneNumber.trim()
      : null;
  const invitedSponsorId =
    provider !== "line" && sponsorTutorId
      ? await resolveActiveTutorSponsorId(sponsorTutorId)
      : null;

  // 1. Check if OAuth Identity already exists
  const existingIdentity = await prisma.oAuthIdentity.findUnique({
    where: {
      provider_providerSubject: {
        provider,
        providerSubject,
      },
    },
    include: {
      user: true,
    },
  });

  if (existingIdentity) {
    user = existingIdentity.user;
    assertTutorRegistrationAllowed(user, provider, requestedRole);

    const updateData: Record<string, unknown> = {};
    if (picture && !user.profilePictureUrl) updateData.profilePictureUrl = picture;
    if (normalizedPhone && !user.phoneNumber) updateData.phoneNumber = normalizedPhone;
    if (requestedRole === "TUTOR" && user.role !== "TUTOR") {
      updateData.role = "TUTOR";
      updateData.tutorApprovalStatus = provider === "dev" ? "APPROVED" : "PENDING";
      updateData.tutorApprovedAt = provider === "dev" ? new Date() : null;
      updateData.tutorApprovedBy = null;
      updateData.tutorApprovalComment = null;
      roleUpgraded = true;
    }
    if (name && (user.displayName?.toLowerCase() === user.email?.toLowerCase() || !user.displayName)) {
      updateData.displayName = name;
    }
    if (Object.keys(updateData).length > 0) {
      user = await prisma.user.update({ where: { userId: user.userId }, data: updateData });
    }
  } else {
    // 2. If no identity, check if user exists by email, fallback to checking phone number
    if (normalizedEmail) {
      user = await findUserByEmail(normalizedEmail, emailVerified);
    } else if (normalizedPhone) {
      user = await prisma.user.findFirst({
        where: { phoneNumber: normalizedPhone },
      });
    }

    // 3. If still no user, create a new one.
    if (!user) {
      // Create user and link identity in one transaction
      user = await prisma.user.create({
        data: {
          role: requestedRole,
          ...(requestedRole === "TUTOR" && provider === "dev"
            ? { tutorApprovalStatus: "APPROVED", tutorApprovedAt: new Date() }
            : {}),
          displayName: name,
          email: normalizedEmail,
          phoneNumber: normalizedPhone,
          profilePictureUrl: picture || null,
          sponsorTutorId: null,
          sponsorLockedAt: null,
          oauthIdentities: {
            create: {
              provider,
              providerSubject,
            },
          },
        },
      });
    } else {
      assertTutorRegistrationAllowed(user, provider, requestedRole);
      // User exists by email/phone, but new provider linkage.
      // An unverified Google address proves nothing about who owns the
      // mailbox, so it must not claim an existing (e.g. pre-provisioned) account.
      if (provider === "google" && emailVerified === false) {
        throw new Error("EMAIL_NOT_VERIFIED");
      }
      // Staff sign in through the admin console only. A matching email or
      // phone must never hand a student/tutor login an admin or finance account.
      if (isStaffRole(user.role)) {
        throw new Error("STAFF_ACCOUNT_LINK_FORBIDDEN");
      }

      // Optionally update picture, phone number, or displayName if they were placeholder/missing
      const updateData: Record<string, unknown> = {};
      if (requestedRole === "TUTOR" && user.role === "STUDENT") {
        updateData.role = "TUTOR";
        updateData.tutorApprovalStatus = provider === "dev" ? "APPROVED" : "PENDING";
        updateData.tutorApprovedAt = provider === "dev" ? new Date() : null;
        updateData.tutorApprovedBy = null;
        updateData.tutorApprovalComment = null;
        roleUpgraded = true;
      }
      if (picture && !user.profilePictureUrl) {
        updateData.profilePictureUrl = picture;
      }
      if (normalizedPhone && !user.phoneNumber) {
        updateData.phoneNumber = normalizedPhone;
      }
      if (name && (user.displayName?.toLowerCase() === user.email?.toLowerCase() || !user.displayName)) {
        updateData.displayName = name;
      }

      if (Object.keys(updateData).length > 0) {
        user = await prisma.user.update({
          where: { userId: user.userId },
          data: updateData,
        });
      }

      await prisma.oAuthIdentity.create({
        data: {
          userId: user.userId,
          provider,
          providerSubject,
        },
      });
    }
  }

  if (
    provider !== "line" &&
    invitedSponsorId &&
    user.userId !== invitedSponsorId &&
    !user.sponsorTutorId &&
    !user.sponsorLockedAt
  ) {
    if (await wouldCreateSponsorCycle(user.userId, invitedSponsorId)) {
      throw new Error("SPONSOR_TREE_CYCLE");
    }

    user = await prisma.user.update({
      where: { userId: user.userId },
      data: {
        sponsorTutorId: invitedSponsorId,
        sponsorLockedAt: new Date(),
      },
    });
  }

  // Generate JWT token
  const sessionToken = jwt.sign(
    { userId: user.userId, role: user.role },
    getJwtSecret(),
    { expiresIn: "7d", jwtid: randomUUID() },
  );

  const existingConsent =
    user.role === "STUDENT" && user.dateOfBirth
      ? await prisma.userConsent.findFirst({
          where: {
            userId: user.userId,
            consentType: GUARDIAN_CONSENT_TYPE,
            status: CONSENT_STATUS_GRANTED,
          },
        })
      : null;

  return {
    sessionToken,
    roleUpgraded,
    user: {
      id: user.userId,
      name: user.displayName || "",
      role: user.role,
      dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      requiresGuardian: requiresGuardianConsent(
        user.role,
        user.dateOfBirth,
        Boolean(existingConsent),
      ),
    },
  };
}

function assertTutorRegistrationAllowed(
  user: { role: string; isActive: boolean },
  provider: string,
  requestedRole: string,
) {
  if (provider === "dev" || requestedRole !== "TUTOR") return;
  if (user.isActive === false) throw new Error("ACCOUNT_SUSPENDED");
  if (user.role !== "STUDENT" && user.role !== "TUTOR") {
    throw new Error("ROLE_TRANSITION_NOT_ALLOWED");
  }
}

/**
 * Finds the account an OAuth login should link to by email. Admin
 * pre-provisioned accounts store the address lower-cased while Google may
 * report it with other casing, so a provider-verified address that misses
 * the exact match may also claim a not-yet-registered row (no OAuth
 * identity) that differs only in case. Rows another login already owns are
 * never merged this way.
 */
async function findUserByEmail(email: string, emailVerified: boolean | undefined) {
  const exactMatch = await prisma.user.findUnique({ where: { email } });
  if (exactMatch || emailVerified !== true) return exactMatch;

  // Prisma runs an insensitive `equals` as ILIKE on Postgres, where `_` and
  // `%` are wildcards, so compare again here and link only a single match.
  // Two rows differing only in case are ambiguous: fall back to creating a
  // new account, as before.
  const candidates = await prisma.user.findMany({
    where: {
      email: { equals: email, mode: "insensitive" },
      oauthIdentities: { none: {} },
    },
    take: 10,
  });
  const lowerCased = email.toLowerCase();
  const matches = candidates.filter((candidate) => candidate.email?.toLowerCase() === lowerCased);
  return matches.length === 1 ? matches[0] : null;
}

async function wouldCreateSponsorCycle(userId: string, sponsorTutorId: string) {
  const visited = new Set<string>();
  let currentId: string | null = sponsorTutorId;

  while (currentId) {
    if (currentId === userId) return true;
    if (visited.has(currentId)) {
      // The existing graph is already corrupt. Do not attach another edge to
      // that component and make the settlement failure larger.
      return true;
    }
    visited.add(currentId);

    const sponsor: { sponsorTutorId: string | null } | null = await prisma.user.findUnique({
      where: { userId: currentId },
      select: { sponsorTutorId: true },
    });
    currentId = sponsor?.sponsorTutorId ?? null;
  }

  return false;
}

async function resolveActiveTutorSponsorId(sponsorTutorId: string) {
  const sponsor = await prisma.user.findFirst({
    where: { userId: sponsorTutorId, role: "TUTOR", isActive: true },
    select: { userId: true },
  });

  return sponsor?.userId || null;
}
