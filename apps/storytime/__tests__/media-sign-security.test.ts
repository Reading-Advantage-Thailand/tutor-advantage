import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCESS_KEY_ENV,
  ENDPOINT_ENV,
  MEDIA_BASE_ENV,
  SECRET_KEY_ENV,
  signWeekMedia,
  type SignedMediaClient,
} from "../lib/media/sign";
import {
  allowedLaunchOrigin,
  completeTutorPart,
  grantCookie,
  readTutorAccess,
  redeemLaunch,
  trustedOrigin,
  TUTOR_COOKIE,
  tutorClassUrl,
  tutorDestination,
  TutorUnavailable,
  type TutorLaunch,
} from "../lib/tutor-access";
import weekOne from "../content/l2/w01.json";

const VALID_PRIVATE_BUCKET = "gs://storytime-app-media";
const ALT_PRIVATE_BUCKET = "gs://reading-advantage-storytime-app-media-1090865515742";
const VALID_TOKEN = "A".repeat(43);

function stubStorage() {
  const getSignedUrl = vi.fn<SignedMediaClient["getSignedUrl"]>(
    async (key, expiresIn) => `https://signed.example.test/${key}?exp=${expiresIn}`,
  );
  return { getSignedUrl };
}

describe("signWeekMedia security invariants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("rejects non-gs:// mediaBase, empty bucket, and non-allowlisted buckets", async () => {
    const storage = stubStorage();
    const baseOpts = {
      learnerView: true,
      expiresIn: 300,
      weekScope: { level: 2, week: 1 },
      storage,
    };

    for (const badBase of [
      "",
      "https://storage.googleapis.com/storytime-app-media",
      "s3://storytime-app-media",
      "gs://",
      "gs:///",
    ]) {
      await expect(
        signWeekMedia(weekOne, { ...baseOpts, mediaBase: badBase }),
      ).rejects.toThrow("the media base names no bucket");
    }

    for (const untrustedBucket of [
      "gs://public-bucket",
      "gs://storytime-app-media-attacker",
      "gs://storytime-app-media/subdir",
    ]) {
      await expect(
        signWeekMedia(weekOne, { ...baseOpts, mediaBase: untrustedBucket }),
      ).rejects.toThrow("the media base names no private Storytime bucket");
    }

    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it("reads STORYTIME_MEDIA_BASE from env, strips trailing slashes, and accepts both private buckets", async () => {
    const storage = stubStorage();
    vi.stubEnv(MEDIA_BASE_ENV, `${ALT_PRIVATE_BUCKET}///`);

    const signed = await signWeekMedia(weekOne, {
      learnerView: true,
      expiresIn: 120,
      weekScope: { level: 2, week: 1 },
      storage,
    });

    expect(Object.keys(signed).length).toBeGreaterThan(1);
    expect(storage.getSignedUrl).toHaveBeenCalled();
  });

  it("rejects expired (<= 0) or non-integer expiresIn and clamps values above 900s to 900s", async () => {
    const storage = stubStorage();
    const baseOpts = {
      mediaBase: VALID_PRIVATE_BUCKET,
      learnerView: true,
      weekScope: { level: 2, week: 1 },
      storage,
    };

    for (const invalidTtl of [0, -1, -900, 12.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        signWeekMedia(weekOne, { ...baseOpts, expiresIn: invalidTtl }),
      ).rejects.toThrow("The media grant has expired");
    }
    expect(storage.getSignedUrl).not.toHaveBeenCalled();

    await signWeekMedia(weekOne, { ...baseOpts, expiresIn: 3600 });
    expect(storage.getSignedUrl).toHaveBeenCalled();
    expect(storage.getSignedUrl.mock.calls.every(([, ttl]) => ttl === 900)).toBe(true);
  });

  it("rejects missing storage signing credentials when using environment signer", async () => {
    vi.stubEnv(ACCESS_KEY_ENV, "");
    vi.stubEnv(SECRET_KEY_ENV, "");

    await expect(
      signWeekMedia(weekOne, {
        mediaBase: VALID_PRIVATE_BUCKET,
        learnerView: true,
        expiresIn: 120,
        weekScope: { level: 2, week: 1 },
      }),
    ).rejects.toThrow(ACCESS_KEY_ENV);

    vi.stubEnv(ACCESS_KEY_ENV, "test-access-key");
    await expect(
      signWeekMedia(weekOne, {
        mediaBase: VALID_PRIVATE_BUCKET,
        learnerView: true,
        expiresIn: 120,
        weekScope: { level: 2, week: 1 },
      }),
    ).rejects.toThrow(SECRET_KEY_ENV);
  });

  it("rejects storage endpoints containing userinfo, query, hash, or HTTP in production", async () => {
    vi.stubEnv(ACCESS_KEY_ENV, "test-access-key");
    vi.stubEnv(SECRET_KEY_ENV, "test-secret-key");
    vi.stubEnv("NODE_ENV", "production");

    const badEndpoints = [
      "https://user:pass@storage.googleapis.com",
      "https://user@storage.googleapis.com",
      "https://storage.googleapis.com?debug=1",
      "https://storage.googleapis.com#fragment",
      "http://localhost:9000",
      "http://storage.googleapis.com",
    ];

    for (const endpoint of badEndpoints) {
      vi.stubEnv(ENDPOINT_ENV, endpoint);
      await expect(
        signWeekMedia(weekOne, {
          mediaBase: VALID_PRIVATE_BUCKET,
          learnerView: true,
          expiresIn: 120,
          weekScope: { level: 2, week: 1 },
        }),
      ).rejects.toThrow("Invalid Storytime storage endpoint");
    }
  });

  it("signs real offline S3-interop URLs against the default GCS endpoint with clamped 900s expiry", async () => {
    vi.stubEnv(ACCESS_KEY_ENV, "test-access-key");
    vi.stubEnv(SECRET_KEY_ENV, "test-secret-key-for-offline-presign");
    vi.stubEnv("NODE_ENV", "production");

    const draftWeek = {
      version: 1,
      meta: {
        program: "storytime",
        shape: "storytime-week",
        level: 2,
        week: 1,
        key: "st2/1",
        title: "Offline Sign Check",
        status: "draft",
      },
      focus: {},
      books: [],
      song: {
        title: "Song",
        lines: [{ text: "Hello", part: "verse", gesture: "wave" }],
        audio: "l2/media/w01/song.mp3",
      },
    };

    const signed = await signWeekMedia(draftWeek, {
      mediaBase: VALID_PRIVATE_BUCKET,
      learnerView: false,
      expiresIn: 7200,
      weekScope: { level: 2, week: 1 },
    });

    const url = new URL(signed["l2/media/w01/song.mp3"]);
    expect(url.origin).toBe("https://storage.googleapis.com");
    expect(url.pathname).toBe("/storytime-app-media/l2/media/w01/song.mp3");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });

  it("rejects invalid week payloads, path traversal strings, and out-of-week object keys", async () => {
    const storage = stubStorage();
    const baseOpts = {
      mediaBase: VALID_PRIVATE_BUCKET,
      learnerView: false,
      expiresIn: 120,
      weekScope: { level: 2, week: 1 },
      storage,
    };

    await expect(signWeekMedia({ invalid: true }, baseOpts)).rejects.toThrow(
      "Invalid Storytime week",
    );

    // A string ending in a media extension with parent traversal inside a prose field
    // passes weekSchema but MUST be rejected by mediaFilesOf before signing.
    const traversalWeek = {
      ...weekOne,
      meta: { ...weekOne.meta, title: "../l2/media/w02/escape.mp3" },
    };
    await expect(signWeekMedia(traversalWeek, baseOpts)).rejects.toThrow(
      "leaves the folder of the week",
    );

    // Valid relative mediaPath pointing to another week is blocked by weekScope.
    const crossWeek = {
      ...weekOne,
      print: { handout: "l2/media/w02/handout.pdf" },
    };
    await expect(signWeekMedia(crossWeek, baseOpts)).rejects.toThrow(
      "The requested media is outside the authorized week",
    );

    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it("skips approval.* prose fields even when approval text mentions a filename", async () => {
    const storage = stubStorage();
    const weekWithApprovalFilename = {
      ...weekOne,
      approval: {
        text: {
          status: "approved",
          date: "2026-08-01",
          words: "Approved after reviewing ../editorial-notes.pdf",
        },
      },
    };

    const signed = await signWeekMedia(weekWithApprovalFilename, {
      mediaBase: VALID_PRIVATE_BUCKET,
      learnerView: false,
      expiresIn: 120,
      weekScope: { level: 2, week: 1 },
      storage,
    });

    expect(Object.keys(signed)).not.toContain(
      "Approved after reviewing ../editorial-notes.pdf",
    );
    expect(Object.keys(signed).length).toBeGreaterThan(1);
  });
});

describe("tutor-access origin, destination, and fail-closed guards", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
    vi.stubEnv("STORYTIME_TUTOR_LAUNCH_ORIGINS", "https://students.example.test, http://insecure.example.test");
    vi.stubEnv("STORYTIME_TUTOR_STUDENT_ORIGIN", "https://students.example.test");
    vi.stubEnv("STORYTIME_TUTOR_TEACHER_ORIGIN", "https://teachers.example.test");
    vi.stubEnv("STORYTIME_TUTOR_API_ORIGIN", "https://learning.example.test");
    vi.stubEnv("STORYTIME_SERVICE_SECRET", "service-secret");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("enforces HTTPS in production and restricts HTTP to loopback in non-production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(trustedOrigin("https://students.example.test")).toBe(true);
    expect(trustedOrigin("http://localhost:3104")).toBe(true);
    expect(trustedOrigin("http://127.0.0.1:3104")).toBe(true);
    expect(trustedOrigin("http://[::1]:3104")).toBe(true);
    expect(trustedOrigin("http://students.example.test")).toBe(false);
    expect(trustedOrigin("https://students.example.test/path")).toBe(false);
    expect(trustedOrigin("not-a-url")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    expect(trustedOrigin("http://localhost:3104")).toBe(false);
    expect(trustedOrigin("https://students.example.test")).toBe(true);
  });

  it("rejects null, unlisted, or untrusted launch origins", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(allowedLaunchOrigin(null)).toBe(false);
    expect(allowedLaunchOrigin("null")).toBe(false);
    expect(allowedLaunchOrigin("http://insecure.example.test")).toBe(false);
    expect(allowedLaunchOrigin("https://evil.example.test")).toBe(false);
    expect(allowedLaunchOrigin("https://students.example.test")).toBe(true);
  });

  it("builds secure host cookie strings and role-scoped class return URLs", () => {
    expect(grantCookie("tok", 300)).toBe(
      `${TUTOR_COOKIE}=tok; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=300`,
    );

    vi.stubEnv("STORYTIME_TUTOR_STUDENT_ORIGIN", "http://untrusted.example.test");
    expect(() =>
      tutorClassUrl({ role: "student", classId: "c1", cycleId: "cy1" }),
    ).toThrow(TutorUnavailable);

    vi.stubEnv("STORYTIME_TUTOR_TEACHER_ORIGIN", "");
    expect(() =>
      tutorClassUrl({ role: "tutor", classId: "c1", cycleId: "cy1" }),
    ).toThrow(TutorUnavailable);
  });

  it("constructs safe relative destinations for student day, teacher without day, and week 8 review", () => {
    const baseLaunch: TutorLaunch = {
      userId: "u1",
      role: "student",
      classId: "class-1",
      cycleId: "cycle-1",
      level: 2,
      unit: 1,
      weeks: [1, 2],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      grant: VALID_TOKEN,
      locale: "en",
      week: 1,
    };

    expect(tutorDestination({ ...baseLaunch, day: 2 })).toBe("/en/tutor/st/2/1?day=2");
    expect(tutorDestination({ ...baseLaunch, role: "tutor" })).toBe("/en/tutor/teacher/2/1");
    expect(tutorDestination({ ...baseLaunch, role: "tutor", part: "decodable" })).toBe(
      "/en/tutor/st/2/1?part=decodable",
    );
    expect(tutorDestination({ ...baseLaunch, week: 8 })).toBe("/en/tutor/review");
  });

  it("fails closed on malformed tokens, disabled flag, missing secret, and 5xx upstream errors", async () => {
    expect(await redeemLaunch("short")).toBeNull();
    expect(await readTutorAccess(undefined)).toBeNull();
    expect(await readTutorAccess("bad-token")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "0");
    expect(await redeemLaunch(VALID_TOKEN)).toBeNull();
    expect(await completeTutorPart(VALID_TOKEN, 1, "song")).toBe(false);

    vi.stubEnv("STORYTIME_TUTOR_ENABLED", "1");
    vi.stubEnv("STORYTIME_SERVICE_SECRET", "");
    await expect(readTutorAccess(VALID_TOKEN)).rejects.toThrow(TutorUnavailable);

    vi.stubEnv("STORYTIME_SERVICE_SECRET", "service-secret");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(readTutorAccess(VALID_TOKEN)).rejects.toThrow(TutorUnavailable);
  });
});
