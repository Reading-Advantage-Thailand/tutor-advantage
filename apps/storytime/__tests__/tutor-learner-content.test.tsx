import { resolve } from "node:path";
import { Children, isValidElement, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import TutorPage from "../app/[locale]/tutor/[...path]/page";
import week from "../content/l2/w01.json";
import { signWeekMedia } from "../lib/media/sign";
import { weekSchema } from "../lib/contracts/week";
import { learnerContent } from "../lib/learner-content";
import { tutorDestination, type TutorLaunch } from "../lib/tutor-access";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "g".repeat(43) }) }) }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function playerProps(node: ReactNode): Record<string, unknown> | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(child)) continue;
    if (typeof child.props.doneKey === "string") return child.props;
    const result = playerProps(child.props.children);
    if (result) return result;
  }
}

it("keeps production notes out of the student player props and signs links only to player assets", async () => {
  vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
  vi.stubEnv("STORYTIME_TUTOR_STUDENT_ORIGIN", "https://student.example.test");
  vi.stubEnv("STORYTIME_TUTOR_API_ORIGIN", "https://learning.example.test");
  vi.stubEnv("STORYTIME_SERVICE_SECRET", "test-service");
  vi.stubEnv("STORYTIME_CONTENT_DIR", resolve(import.meta.dirname, "../content"));
  vi.stubEnv("STORYTIME_STORAGE_ACCESS_KEY", "TESTKEY");
  vi.stubEnv("STORYTIME_STORAGE_SECRET_KEY", "fixture-signing-key");
  vi.stubEnv("STORYTIME_STORAGE_ENDPOINT", "https://storage.googleapis.com");
  vi.stubEnv("STORYTIME_MEDIA_BASE", "gs://storytime-app-media");
  vi.stubGlobal("fetch", async () => Response.json({
    userId: "student", role: "student", classId: "class", cycleId: "cycle", level: 2, unit: 1,
    weeks: [1], progress: [], expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  }));

  for (const part of ["book", "decodable", "song"]) {
    const props = playerProps(await TutorPage({
      params: Promise.resolve({ locale: "en", path: ["st", "2", "1"] }), searchParams: Promise.resolve({ part }),
    }));
    expect(props?.doneKey).toBe(part);
    const serialized = JSON.stringify(props);
    for (const privateField of ["prompt", "characters", "styleBrief", "lyricSheet", "scripts", "approval"]) {
      expect(serialized).not.toContain(`"${privateField}":`);
    }
    const urls = props!.mediaUrls as Record<string, string>;
    const url = new URL(urls[week.books[0].pages[0].image.file]);
    expect(url.pathname).toBe("/storytime-app-media/" + week.books[0].pages[0].image.file);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
  }

  const annotated = structuredClone(week);
  const reference = "l2/media/w01/internal-illustration-reference.jpg";
  Object.assign(annotated.books[0].pages[0].image, { reference });
  const question = annotated.books[0].questions![0];
  Object.assign(question.ask, { internalNote: "Authoring only" });
  Object.assign(question.answer, { internalNote: "Authoring only" });
  expect(learnerContent(weekSchema.parse(annotated)).books[0].questions?.[0]).toEqual(week.books[0].questions![0]);
  const links = await signWeekMedia(annotated, {
    learnerView: true, expiresIn: 60, weekScope: { level: 2, week: 1 },
    storage: { getSignedUrl: async key => key },
  });
  expect(links).not.toHaveProperty(reference);
});

it("retains the planned day on student launch and prioritizes an explicitly chosen activity", () => {
  const launch: TutorLaunch = {
    userId: "student", role: "student", classId: "class", cycleId: "cycle", level: 2, unit: 1,
    weeks: [1], week: 1, day: 3, locale: "en", grant: "g".repeat(43), expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  expect(tutorDestination(launch)).toBe("/en/tutor/st/2/1?day=3");
  expect(tutorDestination({ ...launch, part: "book" })).toBe("/en/tutor/st/2/1?part=book");
  expect(tutorDestination({ ...launch, role: "tutor" })).toBe("/en/tutor/teacher/2/1/3");
});
