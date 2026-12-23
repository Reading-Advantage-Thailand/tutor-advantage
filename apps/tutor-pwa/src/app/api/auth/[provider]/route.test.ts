import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const publicOrigin = "https://tutor.reading-advantage.com";
const provider = { params: Promise.resolve({ provider: "google" }) };

function agreementRequest(body: string, origin = publicOrigin) {
  return new Request("http://0.0.0.0:8080/api/auth/google?sponsor=tutor-123", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-forwarded-host": "tutor.reading-advantage.com",
      "x-forwarded-proto": "https",
      origin,
    },
    body,
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "test-client-id");
});

afterEach(() => vi.unstubAllEnvs());

it("returns to the entry page with the sponsor when opening the old Google URL directly", async () => {
  const response = await GET(new Request(`${publicOrigin}/api/auth/google?sponsor=tutor-123&acceptTerms=yes`), provider);

  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(`${publicOrigin}/?error=terms_required&sponsor=tutor-123`);
  expect(response.headers.get("set-cookie")).toBeNull();
});

it.each(["", "acceptTerms=no", "acceptTerms=yes&acceptTerms=no"])("requires explicit agreement (%j)", async (body) => {
  const response = await POST(agreementRequest(body), provider);

  expect(response.status).toBe(303);
  expect(new URL(response.headers.get("location")!).searchParams.get("error")).toBe("terms_required");
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("rejects a cross-site agreement submission", async () => {
  const response = await POST(agreementRequest("acceptTerms=yes", "https://other.example"), provider);

  expect(response.status).toBe(403);
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("starts a Google authorization GET with PKCE and a state issued after agreement", async () => {
  const response = await POST(agreementRequest("acceptTerms=yes"), provider);
  const google = new URL(response.headers.get("location")!);
  const state = response.cookies.get("tutor_terms_oauth_state");
  const verifier = response.cookies.get("pkce_verifier");

  expect(response.status).toBe(303);
  expect(google.origin).toBe("https://accounts.google.com");
  expect(google.searchParams.get("redirect_uri")).toBe(`${publicOrigin}/api/auth/callback/google`);
  expect(google.searchParams.get("state")).toBe(state?.value);
  expect(state).toMatchObject({ httpOnly: true, sameSite: "lax", maxAge: 600 });
  expect(verifier).toBeDefined();
  expect(google.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verifier!.value).digest("base64url"));
  expect(response.cookies.get("tutor_invite_sponsor")).toBeUndefined();
});

it("asks Google to show the account chooser so tutors can switch accounts", async () => {
  const response = await POST(agreementRequest("acceptTerms=yes"), provider);
  const google = new URL(response.headers.get("location")!);

  expect(google.searchParams.get("prompt")).toBe("select_account");
});
