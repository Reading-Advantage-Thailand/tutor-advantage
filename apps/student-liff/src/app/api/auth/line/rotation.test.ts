import { NextRequest } from "next/server";
import { SignJWT } from "jose/jwt/sign";
import { afterEach, expect, it, vi } from "vitest";
import { getJwtSecret } from "@/lib/security";
import { createSignupConsent } from "../../../../lib/signupConsent";
import { POST } from "./route";

vi.mock("../../../../lib/service-urls", () => ({
  IDENTITY_URL: "https://identity.example",
  LEARNING_URL: "https://learning.example",
}));
afterEach(() => vi.unstubAllGlobals());
it.each([
  ["same student", "ST-100", "6h", 204, "keep"],
  ["different student", "ST-200", "6h", 204, "replace"],
  ["near expiry", "ST-100", "2m", 204, "replace"],
  ["switch during a service outage", "ST-200", "6h", 503, "signout"],
] as const)("handles a marked LIFF session for %s", async (_, newUserId, expiry, revokeStatus, expected) => {
  const previous = await new SignJWT({ userId: "ST-100", role: "STUDENT" }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime(expiry).sign(new TextEncoder().encode(getJwtSecret()));
  const idToken = await new SignJWT({ sub: "LINE-100" }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("6h").sign(new TextEncoder().encode(getJwtSecret()));
  const service = vi.fn(async (url: string) => {
    if (url.endsWith("/v1/auth/callback")) {
      return Response.json({ sessionToken: "fresh-session", user: { id: newUserId, role: "STUDENT" } });
    }
    if (url.endsWith("/v1/users/me/consents")) return Response.json({ success: true });
    if (url.endsWith("/v1/storytime/logout")) return new Response(null, { status: revokeStatus });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", service);
  const request = new NextRequest("https://student.example/api/auth/line", { method: "POST",
    headers: { cookie: `student-session=${previous}; storytime-opened-student=1; student-signup-terms=${createSignupConsent()}`, "content-type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  const result = await POST(request);
  const cookie = result.cookies.get("student-session");
  if (expected === "keep") {
    expect(service).toHaveBeenCalledTimes(2);
    expect(cookie?.value).toBe(previous);
    expect(cookie?.maxAge).toBeLessThanOrEqual(21600);
  } else {
    expect(service).toHaveBeenCalledWith("https://learning.example/v1/storytime/logout", expect.objectContaining({
      headers: { Authorization: "Bearer " + previous },
    }));
    if (expected === "replace") expect(cookie?.value).toBe("fresh-session");
    else {
      expect(result.status).toBe(409);
      expect((await result.json()).code).toBe("STORYTIME_SIGNOUT_REQUIRED");
      expect(cookie).toBeUndefined();
    }
  }
});
