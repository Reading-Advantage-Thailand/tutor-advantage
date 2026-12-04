import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "@tutor-advantage/database";
import { createHash } from "node:crypto";
import { getJwtSecret, isTutorWebSession, sessionTokenFromHeaders } from "@tutor-advantage/shared-config";

export interface AuthenticatedRequest extends Request {
  id: string;
  tutorSession?: { digest: string; expiresAt: Date };
  user?: {
    userId: string;
    role: string;
  };
}

/** Reads credentials issued for the Tutor web apps. The lesson socket has its own audience. */
export function readTutorSession(req: Request) {
  const token = sessionTokenFromHeaders(req.headers);
  if (!token) return null;
  try {
    const claims = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (!isTutorWebSession(claims)) return null;
    return {
      userId: claims.userId,
      session: !("aud" in claims) && typeof claims.exp === "number" ? {
        digest: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(claims.exp * 1000),
      } : undefined,
    };
  } catch {
    return null;
  }
}

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const decoded = readTutorSession(req);
  if (!decoded) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Token expired or invalid",
        requestId: req.id,
      },
    });
  }

  let currentUser: { userId: string; role: string; isActive: boolean } | null;
  try {
    currentUser = await prisma.user.findUnique({
      where: { userId: decoded.userId },
      select: { userId: true, role: true, isActive: true },
    });
  } catch {
    return res.status(503).json({
      error: {
        code: "AUTHENTICATION_UNAVAILABLE",
        message: "Authentication service is temporarily unavailable",
        requestId: req.id,
      },
    });
  }

  if (!currentUser) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Token expired or invalid",
        requestId: req.id,
      },
    });
  }

  if (!currentUser.isActive) {
    return res.status(403).json({
      error: {
        code: "ACCOUNT_SUSPENDED",
        message: "This account is suspended",
        requestId: req.id,
      },
    });
  }

  // JWT role claims are stale after an admin changes a user's role. Always use
  // the current database role for authorization decisions.
  req.user = { userId: currentUser.userId, role: currentUser.role };
  req.tutorSession = decoded.session;
  return next();
}

export function requireRoles(...allowedRoles: string[]) {
  const allowed = new Set(allowedRoles);
  return function roleMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) {
    if (!req.user || !allowed.has(req.user.role)) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "You do not have permission to access this resource",
          requestId: req.id,
        },
      });
    }
    next();
  };
}
