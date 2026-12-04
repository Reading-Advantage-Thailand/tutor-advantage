import { randomBytes } from "node:crypto";
import path from "node:path";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenApiMiddleware, getJwtSecret, openApiValidationErrorHandler, requestIdMiddleware } from "@tutor-advantage/shared-config";
import { postStorytimeLogout, postStorytimeRedeem, storytimeServiceGuard } from "./storytimeController";
import { launchTarget } from "../services/storytime";

afterEach(() => vi.unstubAllEnvs());

function server() {
  const app = express();
  app.use(express.json(), requestIdMiddleware);
  app.use(createOpenApiMiddleware(path.resolve("packages/contracts/openapi/learning.v1.yaml")));
  app.post("/v1/internal/storytime/redeem", storytimeServiceGuard, postStorytimeRedeem);
  app.post("/v1/storytime/logout", postStorytimeLogout);
  app.use(openApiValidationErrorHandler);
  return app;
}

const endpoint = "/v1/internal/storytime/redeem";
const code = randomBytes(32).toString("base64url");

describe("Storytime service boundary", () => {
  it("reserves session revocation for explicit Tutor bearer credentials", async () => {
    const session = jwt.sign({ userId: "test-user" }, getJwtSecret(), { expiresIn: "7d" });
    const result = await request(server()).post("/v1/storytime/logout").set("Cookie", `student-session=${session}`);
    expect(result.status).toBe(401);
    expect(result.headers["cache-control"]).toBe("no-store");
  });

  it("disables integration by default, including for a caller with the service credential", async () => {
    vi.stubEnv("STORYTIME_INTEGRATION_ENABLED", "");
    vi.stubEnv("STORYTIME_SERVICE_SECRET", "test-only-service");
    const result = await request(server()).post(endpoint).auth("test-only-service", { type: "bearer" }).send({ code });
    expect(result.status).toBe(404);
    expect(result.headers["cache-control"]).toBe("no-store");
  });

  it("requires the dedicated credential even when the general internal key is present", async () => {
    vi.stubEnv("STORYTIME_INTEGRATION_ENABLED", "true");
    vi.stubEnv("STORYTIME_SERVICE_SECRET", "");
    vi.stubEnv("INTERNAL_API_KEY", "test-only-internal");
    const result = await request(server()).post(endpoint).auth("test-only-internal", { type: "bearer" }).send({ code });
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe("STORYTIME_UNAUTHORIZED");
  });

  it("rejects attempts to supply a role or a user in a redemption and malformed codes", async () => {
    vi.stubEnv("STORYTIME_INTEGRATION_ENABLED", "true");
    const app = server();
    for (const body of [{ code, userId: "other" }, { code, role: "tutor" }, { code: "short" }]) {
      expect((await request(app).post(endpoint).send(body)).status).toBe(400);
    }
  });
});

describe("Storytime launch targets", () => {
  it("allows the review hub, teaching days and released learner activities", () => {
    expect(launchTarget({ week: 8 })).toEqual({ week: 8, locale: "th" });
    expect(launchTarget({ week: 7, locale: "en", day: 5 })).toEqual({ week: 7, locale: "en", day: 5 });
    expect(launchTarget({ week: 1, part: "song" })).toMatchObject({ week: 1, part: "song" });
  });

  it("rejects direct unpublished day scripts or parts and out-of-unit targets", () => {
    for (const body of [{ week: 8, day: 1 }, { week: 8, part: "book" }, { week: 9 }, { week: 0 },
      { week: 1, part: "other" }, { week: 1, day: 6 }, { week: 1, locale: "other" }]) {
      expect(() => launchTarget(body)).toThrow("Invalid Storytime");
    }
  });
});
