import { logger } from "@tutor-advantage/shared-config";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { getStudentLearningHomeData, getTutorCockpitData } from "../services/learningHomeService";

function parseDateQuery(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function getStudentLearningHome(req: AuthenticatedRequest, res: Response) {
  res.set("Cache-Control", "no-store");
  const userId = req.user?.userId;
  if (!userId) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "User not identified",
        requestId: req.id,
      },
    });
  }
  if (req.user?.role !== "STUDENT") {
    return res.status(403).json({
      error: {
        code: "FORBIDDEN",
        message: "Student role required",
        requestId: req.id,
      },
    });
  }

  try {
    const classId = typeof req.query.classId === "string" ? req.query.classId : null;
    const cycleId = typeof req.query.cycleId === "string" ? req.query.cycleId : null;
    const historyFrom = parseDateQuery(req.query.historyFrom);
    const historyTo = parseDateQuery(req.query.historyTo);

    const payload = await getStudentLearningHomeData(userId, {
      classId,
      cycleId,
      historyFrom,
      historyTo,
    });
    return res.status(200).json(payload);
  } catch (err) {
    const error = err as Error;
    logger.error("Student Learning Home Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch learning home",
        requestId: req.id,
      },
    });
  }
}

export async function getTutorCockpit(req: AuthenticatedRequest, res: Response) {
  res.set("Cache-Control", "no-store");
  const userId = req.user?.userId;
  if (!userId) {
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "User not identified",
        requestId: req.id,
      },
    });
  }
  if (req.user?.role !== "TUTOR" && req.user?.role !== "ADMIN") {
    return res.status(403).json({
      error: {
        code: "FORBIDDEN",
        message: "Tutor or admin role required",
        requestId: req.id,
      },
    });
  }

  try {
    const payload = await getTutorCockpitData(userId);
    return res.status(200).json(payload);
  } catch (err) {
    const error = err as Error;
    logger.error("Tutor Cockpit Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch tutor cockpit",
        requestId: req.id,
      },
    });
  }
}
