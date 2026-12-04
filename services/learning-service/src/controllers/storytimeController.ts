import type { Response, NextFunction, RequestHandler } from "express";
import { isValidInternalKey } from "@tutor-advantage/shared-config";
import { authMiddleware, readTutorSession, type AuthenticatedRequest } from "../middlewares/authMiddleware";
import {
  completeStorytimePart, createStorytimeLaunch, dayNumber, launchTarget, markStorytimeTaught,
  redeemStorytimeLaunch, revokeStorytimeSession, storytimeAccess, StorytimeError, storytimeOverview, weekNumber,
} from "../services/storytime";

function fail(req: AuthenticatedRequest, res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ error: { code, message, requestId: req.id } });
}

export function storytimeEnabled(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  if (process.env.STORYTIME_INTEGRATION_ENABLED !== "true") {
    return fail(req, res, 404, "STORYTIME_UNAVAILABLE", "Storytime is unavailable.");
  }
  return next();
}

export function storytimeServiceAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.get("Authorization");
  const secret = process.env.STORYTIME_SERVICE_SECRET;
  if (!secret || !header?.startsWith("Bearer ") || !isValidInternalKey(header.slice(7), secret)) {
    return fail(req, res, 401, "STORYTIME_UNAUTHORIZED", "Service authentication required.");
  }
  return next();
}

function action(run: (req: AuthenticatedRequest) => Promise<unknown>): RequestHandler {
  return async (request, res, next) => {
    const req = request as AuthenticatedRequest;
    try {
      res.json(await run(req));
    } catch (error) {
      if (error instanceof StorytimeError) {
        fail(req, res, error.status, error.code, error.message);
      } else {
        next(error);
      }
    }
  };
}

export const storytimeUserGuard = [storytimeEnabled, authMiddleware];
export const storytimeServiceGuard = [storytimeEnabled, storytimeServiceAuth];
export const getStorytimeOverview = action(req => storytimeOverview(req.user!.userId, req.params.cycleId));
export const getStorytimeWeek = action(req =>
  storytimeOverview(req.user!.userId, req.params.cycleId, weekNumber(Number(req.params.week))));
export const putStorytimeDay = action(req =>
  markStorytimeTaught(req.user!.userId, req.params.cycleId, weekNumber(Number(req.params.week)), dayNumber(Number(req.params.day))));
export const postStorytimeLaunch = action(req =>
  createStorytimeLaunch(req.user!.userId, req.params.cycleId, launchTarget(req.body ?? {}), req.tutorSession));
export const postStorytimeLogout: RequestHandler = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  // Each frontend forwards its current session explicitly after a same-origin signout.
  const source = req.get("Authorization")?.startsWith("Bearer ") && readTutorSession(req)?.session;
  if (!source) {
    fail(req as AuthenticatedRequest, res, 401, "UNAUTHORIZED", "A valid Tutor session is required.");
    return;
  }
  try {
    await revokeStorytimeSession(source);
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
};
export const postStorytimeRedeem = action(req => redeemStorytimeLaunch(req.body.code));
export const postStorytimeAccess = action(req => storytimeAccess(req.body.grant));
export const postStorytimeComplete = action(req => completeStorytimePart(req.body.grant, req.body.week, req.body.part));
