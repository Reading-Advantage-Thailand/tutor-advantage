import manifest from "./lessonGameArtManifest.json";

const versionedPaths = new Map<string, string>(Object.entries(manifest));

/** Resolve only replaced Lesson Arcade art; other game assets keep their existing URLs. */
export function lessonGameArtPath(src: string): string {
  return versionedPaths.get(src) ?? src;
}
