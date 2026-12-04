import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { POST as studentLogout } from "./route";
import { POST as tutorLogout } from "../../../../../../tutor-pwa/src/app/api/auth/logout/route";

vi.mock("@/lib/service-urls", () => ({ LEARNING_URL: "https://learning.example" }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function form(role: string, origin = "https://class.example", opened = true) {
  const session = role === "student" ? "student-session" : "tutor_session";
  return new NextRequest("https://class.example/api/auth/logout?browser=1", {
    method: "POST", headers: { host: "class.example", origin,
      cookie: session + "=session-test" + (opened ? "; storytime-opened-" + role + "=1" : "") },
  });
}
it.each([["student", studentLogout, "/login", "student-session"], ["tutor", tutorLogout, "/", "tutor_session"]] as const)(
  "clears %s credentials after revocation and uses a trusted reader fallback during a learning outage", async (role, logout, login, cookie) => {
    vi.stubEnv("STORYTIME_APP_ORIGIN", "https://reader.example");
    const service = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 })).mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", service);
    const normal = await logout(form(role, "https://class.example", false));
    expect(normal.status).toBe(303);
    expect(normal.headers.get("location")).toBe(login);
    expect(service).toHaveBeenCalledWith("https://learning.example/v1/storytime/logout", expect.objectContaining({
      method: "POST", redirect: "error", headers: { Authorization: "Bearer session-test" },
    }));
    const marked = await logout(form(role));
    const markedHtml = await marked.text();
    expect(markedHtml).toContain('method="post" action="https://reader.example/api/tutor/logout"');
    expect(markedHtml).toContain("กำลังออกจาก Storytime บนเครื่องนี้");
    const partial = await logout(form(role));
    expect(partial.status).toBe(200);
    for (const reply of [normal, partial]) {
      const cookies = reply.headers.getSetCookie();
      expect(cookies.some(value => value.startsWith(cookie + "=;") && value.includes("Max-Age=0"))).toBe(true);
      if (role === "student") expect(cookies.some(value => value.startsWith("liff-session=;"))).toBe(true);
      expect(reply.headers.get("cache-control")).toContain("no-store");
    }
    expect(partial.headers.get("content-security-policy")).toContain("form-action 'self' https://reader.example;");
    const html = await partial.text();
    expect(html).toContain('method="post" action="https://reader.example/api/tutor/logout"');
    expect(html).not.toContain("session-test");
    const forbidden = await logout(form(role, "https://other.example"));
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers.has("set-cookie")).toBe(false);
    expect(service).toHaveBeenCalledTimes(3);
  },
);
