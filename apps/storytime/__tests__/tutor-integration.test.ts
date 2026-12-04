import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as launch } from "../app/api/tutor/launch/route";
import { POST as complete } from "../app/api/tutor/complete/route";
import { POST as logout } from "../app/api/tutor/logout/route";
import { readTutorAccess, tutorClassUrl, tutorDestination, TUTOR_COOKIE, type TutorLaunch } from "../lib/tutor-access";
import { tutorWeek } from "../lib/tutor-week";
import { signWeekMedia } from "../lib/media/sign";
import weekOne from "../content/l2/w01.json";

const token = "x".repeat(43);
const grant = "g".repeat(43);
const expiredCookie = `${TUTOR_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
const browser = "https://students.example.test";
const host = "https://story.example.test";
const api = "https://learning.example.test";
const identity = {
  userId: "student-1", role: "student" as const, classId: "class-1", cycleId: "cycle-1",
  level: 2 as const, unit: 1 as const, weeks: [1, 2, 3, 4, 5, 6, 7],
};
const issued = (): TutorLaunch => ({
  ...identity, week: 1, locale: "th", grant, expiresAt: new Date(Date.now() + 600_000).toISOString(),
});
const verified = () => ({ ...identity, expiresAt: issued().expiresAt, progress: [{ week: 1, part: "song" as const }] });
const network = vi.fn<typeof fetch>();
const form = (origin = browser, code = token, locale?: "en" | "th") => new Request(host + "/api/tutor/launch" + (locale ? "?locale=" + locale : ""), {
  method: "POST", headers: { Origin: origin }, body: new URLSearchParams({ code }),
});
const request = (body: object, origin = host) => new NextRequest(host + "/api/tutor/complete", {
  method: "POST", headers: { Origin: origin, Cookie: `${TUTOR_COOKIE}=${grant}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
  vi.stubEnv("STORYTIME_TUTOR_LAUNCH_ORIGINS", browser);
  vi.stubEnv("STORYTIME_TUTOR_STUDENT_ORIGIN", browser);
  vi.stubEnv("STORYTIME_TUTOR_TEACHER_ORIGIN", "https://teachers.example.test");
  vi.stubEnv("STORYTIME_TUTOR_API_ORIGIN", api);
  vi.stubEnv("STORYTIME_SERVICE_SECRET", "test-only-secret");
  vi.stubEnv("STORYTIME_CONTENT_DIR", resolve(import.meta.dirname, "../content"));
  vi.stubGlobal("fetch", network);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); network.mockReset(); });

describe("Tutor launch", () => {
  it("is off by default and requires a configured origin and a real form field", async () => {
    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "");
    expect((await launch(form())).status).toBe(404);
    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
    const rejectedOrigin = await launch(form("https://other.example.test"));
    expect(rejectedOrigin.status).toBe(403);
    expect(rejectedOrigin.headers.get("Set-Cookie")).toBeNull();
    expect((await launch(form("null"))).status).toBe(403);
    expect((await launch(form(browser, "invalid"))).status).toBe(403);
    expect(network).not.toHaveBeenCalled();
  });

  it("redeems the code once on the server and puts only the opaque grant in a dedicated cookie", async () => {
    network.mockResolvedValueOnce(Response.json(issued())).mockResolvedValueOnce(new Response(null, { status: 410 }));
    const first = await launch(form());
    expect(first.status).toBe(303);
    expect(first.headers.get("Location")).toBe("/th/tutor/st/2/1");
    expect(first.headers.get("Set-Cookie")).toContain(`${TUTOR_COOKIE}=${grant}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    expect(network).toHaveBeenCalledWith(api + "/v1/internal/storytime/redeem", expect.objectContaining({
      body: JSON.stringify({ code: token }), redirect: "error", cache: "no-store",
      headers: expect.objectContaining({ Authorization: "Bearer test-only-secret" }),
    }));
    expect((await launch(form())).headers.get("Set-Cookie")).toBe(expiredCookie);
  });

  it("only constructs local, role-appropriate destinations", () => {
    expect(tutorDestination({ ...issued(), role: "tutor", day: 3 })).toBe("/th/tutor/teacher/2/1/3");
    expect(tutorDestination({ ...issued(), part: "song" })).toBe("/th/tutor/st/2/1?part=song");
    expect(tutorDestination({ ...issued(), week: 8 })).toBe("/th/tutor/review");
    expect(tutorClassUrl(issued())).toBe(browser + "/classes/class-1?cycleId=cycle-1#storytime-activities");
    expect(tutorClassUrl({ ...issued(), role: "tutor" })).toBe("https://teachers.example.test/dashboard/classes/class-1?cycleId=cycle-1");
  });

  it("rejects a launch outside the paid weeks and an expired grant", async () => {
    network.mockResolvedValueOnce(Response.json({ ...issued(), weeks: [2] }));
    expect((await launch(form())).status).toBe(403);
    network.mockResolvedValueOnce(Response.json({ ...verified(), expiresAt: "2000-01-01T00:00:00.000Z" }));
    expect(await readTutorAccess(grant)).toBeNull();
  });

  it("sends a learner with an expired link back to their Tutor classes in the selected language", async () => {
    network.mockResolvedValueOnce(new Response(null, { status: 410 }));
    const response = await launch(form(browser, token, "en"));
    expect(response.status).toBe(403);
    expect(response.headers.get("Set-Cookie")).toBe(expiredCookie);
    const html = await response.text();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain(`href="${browser}/classes"`);
    expect(html).not.toContain(token);
  });

  it("shows a Thai return link to the teaching dashboard if the launch service is unavailable", async () => {
    const teacher = "https://teachers.example.test";
    vi.stubEnv("STORYTIME_TUTOR_LAUNCH_ORIGINS", teacher);
    network.mockRejectedValueOnce(new Error("offline"));
    const response = await launch(form(teacher));
    expect(response.status).toBe(503);
    expect(response.headers.get("Set-Cookie")).toBe(expiredCookie);
    const html = await response.text();
    expect(html).toContain('<html lang="th">');
    expect(html).toContain(`href="${teacher}/dashboard/classes"`);
  });

  it("limits the form before calling the grant service, including forms without a declared size", async () => {
    expect((await launch(form(browser, "a".repeat(2048)))).status).toBe(413);
    const duplicate = new Request(host + "/api/tutor/launch", {
      method: "POST", headers: { Origin: browser }, body: new URLSearchParams([["code", token], ["code", token]]),
    });
    expect((await launch(duplicate)).status).toBe(400);
    expect(network).not.toHaveBeenCalled();
  });
});

describe("Storytime device logout", () => {
  const from = (origin: string) => logout(new Request(host + "/api/tutor/logout", {
    method: "POST", headers: { Origin: origin },
  }));
  it("clears the host cookie offline even after disabling the pilot, then returns to the originating app", () => {
    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "");
    const teacher = "https://teachers.example.test";
    for (const [origin, target] of [[browser, browser + "/login"], [teacher, teacher + "/"]]) {
      const result = from(origin);
      expect(result.status).toBe(303);
      expect(result.headers.get("Set-Cookie")).toBe(expiredCookie);
      expect(result.headers.get("Location")).toBe(target);
      expect(result.headers.get("Cache-Control")).toContain("no-store");
    }
    const elsewhere = from("https://another.example.test");
    expect(elsewhere.status).toBe(403);
    expect(elsewhere.headers.get("Set-Cookie")).toBeNull();
    expect(network).not.toHaveBeenCalled();
  });
});

describe("Tutor progress and publication", () => {
  it.each([1, 2, 3, 4, 5, 6, 7])("keeps both media sets of released week %i inside its grant", async weekNumber => {
    const content = await tutorWeek(verified(), weekNumber);
    expect(content?.meta.status).toBe("published");
    for (const learnerView of [true, false]) {
      const urls = await signWeekMedia(content, { weekScope: { level: 2, week: weekNumber }, learnerView, expiresIn: 900,
        storage: { getSignedUrl: async file => file }, mediaBase: "gs://storytime-app-media" });
      expect(Object.keys(urls).length).toBeGreaterThan(1);
    }
  });
  it("signs only permitted week assets and phonemes, with student and teacher access kept separate", async () => {
    const getSignedUrl = vi.fn<(key: string, seconds?: number) => Promise<string>>(async key => key);
    const opts = { mediaBase: "gs://storytime-app-media", storage: { getSignedUrl },
      expiresIn: 120, learnerView: true, weekScope: { level: 2, week: 1 } };
    const week = { ...weekOne, print: { handout: "l2/media/w01/teacher-handout.jpg" } };
    const pictures = await signWeekMedia(week, opts);
    expect(Object.keys(pictures)).not.toContain("l2/media/w01/teacher-handout.jpg");
    expect(Object.keys(await signWeekMedia(week, { ...opts, learnerView: false }))).toContain("l2/media/w01/teacher-handout.jpg");
    expect(Object.keys(pictures)).toContain("phonemes/daniel/04-n.mp3");
    expect(getSignedUrl.mock.calls.every(([, seconds]) => seconds === 120)).toBe(true);
    getSignedUrl.mockClear();
    await expect(signWeekMedia(week, { ...opts, weekScope: { level: 2, week: 2 } })).rejects.toThrow("outside");
    expect(getSignedUrl).not.toHaveBeenCalled();
  });
  const completion = { userId: identity.userId, cycleId: identity.cycleId, week: 1, part: "song" };
  it("only reads small JSON completion requests in a Storytime session", async () => {
    const wrongType = request(completion);
    wrongType.headers.set("Content-Type", "text/plain");
    expect((await complete(wrongType)).status).toBe(415);
    expect((await complete(request({ ...completion, cycleId: "c".repeat(2048) }))).status).toBe(413);
    const noSession = request(completion);
    noSession.cookies.delete(TUTOR_COOKIE);
    expect((await complete(noSession)).status).toBe(403);
    expect(network).not.toHaveBeenCalled();
  });

  it("applies the workbook media path contract to optional teacher handouts before signing", async () => {
    const getSignedUrl = vi.fn(async (file: string) => file);
    const opts = { mediaBase: "gs://storytime-app-media", storage: { getSignedUrl },
      expiresIn: 60, learnerView: false, weekScope: { level: 2, week: 1 } };
    const week = { ...weekOne, print: { handout: "l2/media/w01/lesson day.pdf" } };
    await expect(signWeekMedia(week, opts)).rejects.toThrow("Invalid Storytime week");
    expect(getSignedUrl).not.toHaveBeenCalled();
    const reference = "l2/media/w01/production-reference.jpg";
    const annotated = { ...weekOne, editorial: { reference }, print: { reference } };
    const signed = await signWeekMedia(annotated, opts);
    expect(signed).not.toHaveProperty(reference);
    expect(getSignedUrl.mock.calls.map(([key]) => key)).not.toContain(reference);
  });

  it("requires HTTPS for private storage in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STORYTIME_STORAGE_ACCESS_KEY", "fixture");
    vi.stubEnv("STORYTIME_STORAGE_SECRET_KEY", "fixture-secret");
    vi.stubEnv("STORYTIME_STORAGE_ENDPOINT", "http://media.example.test");
    await expect(signWeekMedia(weekOne, {
      mediaBase: "gs://storytime-app-media", learnerView: true, expiresIn: 60, weekScope: { level: 2, week: 1 },
    })).rejects.toThrow("storage endpoint");
  });
  it("rechecks permissions for each request and uses Tutor's cross-device completion record", async () => {
    network.mockResolvedValueOnce(Response.json(verified())).mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect((await readTutorAccess(grant))?.progress).toEqual([{ week: 1, part: "song" }]);
    expect(await readTutorAccess(grant)).toBeNull();
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("never opens a draft review week or a week outside the grant even on a review build", async () => {
    vi.stubEnv("STORYTIME_REVIEW_DRAFT_WEEKS", "1");
    vi.stubEnv("STORYTIME_SHOW_DRAFT_MEDIA", "1");
    const access = { ...verified(), weeks: [1, 8] };
    expect((await tutorWeek(access, 1))?.meta.title).toBe("Hello!");
    expect(await tutorWeek(access, 2)).toBeNull();
    expect(await tutorWeek(access, 8)).toBeNull();
  });
  it("checks origin and the active student and cycle before a write", async () => {
    expect((await complete(request(completion, browser))).status).toBe(403);
    expect(network).not.toHaveBeenCalled();
    for (const override of [{ role: "tutor" }, { userId: "another" }, { cycleId: "another" }, { weeks: [2] }]) {
      network.mockResolvedValueOnce(Response.json({ ...verified(), ...override }));
      expect([403, 404]).toContain((await complete(request(completion))).status);
    }
    expect(network.mock.calls.every(([url]) => String(url).endsWith("/access"))).toBe(true);
  });
  it("records a real released activity on the same grant, and allows a retry on a failed write", async () => {
    network.mockResolvedValueOnce(Response.json(verified())).mockRejectedValueOnce(new Error("network"));
    expect((await complete(request(completion))).status).toBe(503);
    network.mockResolvedValueOnce(Response.json(verified())).mockResolvedValueOnce(Response.json({ week: 1, part: "song", completed: true }));
    expect((await complete(request(completion))).status).toBe(204);
    expect(network).toHaveBeenLastCalledWith(api + "/v1/internal/storytime/complete", expect.objectContaining({
      body: JSON.stringify({ grant, week: 1, part: "song" }),
    }));
  });
});
