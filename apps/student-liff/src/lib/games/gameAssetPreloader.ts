import { getArcadePreloadAssets, isLessonArcadeGame } from "@tutor-advantage/lesson-arcade";
import { withBasePath } from "@/lib/games/basePath";
import { lessonGameArtPath } from "./lessonGameArtPath";

const imageCache = new Map<string, Promise<HTMLImageElement> | HTMLImageElement>();

// Phones in class drop the odd request, so one failure must not end the game.
const IMAGE_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [700, 2_000];

function requestImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => {
      image.onload = null;
      image.onerror = null;
      reject(new Error(`Timed out loading ${src}`));
    }, IMAGE_TIMEOUT_MS);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`Failed to load ${src}`));
    };
    image.src = src;
  });
}

async function requestImageWithRetry(src: string): Promise<HTMLImageElement> {
  for (const delayMs of RETRY_DELAYS_MS) {
    try {
      return await requestImage(src);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return requestImage(src);
}

export function loadGameImage(src: string): Promise<HTMLImageElement> {
  const resolvedSrc = withBasePath(lessonGameArtPath(src));
  const cached = imageCache.get(resolvedSrc);

  if (cached instanceof HTMLImageElement) {
    return Promise.resolve(cached);
  }

  if (cached) {
    return cached;
  }

  const promise = requestImageWithRetry(resolvedSrc).then(
    (image) => {
      imageCache.set(resolvedSrc, image);
      return image;
    },
    (error) => {
      // Forget the failure so the game's retry button really tries again.
      imageCache.delete(resolvedSrc);
      throw error;
    },
  );

  imageCache.set(resolvedSrc, promise);
  return promise;
}

export function getCachedGameImage(src: string): HTMLImageElement | null {
  const cached = imageCache.get(withBasePath(lessonGameArtPath(src)));
  return cached instanceof HTMLImageElement ? cached : null;
}

export function preloadGameAssets(gameId?: string | null) {
  if (!isLessonArcadeGame(gameId)) return Promise.resolve([]);
  const paths = getGameAssetPaths(gameId);
  return Promise.allSettled(paths.map((path) => loadGameImage(path)));
}

export function getGameAssetPaths(gameId: string): readonly string[] {
  if (!isLessonArcadeGame(gameId)) return [];
  const landscape = typeof window === "undefined" || !window.matchMedia
    ? false
    : window.matchMedia("(min-width: 700px) and (orientation: landscape)").matches;
  return getArcadePreloadAssets(gameId, landscape);
}
