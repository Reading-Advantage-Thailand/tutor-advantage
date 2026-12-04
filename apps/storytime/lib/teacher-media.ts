import type { StorytimeWeek } from "./contracts/week";

/**
 * The media of one lesson step (plan task 4.4, rule D1).
 *
 * The week file holds no field that marks a step with media, and the `materials` list of a step
 * holds free text. Rule D1 reads one table: a step opens a player when one `materials` entry
 * starts with a fixed key and ends with `: "<title>"`, and that title names a media object of the
 * same week.
 *
 * The table holds four keys. The key `karaoke videos` opens the song of the week, and the keys
 * `book audio`, `big book or screen`, and `small books` open a book of the week. The kind comes
 * from that book, so `small books` with a decodable title opens the decodable. The entry may end
 * with one parenthetical note after the closing quote (for example ` (Sprout band)`); an entry
 * with two quoted titles, or with two notes, opens nothing. Every other entry opens nothing. The
 * rule takes the first matching entry of the list, and it never reads a step id.
 *
 * The rule lives in one function, so a later field of Workbooks changes this module and its test
 * rows in one commit.
 */

/** The kind of the media part that a step opens. */
export type StepMediaKind = "song" | "readalong" | "decodable";

/**
 * Reads the part that a day opens: the kind of the first step of that day with a media part
 * under rule D1 (`readalong` opens `book`, `decodable` opens `decodable`, `song` opens `song`).
 * A day with no script, or with no step that opens a player, opens the home view.
 * @param day The day number, or `null` for no day.
 * @param week The week.
 * @returns The part of the day, or `null` for the home view.
 */
export function dayPartOf(day: number | null, week: StorytimeWeek): "book" | "decodable" | "song" | null {
  if (day === null) return null;
  const script = week.scripts.find((entry) => entry.day === day);
  if (!script) return null;
  for (const step of script.steps) {
    const media = stepMediaOf(step, week);
    if (!media) continue;
    if (media.kind === "readalong") return "book";
    if (media.kind === "decodable") return "decodable";
    return "song";
  }
  return null;
}

/** The media part that one step opens. */
export interface StepMedia {
  /** The part that the player shows. */
  kind: StepMediaKind;
  /** The title of the song or the book, as the week holds it. */
  title: string;
  /** The media files of the part, primary file first. */
  files: string[];
}

/** One step of a lesson day. */
type LessonStep = StorytimeWeek["scripts"][number]["steps"][number];

/** One book of a week. */
type WeekBook = StorytimeWeek["books"][number];

/** The song of a week. */
type WeekSong = NonNullable<StorytimeWeek["song"]>;

/** The key of the materials entry that opens the song. */
const SONG_KEY = "karaoke videos";

/** The key of the materials entry that opens a book, in every form that the week files use. */
const BOOK_KEYS = ["book audio", "big book or screen", "small books"] as const;

/** The pattern of the title at the end of a materials entry, with one optional parenthetical
 * note after the closing quote. Two quoted titles, and two notes, match nothing. */
const TITLE_PATTERN = /: "([^"]*)"\s*(?:\([^)]*\))?\s*$/;

/**
 * Reads the title at the end of one materials entry.
 * @param entry The materials entry.
 * @returns The title, or `null` when the entry ends with no quoted title.
 */
function titleOf(entry: string): string | null {
  const match = TITLE_PATTERN.exec(entry);
  if (!match) return null;
  const title: string = match[1];
  return title;
}

/**
 * Lists the media files of the song, primary file first. The class screen is 1920x1080, so the
 * phone pair of the song stays out of the list.
 * @param song The song of the week.
 * @returns The media files of the song.
 */
function songFiles(song: WeekSong): string[] {
  const files: string[] = [];
  for (const file of [song.video, song.audio, song.poster]) {
    if (file) files.push(file);
  }
  return files;
}

/**
 * Lists the media files of one book, primary file first.
 * @param book The book of the week.
 * @returns The media files of the book.
 */
function bookFiles(book: WeekBook): string[] {
  const files: string[] = [];
  if (book.audio.file) files.push(book.audio.file);
  if (book.audio.slowFile) files.push(book.audio.slowFile);
  return files;
}

/**
 * Finds the media part that one step opens (rule D1).
 *
 * The function reads the `materials` list of the step, the fixed key at the start of an entry,
 * and the quoted title at its end. It never reads a step id, so a rename of a step keeps its
 * media.
 * @param step The step of a lesson day.
 * @param week The week of the step.
 * @returns The media part of the step, or `null` when the step opens no player.
 */
export function stepMediaOf(step: LessonStep, week: StorytimeWeek): StepMedia | null {
  for (const entry of step.materials) {
    const title = titleOf(entry);
    if (title === null) continue;
    if (entry.startsWith(SONG_KEY)) {
      const song = week.song;
      if (!song || song.title !== title) continue;
      return { kind: "song", title, files: songFiles(song) };
    }
    for (const key of BOOK_KEYS) {
      if (!entry.startsWith(key)) continue;
      const book = week.books.find((candidate) => candidate.title === title);
      if (!book) continue;
      return { kind: book.kind, title, files: bookFiles(book) };
    }
  }
  return null;
}

/**
 * Reports whether the media part of a step holds a signed URL.
 *
 * Every media URL of the app is a signed URL, so a part with no signed URL opens no player.
 * @param media The media part of a step.
 * @param mediaUrls The signed URLs of the week.
 * @returns `true` when the primary file of the part holds a signed URL.
 */
export function hasSignedMedia(media: StepMedia, mediaUrls: Record<string, string>): boolean {
  const [primary] = media.files;
  if (!primary) return false;
  if (!Object.hasOwn(mediaUrls, primary)) return false;
  return mediaUrls[primary] !== "";
}
