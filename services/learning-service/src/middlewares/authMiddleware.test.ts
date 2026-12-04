import jwt from "jsonwebtoken";
import { getJwtSecret } from "@tutor-advantage/shared-config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authMiddleware,
  requireRoles,
  type AuthenticatedRequest,
} from "./authMiddleware";

const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

describe("learning authMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      userId: "user-1",
      role: "STUDENT",
      isActive: true,
    });
  });

  it("uses the active database role instead of the JWT role", async () => {
    const token = jwt.sign({ userId: "user-1", role: "STUDENT" }, getJwtSecret());
    const req = {
      id: "req-1",
      headers: { authorization: `Bearer ${token}` },
    } as AuthenticatedRequest;
    const res = response();
    const next = vi.fn();

    prisma.user.findUnique.mockResolvedValue({
      userId: "user-1",
      role: "TUTOR",
      isActive: true,
    });
    await authMiddleware(req, res as never, next);

    expect(req.user).toEqual({ userId: "user-1", role: "TUTOR" });
    expect(next).toHaveBeenCalledOnce();
  });

  it("accepts the HttpOnly session cookie used by same-origin proxies", async () => {
    const token = jwt.sign({ userId: "user-cookie", role: "STUDENT" }, getJwtSecret());
    const req = {
      id: "req-cookie",
      headers: { cookie: `student-session=${token}` },
    } as AuthenticatedRequest;
    const res = response();
    const next = vi.fn();

    prisma.user.findUnique.mockResolvedValue({
      userId: "user-cookie",
      role: "STUDENT",
      isActive: true,
    });
    await authMiddleware(req, res as never, next);

    expect(req.user).toMatchObject({ userId: "user-cookie", role: "STUDENT" });
    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects suspended students before enrollment routes run", async () => {
    const token = jwt.sign({ userId: "user-1", role: "STUDENT" }, getJwtSecret());
    const req = {
      id: "req-1",
      headers: { authorization: `Bearer ${token}` },
    } as AuthenticatedRequest;
    const res = response();
    const next = vi.fn();

    prisma.user.findUnique.mockResolvedValue({
      userId: "user-1",
      role: "STUDENT",
      isActive: false,
    });
    await authMiddleware(req, res as never, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({ code: "ACCOUNT_SUSPENDED" }),
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("accepts web sessions for REST and reserves lesson credentials for the socket", async () => {
    const oldWeb = jwt.sign({ userId: "user-1" }, getJwtSecret(), { expiresIn: "7d" });
    const req = { headers: { authorization: `Bearer ${oldWeb}` } } as AuthenticatedRequest;
    await authMiddleware(req, response() as never, vi.fn());
    expect(req.tutorSession?.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(req.tutorSession?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    const lessonToken = jwt.sign({ userId: "user-1", tokenType: "lesson-socket" }, getJwtSecret(), { audience: "lesson-socket", expiresIn: "5m" });
    const res = response();
    const next = vi.fn();
    await authMiddleware({ headers: { authorization: `Bearer ${lessonToken}` } } as AuthenticatedRequest, res as never, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

describe("requireRoles", () => {
  const tutorOnly = requireRoles("TUTOR");

  it("allows an authorized tutor", () => {
    const req = {
      id: "req-3",
      user: { userId: "tutor-1", role: "TUTOR" },
    } as AuthenticatedRequest;
    const res = response();
    const next = vi.fn();

    tutorOnly(req, res as never, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("rejects a student from a tutor-only route", () => {
    const req = {
      id: "req-4",
      user: { userId: "student-1", role: "STUDENT" },
    } as AuthenticatedRequest;
    const res = response();
    const next = vi.fn();

    tutorOnly(req, res as never, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});
