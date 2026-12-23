import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const requestCookies = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => requestCookies.get(name),
    getAll: () => Array.from(requestCookies, ([name, cookie]) => ({ name, ...cookie })),
  }),
}));

const identityUrl = "http://localhost:3001";
const provider = { params: Promise.resolve({ provider: "google" }) };
const authResult = () => Response.json({ sessionToken: "new-tutor-session", roleUpgraded: true, user: { role: "TUTOR" } });

function completeCallback(state = "agreed-state") {
  return GET(new Request(`http://localhost:3000/api/auth/callback/google?code=code&state=${state}`), provider);
}

function redirectError(response: Response) {
  return new URL(response.headers.get("location")!).searchParams.get("error");
}

beforeEach(() => {
  requestCookies.clear();
  requestCookies.set("tutor_terms_oauth_state", { value: "agreed-state" });
  requestCookies.set("pkce_verifier", { value: "verifier" });
  requestCookies.set("tutor_invite_sponsor", { value: "tutor-123" });
  vi.stubEnv("IDENTITY_SERVICE_URL", identityUrl);
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("rejects a callback using state from before agreement was required", async () => {
  requestCookies.delete("tutor_terms_oauth_state");
  requestCookies.set("oauth_state", { value: "agreed-state" });
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  const response = await completeCallback();

  expect(redirectError(response)).toBe("terms_required");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(response.cookies.get("tutor_session")).toBeUndefined();
});

it("rejects a callback whose state does not match the accepted flow", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);

  const response = await completeCallback("different-state");

  expect(redirectError(response)).toBe("invalid_state");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("records agreement for the authenticated tutor before issuing the upgraded session", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(authResult())
    .mockResolvedValueOnce(Response.json({ message: "Consent recorded successfully" }));
  vi.stubGlobal("fetch", fetchMock);

  const response = await completeCallback();

  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[0][0]).toBe(`${identityUrl}/v1/auth/callback`);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
    provider: "google", code: "code", signupIntent: "tutor", codeVerifier: "verifier", sponsorTutorId: "tutor-123",
  });
  expect(fetchMock).toHaveBeenNthCalledWith(2, `${identityUrl}/v1/users/me/consents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer new-tutor-session" },
    body: JSON.stringify({ consentType: "TERMS_AND_PRIVACY" }),
  });
  const redirect = new URL(response.headers.get("location")!);
  expect(redirect.pathname).toBe("/dashboard");
  expect(redirect.searchParams.get("role_upgraded")).toBe("true");
  expect(response.cookies.get("tutor_session")?.value).toBe("new-tutor-session");
  expect(response.cookies.get("tutor_terms_oauth_state")?.value).toBe("");
  expect(response.cookies.get("pkce_verifier")?.value).toBe("");
  expect(response.cookies.get("tutor_invite_sponsor")?.value).toBe("");
});

it.each([false, true])("requires a successful agreement write before making a session (network error: %j)", async (networkError) => {
  const fetchMock = vi.fn().mockResolvedValueOnce(authResult());
  if (networkError) fetchMock.mockRejectedValueOnce(new Error("unreachable"));
  else fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  const response = await completeCallback();

  expect(redirectError(response)).toBe("consent_save_failed");
  expect(response.cookies.get("tutor_session")).toBeUndefined();
  expect(response.cookies.get("tutor_terms_oauth_state")?.value).toBe("");
  expect(response.cookies.get("tutor_invite_sponsor")).toBeUndefined();
});

it("does not record Tutor agreement for a non-Tutor OAuth result", async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ sessionToken: "student-session", user: { role: "STUDENT" } }));
  vi.stubGlobal("fetch", fetchMock);

  const response = await completeCallback();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(redirectError(response)).toBe("not_tutor");
  expect(response.cookies.get("tutor_session")).toBeUndefined();
});

it("redirects with role_not_allowed when identity-service rejects a staff or disallowed role", async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(
    Response.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid authorization code or provider error", details: "ROLE_TRANSITION_NOT_ALLOWED" } },
      { status: 401 },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  const response = await completeCallback();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(redirectError(response)).toBe("role_not_allowed");
  expect(response.cookies.get("tutor_session")).toBeUndefined();
});
