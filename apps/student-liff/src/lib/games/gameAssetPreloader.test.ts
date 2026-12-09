// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getArcadeAsset, getArcadePreloadAssets, LESSON_ARCADE_IDS } from "@tutor-advantage/lesson-arcade";

import { getGameAssetPaths, loadGameImage } from "./gameAssetPreloader";
import manifest from "./lessonGameArtManifest.json";
import { lessonGameArtPath } from "./lessonGameArtPath";

const versionedAssets = Object.entries<string>(manifest);
const PUBLIC_DIRS = [
  path.resolve(process.cwd(), "apps/student-liff/public"),
  path.resolve(process.cwd(), "apps/tutor-pwa/public"),
];

describe("game asset paths", () => {
  it.each(LESSON_ARCADE_IDS)(
    "%s lists images that exist in both apps",
    (gameId) => {
      const paths = getGameAssetPaths(gameId);
      expect(paths).toEqual(getArcadePreloadAssets(gameId, false));
      const urls = new Set([...paths, ...getArcadePreloadAssets(gameId, true), getArcadeAsset(gameId, "cover")]);
      for (const file of urls) {
        expect(file.startsWith(`/games/v3/${gameId}/`)).toBe(true);
        for (const dir of PUBLIC_DIRS) expect(existsSync(path.join(dir, file)), `${dir}${file}`).toBe(true);
        expect(readFileSync(path.join(PUBLIC_DIRS[0], file)).equals(readFileSync(path.join(PUBLIC_DIRS[1], file))), file).toBe(true);
      }
    },
  );

  it("ships different Rune Match endings in both apps without preloading them during play", () => {
    const endings = ["victory", "defeat"].map(stem => getArcadeAsset("rune-match", stem));
    const preload = getGameAssetPaths("rune-match");
    const images = endings.map(asset => {
      expect(preload).not.toContain(asset);
      const [student, teacher] = PUBLIC_DIRS.map(dir => readFileSync(path.join(dir, asset)));
      expect(student.equals(teacher)).toBe(true);
      expect(student.toString("ascii", 8, 12)).toBe("WEBP");
      return student;
    });
    expect(images[0].equals(images[1])).toBe(false);
  });

  it("ships the same versioned images and mapping in both apps", () => {
    const tutorManifest = path.resolve(process.cwd(), "apps/tutor-pwa/src/lib/games/lessonGameArtManifest.json");
    expect(JSON.parse(readFileSync(tutorManifest, "utf8"))).toEqual(manifest);

    for (const [legacy, versioned] of versionedAssets) {
      expect(lessonGameArtPath(legacy)).toBe(versioned);
      expect(lessonGameArtPath(versioned)).toBe(versioned);

      const student = readFileSync(path.join(PUBLIC_DIRS[0], versioned));
      const tutor = readFileSync(path.join(PUBLIC_DIRS[1], versioned));
      expect(tutor.equals(student), versioned).toBe(true);
      expect(student.toString("ascii", 8, 12), versioned).toBe("WEBP");
    }

    const cover = "/games/cover/dragon-flight-cover.webp";
    expect(lessonGameArtPath(cover)).toBe(cover);
  });
});

describe("loadGameImage", () => {
  let outcomes: ("ok" | "error" | "hang")[];
  let created = 0;
  let requested: string[];

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      requested.push(value);
      const outcome = outcomes[created++] ?? "ok";
      if (outcome === "ok") setTimeout(() => this.onload?.(), 0);
      if (outcome === "error") setTimeout(() => this.onerror?.(), 0);
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    created = 0;
    requested = [];
    vi.stubGlobal("Image", FakeImage);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a failed request and resolves", async () => {
    outcomes = ["error", "ok"];
    const promise = loadGameImage("/games/test/retry.webp");
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toBeInstanceOf(FakeImage);
    expect(created).toBe(2);
  });

  it("reuses the same request for a replaced asset and its versioned URL", async () => {
    const [legacy, versioned] = versionedAssets[0];
    outcomes = ["ok"];
    const first = loadGameImage(legacy);
    const second = loadGameImage(versioned);
    expect(first).toBe(second);
    expect(requested).toEqual([versioned]);
    await vi.runAllTimersAsync();
    await expect(first).resolves.toBeInstanceOf(FakeImage);
  });

  it("gives up after three tries, then a later call starts again", async () => {
    outcomes = ["error", "error", "error", "ok"];
    const failed = loadGameImage("/games/test/fail.webp");
    const assertion = expect(failed).rejects.toThrow("Failed to load");
    await vi.runAllTimersAsync();
    await assertion;
    expect(created).toBe(3);

    const retried = loadGameImage("/games/test/fail.webp");
    await vi.runAllTimersAsync();
    await expect(retried).resolves.toBeInstanceOf(FakeImage);
    expect(created).toBe(4);
  });

  it("treats a stalled request as a failure", async () => {
    outcomes = ["hang", "ok"];
    const promise = loadGameImage("/games/test/stall.webp");
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toBeInstanceOf(FakeImage);
    expect(created).toBe(2);
  });
});
