import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT } from "jose/jwt/sign";
import { POST as acceptTerms } from "../signup-consent/route";
import { POST as startLineSession } from "./route";
import { getJwtSecret } from "../../../../lib/security";
import {
  createLineSessionBinding,
  hasLineSessionBinding,
  LINE_SESSION_BINDING_COOKIE,
  SIGNUP_CONSENT_COOKIE,
} from "../../../../lib/signupConsent";

const BASE = "http://localhost";
const SESSION_COOKIE = "student-session";
const LINE_SUBJECT = "line-student";

function lineToken(subject: string) {
  return `header.${Buffer.from(JSON.stringify({ sub: subject })).toString("base64url")}.signature`;
}

function appSession(expiry = "5m") {
  return new SignJWT({ userId: "returning", role: "STUDENT" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(expiry)
    .sign(new TextEncoder().encode(getJwtSecret()));
}

function boundCookies(token: string, subject = LINE_SUBJECT) {
  return `${SESSION_COOKIE}=${token}; ${LINE_SESSION_BINDING_COOKIE}=${createLineSessionBinding(token, subject)}`;
}

function request(endpoint: string, body: unknown, cookie?: string) {
  return new NextRequest(`${BASE}/api/auth/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function acceptedCookie() {
  const response = await acceptTerms(request("signup-consent", { accepted: true }));
  const cookie = response.cookies.get(SIGNUP_CONSENT_COOKIE);
  expect(cookie).toMatchObject({ httpOnly: true, path: "/api/auth/line", sameSite: "lax", maxAge: 900 });
  return `${SIGNUP_CONSENT_COOKIE}=${cookie?.value}`;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("student signup acceptance", () => {
  it("requires an affirmative checkbox submission", async () => {
    for (const accepted of [false, "true", undefined]) {
      const response = await acceptTerms(request("signup-consent", { accepted }));
      expect(response.status).toBe(400);
      expect(response.cookies.has(SIGNUP_CONSENT_COOKIE)).toBe(false);
    }
  });

  it("blocks a new LINE identity before account creation without a valid acceptance", async () => {
    const backend = vi.fn();
    vi.stubGlobal("fetch", backend);

    for (const cookie of [undefined, `${SIGNUP_CONSENT_COOKIE}=fake.signature`]) {
      const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, cookie));
      expect(response.status).toBe(428);
      await expect(response.json()).resolves.toMatchObject({ code: "TERMS_ACCEPTANCE_REQUIRED" });
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it("requires acceptance again when it expires during LINE sign-in", async () => {
    vi.spyOn(Date, "now").mockReturnValueOnce(1_000).mockReturnValueOnce(901_000);
    const cookie = await acceptedCookie();
    const backend = vi.fn();
    vi.stubGlobal("fetch", backend);

    const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, cookie));
    expect(response.status).toBe(428);
    expect(backend).not.toHaveBeenCalled();
  });

  it("resumes a verified app session bound to the current LINE account", async () => {
    const backend = vi.fn().mockResolvedValue(
      Response.json({ user: { userId: "returning", displayName: "Returning Student" } }),
    );
    vi.stubGlobal("fetch", backend);

    const token = await appSession();
    const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, boundCookies(token)));
    expect(response.status).toBe(200);
    expect(backend).toHaveBeenCalledTimes(1);
    expect(backend).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/users\/me$/), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    await expect(response.json()).resolves.toMatchObject({
      resumed: true,
      profile: { userId: "returning", displayName: "Returning Student" },
    });
  });

  it("clears stale app cookies on LINE account switch or a legacy session without a binding", async () => {
    const backend = vi.fn();
    vi.stubGlobal("fetch", backend);
    const token = await appSession();

    for (const cookie of [boundCookies(token, "old-line-student"), `${SESSION_COOKIE}=${token}`]) {
      const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, cookie));
      expect(response.status).toBe(428);
      expect(response.cookies.get(SESSION_COOKIE)?.maxAge).toBe(0);
    }
    expect(backend).not.toHaveBeenCalled();
  });

  it("routes an expired app session through acceptance, then exchanges LINE on retry", async () => {
    const backend = vi.fn()
      .mockResolvedValueOnce(Response.json({ sessionToken: "fresh-session", user: { id: "student", name: "Student" } }))
      .mockResolvedValueOnce(Response.json({ message: "Consent recorded successfully" }));
    vi.stubGlobal("fetch", backend);

    const priorCookie = boundCookies(await appSession("-5m"));
    const blocked = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, priorCookie));
    expect(blocked.status).toBe(428);
    expect(backend).not.toHaveBeenCalled();

    const retry = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, `${priorCookie}; ${await acceptedCookie()}`));
    expect(retry.status).toBe(200);
    expect(retry.cookies.get(SESSION_COOKIE)?.value).toBe("fresh-session");
    expect(backend).toHaveBeenCalledTimes(2);
  });

  it("exchanges a LINE identity and records acceptance before issuing its app session", async () => {
    const backend = vi.fn()
      .mockResolvedValueOnce(Response.json({ sessionToken: "identity-session", user: { id: "student", name: "Student" } }))
      .mockResolvedValueOnce(Response.json({ message: "Consent recorded successfully" }));
    vi.stubGlobal("fetch", backend);

    const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, await acceptedCookie()));
    expect(response.status).toBe(200);
    expect(backend).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/v1\/auth\/callback$/), expect.objectContaining({
      body: JSON.stringify({ provider: "line", code: lineToken(LINE_SUBJECT) }),
    }));
    expect(backend).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/v1\/users\/me\/consents$/), expect.objectContaining({
      headers: { "Content-Type": "application/json", Authorization: "Bearer identity-session" },
      body: JSON.stringify({ consentType: "TERMS_AND_PRIVACY" }),
    }));
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: "identity-session", httpOnly: true });
    const binding = response.cookies.get(LINE_SESSION_BINDING_COOKIE);
    expect(binding).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/api/auth/line" });
    expect(hasLineSessionBinding(binding?.value, "identity-session", LINE_SUBJECT)).toBe(true);
    expect(hasLineSessionBinding(binding?.value, "other-session", LINE_SUBJECT)).toBe(false);
    expect(response.cookies.get(SIGNUP_CONSENT_COOKIE)?.maxAge).toBe(0);
  });

  it("allows safe retry when consent recording fails without releasing a session", async () => {
    const backend = vi.fn()
      .mockResolvedValueOnce(Response.json({ sessionToken: "identity-session", user: { id: "student" } }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }));
    vi.stubGlobal("fetch", backend);

    const response = await startLineSession(request("line", { idToken: lineToken(LINE_SUBJECT) }, await acceptedCookie()));
    expect(response.status).toBe(502);
    expect(response.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(response.cookies.has(SIGNUP_CONSENT_COOKIE)).toBe(false);
  });
});
