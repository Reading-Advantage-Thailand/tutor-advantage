import { describe, expect, it } from "vitest";
import {
  areDevRoutesEnabled,
  assertProductionSecurityConfig,
  getAllowedOrigins,
  getJwtSecret,
  isOriginAllowed,
  isTutorWebSession,
  trustProxySetting,
} from "./securityConfig";

describe("Tutor HTTP session purposes", () => {
  it("supports the student, tutor and admin-console sign-in formats", () => {
    expect(isTutorWebSession({ userId: "u", role: "STUDENT" })).toBe(true);
    for (const role of ["ADMIN", "FINANCE_CHECKER"]) {
      const admin = { userId: "u", role, iss: "admin-console", aud: "tutor-advantage-admin" };
      expect(isTutorWebSession(admin)).toBe(true);
      expect(isTutorWebSession({ ...admin, iss: "other-service" })).toBe(false);
    }
    expect(isTutorWebSession({ userId: "u", tokenType: "lesson-socket" })).toBe(false);
    expect(isTutorWebSession({ userId: "u", aud: "lesson-socket" })).toBe(false);
  });
});

describe("trust proxy setting", () => {
  it("trusts Cloud Run's single front-end hop unless told otherwise", () => {
    expect(trustProxySetting({ NODE_ENV: "production" })).toBe(1);
    expect(trustProxySetting({ TRUST_PROXY: "true" })).toBe(1);
    expect(trustProxySetting({ TRUST_PROXY: "2" })).toBe(2);
    expect(trustProxySetting({ TRUST_PROXY: "false" })).toBe(false);
    expect(trustProxySetting({ TRUST_PROXY: "loopback, 10.0.0.0/8" })).toBe("loopback, 10.0.0.0/8");
  });
});

describe("security configuration", () => {
  it("fails closed when production secrets or origins are missing", () => {
    expect(() => getJwtSecret({ NODE_ENV: "production" })).toThrow(
      "JWT_SECRET",
    );
    expect(() =>
      getJwtSecret({
        NODE_ENV: "production",
        JWT_SECRET: "short",
      }),
    ).toThrow("JWT_SECRET");
    expect(() =>
      getAllowedOrigins({ NODE_ENV: "production" }),
    ).toThrow("ALLOWED_ORIGINS");
    expect(() =>
      assertProductionSecurityConfig({
        NODE_ENV: "production",
        JWT_SECRET: "a-secure-production-secret-with-32-characters",
      }),
    ).toThrow("ALLOWED_ORIGINS");
    expect(() =>
      assertProductionSecurityConfig(
        {
          NODE_ENV: "production",
          JWT_SECRET: "a-secure-production-secret-with-32-characters",
          ALLOWED_ORIGINS: "https://app.example.com",
        },
        { requireOmiseWebhookSecret: true },
      ),
    ).toThrow("OMISE_WEBHOOK_SECRET");
  });

  it("enables dev routes only through an explicit non-production flag", () => {
    expect(areDevRoutesEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(
      areDevRoutesEnabled({
        NODE_ENV: "development",
        ENABLE_DEV_ROUTES: "true",
      }),
    ).toBe(true);
    expect(
      areDevRoutesEnabled({
        NODE_ENV: "production",
        ENABLE_DEV_ROUTES: "true",
      }),
    ).toBe(false);
  });

  it("does not allow arbitrary or ngrok origins by default", () => {
    const allowed = getAllowedOrigins({ NODE_ENV: "development" });
    expect(
      isOriginAllowed("https://attacker.example", allowed, {
        NODE_ENV: "development",
      }),
    ).toBe(false);
    expect(
      isOriginAllowed("https://demo.ngrok-free.app", allowed, {
        NODE_ENV: "development",
      }),
    ).toBe(false);
    expect(
      isOriginAllowed("https://demo.ngrok-free.app", allowed, {
        NODE_ENV: "development",
        ALLOW_NGROK_ORIGINS: "true",
      }),
    ).toBe(true);
  });
});
