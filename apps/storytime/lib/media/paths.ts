/** One media path that a week names, with the field path that holds it. */
export interface WeekMediaPath {
  /** The field path inside the week, for example `books.0.pages.1.image.file`. */
  path: string;
  /** The file that the path holds. */
  file: string;
}

/** The file extensions that a media path ends with. */
const MEDIA_EXTENSION = /\.(mp3|wav|m4a|aac|ogg|opus|mp4|m4v|webm|mov|jpg|jpeg|png|webp|gif|svg|pdf)$/i;

/**
 * Lists every media path that a week names, with the field path that holds it (finding F13).
 *
 * The walk reads every string of the week, so a media path in a field that the media list does
 * not read still shows up. The list of the media paths of a week is the proof that the media
 * list covers them.
 * @param week The week, or a value of another shape.
 * @returns One entry per media path, in the order of the walk.
 */
export function mediaPathsOf(week: unknown): WeekMediaPath[] {
  const found: WeekMediaPath[] = [];
  const walk = (value: unknown, path: string[]): void => {
    if (typeof value === "string") {
      if (MEDIA_EXTENSION.test(value)) found.push({ path: path.join("."), file: value });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry, index) => walk(entry, [...path, String(index)]));
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, entry] of Object.entries(value)) walk(entry, [...path, key]);
    }
  };
  walk(week, []);
  return found;
}
