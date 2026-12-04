import { Children, isValidElement, type ReactNode } from "react";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import english from "../messages/en.json";
import thai from "../messages/th.json";
import TutorPage from "../app/[locale]/tutor/[...path]/page";
import { StudentWeekHeader } from "../app/[locale]/tutor/[...path]/student-week-header";

const network = vi.fn<typeof fetch>();
const { sign } = vi.hoisted(() => ({ sign: vi.fn(async () => ({})) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "x".repeat(43) }) }) }));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale }: { locale: string }) => createTranslator({
    locale, messages: locale === "th" ? thai : english, onError: error => { throw error; },
  }),
}));
vi.mock("../lib/media/sign", () => ({ signWeekMedia: sign }));
const grant = { userId: "u", role: "student", cycleId: "cycle", classId: "class", level: 2, unit: 1, weeks: [1, 2],
  progress: [{ week: 1, part: "song" }], expiresAt: "2099-02-01T10:00:00.000Z" };
const open = (locale: string, path: string[], part?: string) => TutorPage({
  params: Promise.resolve({ locale, path }), searchParams: Promise.resolve({ part }),
});

/** Reads the server page tree including props passed across the server/client boundary. */
function elements(content: ReactNode): Array<Record<string, unknown>> {
  return Children.toArray(content).flatMap(node => {
    if (!isValidElement<{ children?: ReactNode }>(node)) return [];
    return [node.props, ...elements(node.props.children)];
  });
}
beforeEach(() => {
  vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
  vi.stubEnv("STORYTIME_TEACHER_ROUTES", "");
  vi.stubEnv("STORYTIME_TUTOR_API_ORIGIN", "https://api.example.test");
  vi.stubEnv("STORYTIME_TUTOR_STUDENT_ORIGIN", "https://student.example.test");
  vi.stubEnv("STORYTIME_TUTOR_TEACHER_ORIGIN", "https://teacher.example.test");
  vi.stubEnv("STORYTIME_SERVICE_SECRET", "test-secret");
  vi.stubEnv("STORYTIME_CONTENT_DIR", resolve(import.meta.dirname, "../content"));
  vi.stubGlobal("fetch", network);
  network.mockImplementation(async () => Response.json(grant));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Tutor-only pages", () => {
  for (const role of ["student", "tutor"] as const) {
    for (const locale of ["th", "en"] as const) {
      it.each([1, 2, 3, 4, 5, 6, 7])(`opens published week %i for a ${locale} ${role}`, async week => {
        network.mockResolvedValueOnce(Response.json({ ...grant, role, weeks: [1, 2, 3, 4, 5, 6, 7] }));
        const view = role === "tutor" ? "teacher" : "st";
        const nodes = elements(await open(locale, [view, "2", String(week)]));
        if (role === "student") {
          expect(nodes).toContainEqual(expect.objectContaining({ week, backHref: "https://student.example.test/classes/class?cycleId=cycle#storytime-activities" }));
        } else {
          expect(nodes).toContainEqual(expect.objectContaining({ children: locale === "en" ? "Return to Tutor class" : "กลับไปยังคลาส Tutor" }));
        }
        expect(sign).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ week, status: "published" }) }),
          expect.objectContaining({ learnerView: role === "student", weekScope: { level: 2, week } }));
      });
    }
  }
  it("rejects unentitled weeks and teacher plans before signing media", async () => {
    for (const path of [["st", "2", "7"], ["st", "2", "8"], ["teacher", "2", "1", "1"], ["st", "3", "1"]]) {
      await expect(open("th", path)).rejects.toThrow();
    }
    network.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(open("en", ["st", "2", "1"])).rejects.toThrow();
    expect(sign).not.toHaveBeenCalled();
  });

  it.each(["th", "en"])("serves the review and learner practice with a trusted %s return link", async locale => {
    for (const [path, part] of [[["review"], undefined], [["st", "2", "1"], undefined], [["st", "2", "1"], "book"], [["st", "2", "1"], "decodable"], [["st", "2", "1"], "song"]] as const) {
      const nodes = elements(await open(locale, [...path], part));
      if (part) {
        expect(nodes).toContainEqual(expect.objectContaining({ "data-tutor-activity": part }));
        expect(nodes).toContainEqual(expect.objectContaining({ "data-part": part }));
        expect(nodes).toContainEqual(expect.objectContaining({
          userId: grant.userId, cycleId: grant.cycleId, part,
          backHref: "https://student.example.test/classes/class?cycleId=cycle#storytime-activities",
        }));
      }
      expect(nodes).toContainEqual(expect.objectContaining({ backHref: "https://student.example.test/classes/class?cycleId=cycle#storytime-activities", locale, week: path[0] === "review" ? 8 : 1 }));
      if (part === "decodable") {
        const player = nodes.find(node => node.doneKey === "decodable");
        expect(player?.week).not.toHaveProperty("scripts");
        expect(player?.week).not.toHaveProperty("print");
      }
      if (part === "book") {
        expect(nodes.find(node => node.doneKey === "book")?.questionLabels).toHaveProperty("picture",
          locale === "en" ? "Picture {n}" : "ภาพที่ {n}");
      }
      if (path[0] === "review") {
        expect(nodes).toContainEqual(expect.objectContaining({ href: `/${locale}/tutor/st/2/2` }));
        expect(nodes.some(node => String(node.href).endsWith("/2/8"))).toBe(false);
      }
    }
    expect(sign).toHaveBeenCalledWith(expect.anything(), { expiresIn: 900, learnerView: true, weekScope: { level: 2, week: 1 } });
  });

  it.each(["th", "en"] as const)("shows an accessible icon back link and selected title in the %s student header", locale => {
    const markup = renderToStaticMarkup(<StudentWeekHeader locale={locale} level={2} week={2} title="How Many?" part="book"
      backHref="https://student.example.test/classes/class?cycleId=cycle#storytime-activities" weeks={[1, 2]} weekTitles={{ 1: "Hello!" }} />);
    expect(markup).toContain(`aria-label="${locale === "th" ? "กลับไปยังคลาส Tutor" : "Return to Tutor class"}"`);
    expect(markup).toMatch(/<a [^>]*>\s*<svg/);
    expect(markup).not.toContain("<img");
    expect(markup).toContain('value="2" selected=""');
    expect(markup).toContain("How Many?");
    expect(markup).toContain("Hello!");
  });

  it("gives the teacher the lesson and loop status while keeping editorial records on the server", async () => {
    network.mockResolvedValueOnce(Response.json({ ...grant, role: "tutor" }));
    const nodes = elements(await open("th", ["teacher", "2", "1", "1"]));
    const classroomWeek = nodes.find(node => node.day === 1)?.week;
    expect(classroomWeek).toHaveProperty("scripts", expect.arrayContaining([expect.objectContaining({ day: 1 })]));
    expect(classroomWeek).toHaveProperty("approval", { loops: { status: "approved" } });
    const serialized = JSON.stringify(classroomWeek);
    for (const internal of ["prompt", "characters", "styleBrief", "lyricSheet", "db", "benchmark"]) {
      expect(serialized).not.toContain(`"${internal}":`);
    }
  });

  it.each(["th", "en"])("opens the assigned tutor's %s day while native teacher routes are off", async locale => {
    network.mockResolvedValueOnce(Response.json({ ...grant, role: "tutor" }));
    const nodes = elements(await open(locale, ["teacher", "2", "1", "1"]));
    expect(nodes).toContainEqual(expect.objectContaining({ day: 1, routePrefix: `/${locale}/tutor` }));
    expect(nodes).toContainEqual(expect.objectContaining({
      href: "https://teacher.example.test/dashboard/classes/class?cycleId=cycle",
      children: locale === "th" ? "กลับไปยังคลาส Tutor" : "Return to Tutor class",
    }));
    expect(sign).toHaveBeenCalledWith(expect.anything(), { expiresIn: 900, learnerView: false, weekScope: { level: 2, week: 1 } });
  });
});
