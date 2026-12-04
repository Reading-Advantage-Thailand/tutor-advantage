import { afterEach, expect, it, vi } from "vitest";
import { storytimeHandoff } from "./storytimeHandoff";

const cycleId = "94c2b57b-6da8-42e0-9f1f-bc9311f03690";
const appOrigin = "https://student.example";
const code = "x".repeat(43);
function form(origin = appOrigin, locale = "en") {
  return new Request(appOrigin + "/api/storytime/enter", {
    method: "POST", headers: { Origin: origin, Host: "student.example" },
    body: new URLSearchParams({ cycleId, week: "1", locale, part: "song" }),
  });
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("passes only the short-lived code to the configured host by browser POST", async () => {
  vi.stubEnv("STORYTIME_APP_ORIGIN", "https://stories.example");
  const fetchApi = vi.fn(async () => Response.json({ code }));
  vi.stubGlobal("fetch", fetchApi);
  const result = await storytimeHandoff(form(), "unit-test-session", "https://learning.example");
  expect(fetchApi).toHaveBeenCalledWith("https://learning.example/v1/book-cycles/" + cycleId + "/storytime/launch", expect.objectContaining({
    method: "POST", headers: { Authorization: "Bearer unit-test-session", "Content-Type": "application/json" },
    body: JSON.stringify({ week: 1, locale: "en", part: "song" }),
  }));
  const html = await result.text();
  expect(html).toContain('action="https://stories.example/api/tutor/launch?locale=en" method="post"');
  expect(html).toContain('name="code" value="' + code + '"');
  expect(html.match(/<input\b/g)).toHaveLength(1);
  expect(html).toContain('<html lang="en">');
  expect(html).not.toContain("unit-test-session");
  expect(result.headers.get("Content-Security-Policy")).toContain("form-action https://stories.example;");
  expect(result.headers.get("Cache-Control")).toBe("no-store");
  expect(result.headers.get("Referrer-Policy")).toBe("strict-origin");
  expect(result.headers.get("Set-Cookie")).toContain("storytime-opened-student=1; Path=/api;");
});

it("only issues codes for small URL-encoded forms redirected through trusted transports", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("STORYTIME_APP_ORIGIN", "https://stories.example");
  const fetchApi = vi.fn();
  vi.stubGlobal("fetch", fetchApi);
  expect((await storytimeHandoff(form("http://student.example"), "session", "https://learning.example")).status).toBe(403);
  expect((await storytimeHandoff(form(), "session", "http://learning.example")).status).toBe(503);
  for (const [body, type, status] of [
    ["", "multipart/form-data", 415],
    ["field=" + "a".repeat(1024), "application/x-www-form-urlencoded", 413],
  ] as const) {
    const request = new Request(form().url, { method: "POST",
      headers: { host: "student.example", origin: appOrigin, "content-type": type }, body });
    expect((await storytimeHandoff(request, "session", "https://learning.example")).status).toBe(status);
  }
  expect(fetchApi).not.toHaveBeenCalled();
});

it("keeps the default Thai launch URL and opaque POST body", async () => {
  vi.stubEnv("STORYTIME_APP_ORIGIN", "https://stories.example");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code })));
  const html = await (await storytimeHandoff(form(appOrigin, "th"), "session", "https://learning.example", "tutor")).text();
  expect(html).toContain('action="https://stories.example/api/tutor/launch" method="post"');
  expect(html.match(/<input\b/g)).toHaveLength(1);
  expect(html).toContain('name="code" value="' + code + '"');
});

it.each([
  ["student", "en", "/classes", "Back to my classes"],
  ["tutor", "th", "/dashboard/classes", "กลับไปหน้าคลาส"],
] as const)("offers a local classes link for the %s app on a same-origin %s session failure", async (role, locale, path, label) => {
  const result = await storytimeHandoff(form(appOrigin, locale), undefined, "", role);
  expect(result.status).toBe(401);
  expect(result.headers.get("Content-Type")).toMatch(/^text\/html/);
  const html = await result.text();
  expect(html).toContain(`<html lang="${locale}">`);
  expect(html).toContain(`<a href="${path}">${label}</a>`);
  expect(html).not.toContain("<form");
});

it("rejects a cross-site launch before requesting a code and requires a Tutor session", async () => {
  const fetchApi = vi.fn();
  vi.stubGlobal("fetch", fetchApi);
  expect((await storytimeHandoff(form("https://other.example"), "session", "")).status).toBe(403);
  expect((await storytimeHandoff(form(), undefined, "")).status).toBe(401);
  expect(fetchApi).not.toHaveBeenCalled();
});

it("handles invalid delivery configuration and a malformed service reply", async () => {
  vi.stubEnv("STORYTIME_APP_ORIGIN", "");
  expect((await storytimeHandoff(form(), "session", "https://learning.example")).status).toBe(503);
  vi.stubEnv("STORYTIME_APP_ORIGIN", "invalid address");
  expect((await storytimeHandoff(form(), "session", "https://learning.example")).status).toBe(503);
  vi.stubEnv("STORYTIME_APP_ORIGIN", "https://stories.example");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("service unavailable")));
  expect((await storytimeHandoff(form(), "session", "https://learning.example")).status).toBe(502);
});
