/**
 * The Storytime week contract (plan task 2.2, spec FR-3).
 *
 * It follows Workbooks `StorytimeWeekSchema` version 1
 * (`~/Desktop/Workbooks/dashboard/lib/storytime/schema.ts`) for the fields that the app reads.
 * Workbooks can add fields. The parser accepts additions and keeps only the teaching contract
 * so that editorial data does not enter a browser payload or a media signature. A published
 * week needs one book of each kind and an image entry on every page. A wrong version, a
 * time out of order, a key that does not match the level and week, and a media path that leaves
 * the content folder fail with their field path.
 *
 * The server validates release approvals. The classroom only consumes the loop status.
 *
 * The seven A-42 fields (spec FR-13) are read schemas: `blendDrill`, `soundLoop`, `sightWords`,
 * `loopMinutes`, `questions`, `recall`, and the loops approval part. Their limits follow the
 * Workbooks hand-off. The app checks the recall count and the question page and word only
 * when the loops part is approved.
 */
import { z } from "zod";
import { loopsApproved, STORYTIME_LOOPS_PART } from "../loops";
import { LEVEL_MAX, WEEK_MAX } from "./limits";

export { loopsApproved, STORYTIME_LOOPS_PART };

/** The longest media path that the contract accepts. */
const MEDIA_PATH_MAX = 200;

/**
 * A media path relative to the Storytime content folder.
 *
 * The path becomes a file path or a URL in a later phase, so it is an allowlist: letters, digits,
 * dot, dash, and underscore in segments that a slash separates. A URL, a drive, an absolute path,
 * a backslash, a control byte, an empty segment, a `.` or `..` segment, and a long name fail.
 */
export const mediaPath = z
  .string()
  .min(1)
  .refine((path) => path.length <= MEDIA_PATH_MAX, {
    message: `a media path holds at most ${MEDIA_PATH_MAX} characters`,
  })
  .refine((path) => /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(path), {
    message: "a media path holds letters, digits, dot, dash, underscore, and slash between names",
  })
  .refine((path) => !path.split("/").includes(".."), {
    message: "a media path holds no parent segment",
  })
  .refine((path) => !path.split("/").includes("."), {
    message: "a media path holds no current-directory segment",
  });

/**
 * The name of a recording of the phoneme bank (G3).
 *
 * Every drill clip and every recall clip is a recording of the bank. The name is
 * `phonemes/daniel/<NN>-<label>.mp3`, and the label holds lower-case letters and dashes. The rule
 * is one constant, next to the media path rule, and the receiver uses it for the media list.
 */
export const PHONEME_CLIP_PATTERN = /^phonemes\/daniel\/[0-9]{2}-[a-z]+(-[a-z]+)*\.mp3$/;

/**
 * A recording of the phoneme bank, relative to the content folder.
 *
 * The path must hold the media path rule and the name rule of the bank.
 */
const phonemeClipPath = mediaPath.refine((path) => PHONEME_CLIP_PATTERN.test(path), {
  message: "a clip of the phoneme bank holds the name phonemes/daniel/<NN>-<label>.mp3",
});

/** English text with its Thai. An empty Thai string means "not yet". */
const biText = z
  .object({
    en: z.string().min(1),
    th: z.string().default(""),
  });

/** A picture of a book page, a song line, a cover, or a family word. */
export const imageSchema = z
  .object({
    prompt: z.string().min(1).optional(),
    characters: z.array(z.string().min(1)).default([]),
    caption: z.string().default(""),
    /** The final picture, relative to the content folder. */
    file: mediaPath.optional(),
  })
  .transform(({ file, caption }) => ({ file, caption }));

/** One word of a sentence timing. */
export const wordTimingSchema = z
  .object({
    word: z.string(),
    start: z.number().min(0).finite(),
    end: z.number().min(0).finite(),
  });

/** One sentence of a book audio, with its 1-based page for a book. */
export const sentenceTimepointSchema = z
  .object({
    sentence: z.string(),
    startTime: z.number().min(0).finite(),
    endTime: z.number().min(0).finite(),
    words: z.array(wordTimingSchema).default([]),
    page: z.number().int().min(1).optional(),
  });

/** The longest key of a word clip map. */
const WORD_CLIP_KEY_MAX = 40;

/**
 * The key of a word clip map: the lower-case audio word. The key is an allowlist, and a name that
 * `Object.prototype` holds (`constructor`) fails, so a lookup by a book word never reaches an
 * inherited property.
 */
const wordClipKey = z
  .string()
  .max(WORD_CLIP_KEY_MAX)
  .regex(/^[a-z]+(['-][a-z]+)*$/, { message: "a word clip key is a lower-case word" })
  .refine((key) => !(key in Object.prototype), { message: "a word clip key names no inherited property" });

/**
 * The key of a sentence clip map: the 1-based page number as a string.
 *
 * The key is an allowlist, so a key that names no page fails. A page number with a leading zero
 * fails too, because the page number of the app holds no zero.
 */
const sentenceClipKey = z
  .string()
  .regex(/^[1-9][0-9]*$/, { message: "a sentence clip key is the page number of the clip" });

/**
 * One entry of the array form of the sentence clips: the text of the sentence and the whole clip
 * file of that sentence.
 *
 * The Workbooks package holds one entry per decodable page, with the sentence equal to the text
 * of the page. The entry holds no page number, because the page follows from the sentence.
 */
export const sentenceClipEntrySchema = z
  .object({
    /** The text of the sentence, as it stands on the page. */
    sentence: z.string().min(1),
    /** The whole clip file of that sentence, relative to the content folder. */
    file: mediaPath,
  });

/**
 * The sentence clips of a book: the map form (the page number to the clip file) or the array form
 * (one `{ sentence, file }` entry per page).
 *
 * The map form stays valid, because the finding 2b rows use it. The array form is the shape of
 * the Workbooks hand-off. The default is the empty map.
 */
const sentenceClipsSchema = z
  .union([z.record(sentenceClipKey, mediaPath), z.array(sentenceClipEntrySchema)])
  .default({});

/** The audio of a book: the narration, the real slow reading, and the clip of each word. */
export const bookAudioSchema = z
  .object({
    voice: z.string().optional(),
    file: mediaPath.optional(),
    sentences: z.array(sentenceTimepointSchema).default([]),
    slowFile: mediaPath.optional(),
    slowSentences: z.array(sentenceTimepointSchema).default([]),
    /** The lower-case word to the clip file of that word; a tap on a word plays its own clip. */
    wordClips: z.record(wordClipKey, mediaPath).default({}),
    /**
     * The whole clip of the sentence of a page.
     *
     * The clip is a whole file, so a sentence button plays it from its start (finding 2 of
     * task 6.2). A page with no clip holds no entry, and the page shows no button.
     *
     * The map form holds the page number to the clip file. The array form holds one
     * `{ sentence, file }` entry per page, and the contract reads the page of every entry from
     * the text of the page.
     */
    sentenceClips: sentenceClipsSchema,
  });

/** One page of a book. */
export const bookPageSchema = z
  .object({
    text: z.string().min(1),
    image: imageSchema.optional(),
  });

/** The "Sounds in this book" page of a decodable. */
export const soundsPageSchema = z
  .object({
    element: z.string().min(1),
    words: z.array(z.string().min(1)).default([]),
    tricky: z.array(z.string().min(1)).default([]),
  });

/** One question of a read-along book, with the page and the word of its answer. */
export const bookQuestionSchema = z
  .object({
    /** The question word: who, what, or where. Each kind appears once. */
    kind: z.enum(["who", "what", "where"]),
    /** The question line. The Thai prompt is `ask.th`. */
    ask: biText,
    /** The 1-based reader page and the picture word on that page. */
    answer: z.object({ page: z.number().int(), word: z.string().min(1) }),
  });

/** The three questions of a read-along book, one of each kind. */
const bookQuestionsSchema = z
  .array(bookQuestionSchema)
  .length(3)
  .refine((questions) => new Set(questions.map((question) => question.kind)).size === 3, {
    message: "each question kind appears once",
  });

/** One book of a week before the sentence clips are read: the read-along and the decodable. */
const bookBodySchema = z
  .object({
    kind: z.enum(["readalong", "decodable"]),
    /** A decodable of a week before the first vowel: one picture word on each page. */
    soundBook: z.boolean().optional(),
    title: z.string().min(1),
    cover: imageSchema.optional(),
    pages: z.array(bookPageSchema).min(1),
    soundsPage: soundsPageSchema.optional(),
    backWords: z.array(z.string().min(1)).default([]),
    /** Names that the reader learns as whole words. */
    names: z.array(z.string().min(1)).default([]),
    audio: bookAudioSchema.prefault({}),
    /** The three comprehension questions of a read-along book (spec FR-13). */
    questions: bookQuestionsSchema.optional(),
  });

/** One book of a week with the sentence clips read: the read-along and the decodable. */
export type StorytimeBookBody = z.infer<typeof bookBodySchema>;

/**
 * Matches the entries of the array form of the sentence clips to the pages of a book.
 *
 * A page takes the first entry, in array order and not yet taken by an earlier page, whose
 * trimmed sentence equals the trimmed text of the page. A repeated sentence therefore takes its
 * entries in order, and the order of the entries with different texts does not matter.
 * @param entries The entries of the array form.
 * @param pages The pages of the book.
 * @returns The page number to clip file map, and the sentences that no page takes.
 */
function matchSentenceClips(
  entries: Array<{ sentence: string; file: string }>,
  pages: Array<{ text: string }>,
): { clips: Record<string, string>; untaken: string[] } {
  const clips: Record<string, string> = {};
  const taken = new Set<number>();
  pages.forEach((page, pageIndex) => {
    const text = page.text.trim();
    const index = entries.findIndex(
      (entry, entryIndex) => !taken.has(entryIndex) && entry.sentence.trim() === text,
    );
    if (index < 0) return;
    taken.add(index);
    clips[String(pageIndex + 1)] = entries[index]!.file;
  });
  const untaken = entries
    .filter((entry, index) => !taken.has(index))
    .map((entry) => entry.sentence);
  return { clips, untaken };
}

/**
 * Reports the faults of the array form of the sentence clips of a book.
 *
 * The array form holds the clips of the sentences of the book, and the rule depends on the kind
 * of the book.
 *
 * The read-along book holds the clips of its narration: one entry per sentence of
 * `audio.sentences`, in the order of the sentences, and the entry of a sentence holds the text of
 * that sentence (Workbooks decision L9). A read-along page may hold two sentences, so the page
 * cannot name the clip of a sentence, and the narration names it.
 *
 * The decodable book holds the clips of its pages: each page takes the first entry, in array
 * order and not yet taken by an earlier page, whose trimmed sentence equals the trimmed text of
 * the page (finding 2b). A decodable page shows one sentence, and a page may hold no clip. An
 * entry that no page takes is reported and not dropped, because a clip that no page shows is a
 * clip that the app never plays (task 6.2, round 3).
 *
 * The clip files of a book are unique, so one file plays one sentence.
 * @param book The book of the week.
 * @param ctx The refinement context.
 */
function checkSentenceClips(book: StorytimeBookBody, ctx: z.RefinementCtx): void {
  const clips = book.audio.sentenceClips;
  if (!Array.isArray(clips)) return;
  const sentences = book.audio.sentences;
  const files = new Set<string>();
  for (const entry of clips) {
    if (files.has(entry.file)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["audio", "sentenceClips"],
        message: `the clip file ${entry.file} is named twice`,
      });
    }
    files.add(entry.file);
  }
  if (book.kind === "readalong") {
    if (clips.length !== sentences.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["audio", "sentenceClips"],
        message: `the sentence clips hold ${clips.length} entries and the narration holds ${sentences.length} sentences`,
      });
      return;
    }
    clips.forEach((entry, index) => {
      const text = entry.sentence.trim();
      const spoken = sentences[index]!.sentence.trim();
      if (text === spoken) return;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["audio", "sentenceClips", index, "sentence"],
        message: `the sentence clip ${index + 1} holds the sentence ${text} and the narration holds the sentence ${spoken}`,
      });
    });
    return;
  }
  if (clips.length > sentences.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["audio", "sentenceClips"],
      message: `the sentence clips hold ${clips.length} entries and the narration holds ${sentences.length} sentences`,
    });
  }
  const { untaken } = matchSentenceClips(clips, book.pages);
  for (const sentence of untaken) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["audio", "sentenceClips"],
      message: `no page of the book holds the sentence ${sentence}`,
    });
  }
}

/**
 * The audio of a book whose sentence clips hold the page number to clip file map.
 */
export type StorytimeBookAudio = {
  [K in keyof StorytimeBookBody["audio"]]: K extends "sentenceClips"
    ? Record<string, string>
    : StorytimeBookBody["audio"][K];
};

/**
 * A book whose sentence clips hold the page number to clip file map.
 */
export type StorytimeBook = {
  [K in keyof StorytimeBookBody]: K extends "audio" ? StorytimeBookAudio : StorytimeBookBody[K];
};

/**
 * Reads the sentence clips of a book into its map.
 *
 * The map form stays as it is. The array form of a decodable book holds the page number to the
 * clip file, because a decodable page shows one sentence and the page names it. The array form
 * of a read-along book holds the one-based sentence number to the clip file, because a read-along
 * page may hold two sentences and the page cannot name the clip of a sentence.
 * @param book The book of the week.
 * @returns The book with the sentence clips read.
 */
function readSentenceClips(book: StorytimeBookBody): StorytimeBook {
  const clips = book.audio.sentenceClips;
  const read = Array.isArray(clips)
    ? book.kind === "readalong"
      ? Object.fromEntries(clips.map((entry, index) => [String(index + 1), entry.file]))
      : matchSentenceClips(clips, book.pages).clips
    : (clips as Record<string, string>);
  return { ...book, audio: { ...book.audio, sentenceClips: read } };
}

/** One book of a week: the read-along and the decodable. */
export const bookSchema = bookBodySchema.superRefine(checkSentenceClips);

/** The sound of the week and its action. */
export const elementSchema = z
  .object({
    id: z.string().min(1),
    graphemes: z.array(z.string().min(1)).min(1),
    sound: z.string().min(1),
    action: biText.optional(),
    /** Daniel's recording of the sound, relative to the content folder. */
    audio: mediaPath.optional(),
  });

/** A picture word of the week's family. */
export const familyWordSchema = z
  .object({
    word: z.string().min(1),
    image: imageSchema.optional(),
  });

/** What the week teaches. */
export const focusSchema = z
  .object({
    /** Absent in the listening weeks and in the review weeks. */
    element: elementSchema.optional(),
    paSkill: biText.optional(),
    trickyWords: z.array(z.string().min(1)).default([]),
    /**
     * The lower-case word to the whole clip file of that tricky word.
     *
     * The key is the lower-case word, so a week that writes the tricky word `I` holds the clip
     * under the key `i`. A tricky word with no clip stays plain text.
     */
    trickyWordClips: z.record(wordClipKey, mediaPath).default({}),
    frame: z.string().optional(),
    family: z
      .object({
        name: biText.optional(),
        words: z.array(familyWordSchema).default([]),
        max: z.number().int().min(8).max(10).default(8),
        /** The lower-case word to the whole clip file of that family word. */
        wordClips: z.record(wordClipKey, mediaPath).default({}),
      })
      .optional(),
    wordWall: z.array(z.string().min(1)).default([]),
  });

/** The 1-minute sound game of the five days. */
export const openingSchema = z
  .object({
    pa: z.array(biText).length(5),
    audio: z.array(z.array(mediaPath)).length(5).optional(),
    /** The lower-case word to the whole clip file of that word of a prompt. */
    wordClips: z.record(wordClipKey, mediaPath).default({}),
  });

/** One line of the song, as it is sung. */
export const songLineSchema = z
  .object({
    text: z.string().min(1),
    part: z.enum(["verse", "chorus"]),
    /** One of the 24 named gestures. */
    gesture: z.string().min(1),
    image: imageSchema.optional(),
    /** A repeated line shows the picture of an earlier line: its 0-based index. */
    imageOf: z.number().int().min(0).optional(),
    note: biText.optional(),
    bubble: z.object({ kind: z.literal("thought"), prop: z.string().min(1) }).optional(),
    pop: z.string().min(1).optional(),
  });

/** The song of the week and its media files. */
export const songSchema = z
  .object({
    title: z.string().min(1),
    lines: z.array(songLineSchema).min(1),
    audio: mediaPath.optional(),
    video: mediaPath.optional(),
    videoPhone: mediaPath.optional(),
    poster: mediaPath.optional(),
    posterPhone: mediaPath.optional(),
    karaoke: mediaPath.optional(),
    /**
     * The seconds that a video starts the song after `audio`. The lyric lines light from the
     * video time minus this value; the audio-only fallback uses 0.
     */
    videoLeadInSeconds: z.number().min(0).max(30).default(0),
    /** One entry per sung line, with its word times. */
    times: z.array(sentenceTimepointSchema).default([]),
  });

/** The four headings of a teacher note. */
export const noteSchema = z
  .object({
    teacherActions: z.array(z.string().min(1)).default([]),
    teacherLanguage: z.array(z.string().min(1)).default([]),
    studentActions: z.array(z.string().min(1)).default([]),
    watchFor: z.array(z.string().min(1)).default([]),
  });

/**
 * One word of the oral blend drill of a step.
 *
 * The sound labels are the sounds of the bank in the form `/n/`. The recordings of the sounds,
 * when the week holds them, come in the order of the sound list.
 */
export const blendDrillWordSchema = z
  .object({
    word: z.string().min(1),
    /** 2 to 4 sound labels. */
    sounds: z.array(z.string().min(1)).min(2).max(4),
    /** The recordings of the sounds, in the order of `sounds`. */
    audio: z.array(phonemeClipPath).optional(),
  })
  .superRefine((word, ctx) => {
    if (!word.audio || word.audio.length === word.sounds.length) return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["audio"],
      message: `the clip list holds ${word.audio.length} clips and the sound list holds ${word.sounds.length}`,
    });
  });

/** The oral blend drill of a step (spec FR-13). */
export const blendDrillSchema = z
  .object({
    /** 3 to 5 drill words. */
    words: z.array(blendDrillWordSchema).min(3).max(5),
    /** The teacher models the word. */
    model: biText,
    /** The teacher leads the class. */
    lead: biText,
    /** The teacher tests the class. */
    test: biText,
    /** How many times the class says each word, 2 to 5. */
    repeats: z.number().int().min(2).max(5),
    /** What the teacher says when a child errs. */
    correction: biText,
  });

/** The correct, practise, and retest loop of a sound step (spec FR-13). */
export const soundLoopSchema = z
  .object({
    /** The teacher models the sound again. */
    correct: biText,
    /** The class practises the sound. */
    practise: biText,
    /** The teacher retests the item. */
    retest: biText,
  });

/** The fast-way sight-word card of a step (spec FR-13). */
export const sightWordsSchema = z
  .object({
    /** 1 to 3 words of the step. */
    words: z.array(z.string().min(1)).min(1).max(3),
    /** The slide-a-finger line. */
    slide: biText,
    /** The timed check line. */
    check: biText,
    /** The time that the child has for one word, 2 to 5 seconds. */
    seconds: z.number().int().min(2).max(5),
  });

/** One step of a lesson. */
export const stepSchema = z
  .object({
    id: z.string().min(1),
    title: biText,
    minutes: z.number().int().min(0).max(20),
    en: noteSchema,
    th: noteSchema.optional(),
    easier: biText,
    harder: biText,
    group: biText,
    materials: z.array(z.string().min(1)).default([]),
    moved: z.literal("next-opening").optional(),
    /** The oral blend drill of the step. */
    blendDrill: blendDrillSchema.optional(),
    /** The correct, practise, and retest loop of the step. */
    soundLoop: soundLoopSchema.optional(),
    /** The fast-way sight-word card of the step. */
    sightWords: sightWordsSchema.optional(),
    /** The step minutes when the loops show, 0 to 20. */
    loopMinutes: z.number().int().min(0).max(20).optional(),
  });

/** One card of a review strip. */
export const stripCardSchema = z
  .object({
    kind: z.enum(["sound", "tricky", "frame", "word"]),
    text: z.string().min(1),
    week: z.number().int().min(1),
    audio: mediaPath.optional(),
  });

/** One card of a recall. The card holds a recording of the phoneme bank. */
export const recallCardSchema = stripCardSchema.extend({
  audio: phonemeClipPath.optional(),
});

/** The recall cards of a day and the line that asks for them (spec FR-13). */
export const recallSchema = z
  .object({
    items: z.array(recallCardSchema),
    ask: biText,
  });

/**
 * One shot of a share moment (plan task 4.6a, rule D23).
 *
 * A shot names the step of the day and the kind of the media that the teacher shares. The shot
 * holds no file path, because the app sends nothing and a file name would name an upload.
 */
export const shareShotSchema = z
  .object({
    /** The id of the step of the day. */
    step: z.string().min(1),
    /** The kind of the media of the shot. */
    media: z.enum(["photo", "video"]),
  })
  .strict();

/**
 * The share moment of one lesson day (plan task 4.6a, rule D23).
 *
 * The share holds one or two shots and the caption for the parents. The object is strict, so a
 * later field of Workbooks needs a new commit here and in the receiving step.
 */
export const shareSchema = z
  .object({
    /** One or two shots of the day. */
    shots: z.array(shareShotSchema).min(1).max(2),
    /** The caption that the teacher reads to the parents. */
    caption: biText,
  })
  .strict();

/** One lesson day. */
export const scriptSchema = z
  .object({
    id: z.string().min(1),
    day: z.number().int().min(1).max(5),
    title: biText,
    prep: z.array(biText).default([]),
    steps: z.array(stepSchema).min(1),
    /** The recall of the day, shown in the opening. */
    recall: recallSchema.optional(),
    /** The share moment of the day, shown at the named step. */
    share: shareSchema.optional(),
  });

/** One day of the printed review deck. */
export const stripSchema = z
  .object({
    day: z.number().int().min(1).max(5),
    cards: z.array(stripCardSchema).default([]),
  });

/** One item of the Friday check. */
export const checkItemSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("circle-picture"),
      sound: z.string().min(1),
      position: z.enum(["first", "middle", "last"]).default("first"),
      pictures: z.array(z.string().min(1)).min(2),
      answer: z.string().min(1),
    }),
  z.object({ kind: z.literal("write-word"), word: z.string().min(1) }),
  z
    .object({
      kind: z.literal("write-letter"),
      letter: z.string().min(1),
      sound: z.string().min(1).optional(),
    }),
  z
    .object({
      kind: z.literal("picture-sort"),
      groups: z
        .array(z.object({ sound: z.string().min(1), pictures: z.array(z.string().min(1)).min(1) }))
        .min(2),
      position: z.enum(["first", "middle", "last"]).default("first"),
    }),
  z
    .object({
      kind: z.literal("circle-word"),
      words: z.array(z.string().min(1)).min(2),
      answer: z.string().min(1),
    }),
]);

/** The Friday check of the week. */
export const checkSchema = z
  .object({
    items: z.array(checkItemSchema).default([]),
  })
  .default({ items: [] });

/** The home card of the week. */
export const homeSchema = z
  .object({
    words: z.array(z.string().min(1)).default([]),
    line: biText.optional(),
    activity: biText.optional(),
    songUrl: z.string().optional(),
    readAlongUrl: z.string().optional(),
  });

/** The phonics tags of the week. */
export const tagsSchema = z
  .object({
    graphVersion: z.string().default(""),
    taught: z.array(z.string().min(1)).default([]),
    reviewed: z.array(z.string().min(1)).default([]),
  })
  .default({ graphVersion: "", taught: [], reviewed: [] });

/** The bounds live apart from the schema, so a browser module reads them without the schema
 * library (plan task 3.1, AC-5.3). The contract keeps the same two numbers. */
export { LEVEL_MAX, WEEK_MAX } from "./limits";

/** The week header, with its level, its week number, and its publication status. */
export const metaSchema = z
  .object({
    program: z.literal("storytime"),
    shape: z.literal("storytime-week"),
    level: z.number().int().min(1).max(LEVEL_MAX),
    week: z.number().int().min(1).max(WEEK_MAX),
    unit: z.number().int().min(1).optional(),
    /** `st<level>/<week>`, the stable URL key. */
    key: z.string().regex(/^st[1-4]\/\d+$/),
    kind: z.enum(["teach", "review"]).default("teach"),
    periodMinutes: z.number().int().min(20).max(60).optional(),
    openingMinutes: z.number().int().min(1).max(15).optional(),
    title: z.string().min(1),
    band: z.enum(["Seed", "Sprout", "Leaf", "Bud", "Flower"]).optional(),
    /** Only a published week is on the public QR page. */
    status: z.enum(["draft", "published"]).default("draft"),
  });

/** The book kinds that a published week must each hold once (spec FR-3). */
export const PUBLISHED_BOOK_KINDS = ["readalong", "decodable"] as const;

/** The parts of a week that Daniel approves (spec FR-3). */
export const STORYTIME_APPROVAL_PARTS = ["text", "thai", "images", "audio", "song", "scripts"] as const;

/**
 * One approval part of a week.
 *
 * The part holds the status of the approval, and the date, the source, and the words of the
 * approval when production records them. The app reads only the status of the three media parts.
 */
export const storytimeAppApprovalSchema = z
  .object({
    status: z.enum(["draft", "approved"]),
    date: z.string().optional(),
    source: z.string().min(1).optional(),
    words: z.string().optional(),
  });

/**
 * Daniel's approval of the loops of a week (spec FR-13).
 *
 * An approved part needs the date of the approval and the exact words of the approval. A draft
 * part needs neither. The part gates the routines in the app, not the publication of the week.
 */
export const storytimeLoopsApprovalSchema = storytimeAppApprovalSchema.superRefine((part, ctx) => {
  if (part.status !== "approved") return;
  if (!part.date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["date"],
      message: "an approved loops part needs the date of the approval",
    });
  }
  if (part.words === undefined || part.words.trim() === "") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["words"],
      message: "an approved loops part needs the exact words of the approval",
    });
  }
});

/** The approval parts of a week, with the loops part. */
export const storytimeApprovalsSchema = z
  .object({
    text: storytimeAppApprovalSchema.optional(),
    thai: storytimeAppApprovalSchema.optional(),
    images: storytimeAppApprovalSchema.optional(),
    audio: storytimeAppApprovalSchema.optional(),
    song: storytimeAppApprovalSchema.optional(),
    scripts: storytimeAppApprovalSchema.optional(),
    /** The loops part. An absent part means a draft. */
    loops: storytimeLoopsApprovalSchema.optional(),
  });

/**
 * Reports a sentence timing whose end comes before its start, and a word timing out of order.
 * @param sentences The sentence timings of one audio.
 * @param path The field path of the issue.
 * @param ctx The refinement context.
 */
function checkTiming(
  sentences: Array<{
    startTime: number;
    endTime: number;
    words: Array<{ start: number; end: number }>;
  }>,
  path: Array<string | number>,
  ctx: z.RefinementCtx,
): void {
  sentences.forEach((sentence, sentenceIndex) => {
    if (sentence.endTime < sentence.startTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...path, sentenceIndex, "endTime"],
        message: "the sentence end comes before its start",
      });
    }
    sentence.words.forEach((word, wordIndex) => {
      if (word.end < word.start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...path, sentenceIndex, "words", wordIndex, "end"],
          message: "the word end comes before its start",
        });
      }
    });
  });
}

/** The seconds of rounding that the timing order checks allow. */
const TIMING_SLACK_SECONDS = 0.001;

/**
 * Reports the timings that the player cannot follow: a sentence that starts before the sentence
 * before it starts or ends, a word that starts before the word before it, a word outside the time
 * range of its sentence, a page beyond the pages of the book, and a page with no sentence.
 *
 * A word may overlap the word before it: the player picks the last word whose start has passed,
 * and a shipped week holds one such overlap of 0.04 s.
 * @param sentences The sentence timings of one audio.
 * @param path The field path of the timings.
 * @param ctx The refinement context.
 * @param pageCount The number of pages of the book; absent for a song.
 */
function checkPlayerOrder(
  sentences: Array<{
    startTime: number;
    endTime: number;
    page?: number;
    words: Array<{ start: number; end: number }>;
  }>,
  path: Array<string | number>,
  ctx: z.RefinementCtx,
  pageCount?: number,
): void {
  let previousStart = 0;
  let previousEnd = 0;
  sentences.forEach((sentence, sentenceIndex) => {
    if (sentence.startTime < previousStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...path, sentenceIndex, "startTime"],
        message: "the sentence starts before the sentence before it",
      });
    } else if (sentence.startTime < previousEnd - TIMING_SLACK_SECONDS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...path, sentenceIndex, "startTime"],
        message: "the sentence starts before the sentence before it ends",
      });
    }
    previousStart = Math.max(previousStart, sentence.startTime);
    previousEnd = Math.max(previousEnd, sentence.endTime);
    if (pageCount !== undefined && sentence.page !== undefined && sentence.page > pageCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...path, sentenceIndex, "page"],
        message: `the page ${sentence.page} is beyond the ${pageCount} pages of the book`,
      });
    }
    let previousWordStart = 0;
    sentence.words.forEach((word, wordIndex) => {
      if (word.start < previousWordStart - TIMING_SLACK_SECONDS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...path, sentenceIndex, "words", wordIndex, "start"],
          message: "the word starts before the word before it",
        });
      }
      previousWordStart = Math.max(previousWordStart, word.start);
      if (word.start < sentence.startTime - TIMING_SLACK_SECONDS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...path, sentenceIndex, "words", wordIndex, "start"],
          message: "the word starts before its sentence",
        });
      }
      if (word.end > sentence.endTime + TIMING_SLACK_SECONDS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...path, sentenceIndex, "words", wordIndex, "end"],
          message: "the word ends after its sentence",
        });
      }
    });
  });
  if (pageCount !== undefined && sentences.some((sentence) => sentence.page !== undefined)) {
    for (let page = 1; page <= pageCount; page += 1) {
      if (!sentences.some((sentence) => (sentence.page ?? 1) === page)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the page ${page} has no sentence in the audio timings`,
        });
      }
    }
  }
}

/**
 * Reports the sentences of a published book that hold no page (finding F99).
 *
 * A sentence without a page has no picture for the page-audio coverage. An empty list passes,
 * because the media list owns the missing audio.
 * @param book The book of the week.
 * @param bookIndex The index of the book in the week.
 * @param ctx The refinement context.
 */
function checkPageAudio(
  book: z.infer<typeof bookSchema>,
  bookIndex: number,
  ctx: z.RefinementCtx,
): void {
  const lists: Array<[string, z.infer<typeof sentenceTimepointSchema>[]]> = [
    ["sentences", book.audio.sentences],
    ["slowSentences", book.audio.slowSentences],
  ];
  for (const [name, sentences] of lists) {
    sentences.forEach((sentence, sentenceIndex) => {
      if (sentence.page !== undefined) return;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["books", bookIndex, "audio", name, sentenceIndex, "page"],
        message: "a published book needs a page on every sentence",
      });
    });
  }
}

/** The number of cards of a recall (spec FR-13). */
const RECALL_CARDS = 5;

/**
 * Reports the errors of the loops that the app checks (spec FR-13, AC-13.2, AC-13.3).
 *
 * The app checks the recall count and the question page and word only when the loops part is
 * approved. A draft week holds the shapes only, so a draft error of the recall count or of the
 * question check never stops the receipt of a week.
 * @param week The parsed week.
 * @param ctx The refinement context.
 */
/**
 * Reports whether a page text holds a word as a whole word.
 *
 * The check compares lower-cased text and matches on a word boundary, so the answer word
 * `at` does not match the page text `cat` (finding F132 of the Phase 3 review at e9c1908fd).
 * @param text The text of the page.
 * @param word The answer word of the question.
 * @returns `true` when the lower-cased word appears with no letter or digit on either side.
 */
function pageHoldsWord(text: string, word: string): boolean {
  const escaped = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(
    text.toLowerCase(),
  );
}

function checkLoops(week: z.infer<typeof weekBodySchema>, ctx: z.RefinementCtx): void {
  if (!loopsApproved(week)) return;
  week.scripts.forEach((script, scriptIndex) => {
    const recall = script.recall;
    if (!recall || recall.items.length === RECALL_CARDS) return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["scripts", scriptIndex, "recall", "items"],
      message: `a recall holds ${RECALL_CARDS} cards, and it holds ${recall.items.length}`,
    });
  });
  week.books.forEach((book, bookIndex) => {
    (book.questions ?? []).forEach((question, questionIndex) => {
      const page = book.pages[question.answer.page - 1];
      if (!page) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["books", bookIndex, "questions", questionIndex, "answer", "page"],
          message: `the page ${question.answer.page} is beyond the ${book.pages.length} pages of the book`,
        });
        return;
      }
      if (!pageHoldsWord(page.text, question.answer.word)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["books", bookIndex, "questions", questionIndex, "answer", "word"],
          message: `the page ${question.answer.page} does not hold the word ${question.answer.word}`,
        });
      }
    });
  });
}

/**
 * The name of a sentence clip of a book (Workbooks decision L7).
 *
 * The path names the level, the week, the book, and the sentence:
 * `l<level>/media/w<nn>/sentences/b<book>-s<jj>.mp3`. The rule holds the book index and the
 * sentence number of the path. The level and the week of the path are read as names, because the
 * receiver and the loader own the week of a file, and a copy of a week at another place stays a
 * week of the app.
 */
const SENTENCE_CLIP_PATH = /^l\d+\/media\/w\d{2}\/sentences\/b(\d+)-s(\d+)\.mp3$/;

/**
 * Reports the clip files of the array form that name no sentence of their own book.
 *
 * The file of an entry must name a sentence of its own book, and the text of the entry must be
 * the text of that sentence. The clip of another book and the clip of another sentence fail, so
 * the app never plays a clip of another sentence (Workbooks decision L9).
 * @param week The parsed week.
 * @param ctx The refinement context.
 */
function checkSentenceClipPaths(week: z.infer<typeof weekBodySchema>, ctx: z.RefinementCtx): void {
  const kinds = week.books.map((book) => book.kind);
  week.books.forEach((book, bookIndex) => {
    const clips = book.audio.sentenceClips;
    if (!Array.isArray(clips)) return;
    const sentences = book.audio.sentences.map((sentence) => sentence.sentence.trim());
    clips.forEach((entry, index) => {
      const text = entry.sentence.trim();
      const path = ["books", bookIndex, "audio", "sentenceClips", index, "file"];
      const match = SENTENCE_CLIP_PATH.exec(entry.file);
      if (!match) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the clip file ${entry.file} names no sentence of a book`,
        });
        return;
      }
      const named = Number(match[1]);
      if (named >= kinds.length || kinds[named] !== book.kind) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the clip file ${entry.file} names no ${book.kind} book of the week`,
        });
        return;
      }
      const sentence = Number(match[2]);
      if (sentence < 1 || sentence > sentences.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the clip file ${entry.file} names no sentence of the book that holds ${sentences.length} sentences`,
        });
        return;
      }
      if (book.kind === "readalong" && sentence !== index + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the clip file ${entry.file} names the sentence ${sentence} and not the sentence ${index + 1} of the narration`,
        });
        return;
      }
      if (sentences[sentence - 1] !== text) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path,
          message: `the clip file ${entry.file} names the sentence ${sentence} and not the sentence that holds the text ${text}`,
        });
      }
    });
  });
}

/**
 * Applies the rules that a published week must meet, and the time order that every week must meet.
 * @param week The parsed week.
 * @param ctx The refinement context.
 */
function checkWeek(week: z.infer<typeof weekBodySchema>, ctx: z.RefinementCtx): void {
  week.books.forEach((book, bookIndex) => {
    checkTiming(book.audio.sentences, ["books", bookIndex, "audio", "sentences"], ctx);
    checkTiming(book.audio.slowSentences, ["books", bookIndex, "audio", "slowSentences"], ctx);
  });
  checkSentenceClipPaths(week, ctx);
  if (week.song) checkTiming(week.song.times, ["song", "times"], ctx);
  const key = `st${week.meta.level}/${week.meta.week}`;
  if (week.meta.key !== key) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["meta", "key"],
      message: `the key ${week.meta.key} does not match the level and week; it must be ${key}`,
    });
  }
  checkLoops(week, ctx);
  if (week.meta.status !== "published") return;
  week.books.forEach((book, bookIndex) => {
    const pageCount = book.pages.length;
    checkPlayerOrder(book.audio.sentences, ["books", bookIndex, "audio", "sentences"], ctx, pageCount);
    checkPlayerOrder(book.audio.slowSentences, ["books", bookIndex, "audio", "slowSentences"], ctx, pageCount);
    checkPageAudio(book, bookIndex, ctx);
  });
  if (week.song) checkPlayerOrder(week.song.times, ["song", "times"], ctx);
  for (const kind of PUBLISHED_BOOK_KINDS) {
    const count = week.books.filter((book) => book.kind === kind).length;
    if (count !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["books"],
        message: `a published week needs one ${kind} book, and it has ${count}`,
      });
    }
  }
  week.books.forEach((book, bookIndex) => {
    book.pages.forEach((page, pageIndex) => {
      if (!page.image) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["books", bookIndex, "pages", pageIndex, "image"],
          message: "a published week needs a picture on every page",
        });
      }
    });
  });
}

/** The week body without the published-week rules, so that the rules keep the field paths. */
const weekBodySchema = z
  .object({
    version: z.literal(1),
    meta: metaSchema,
    focus: focusSchema,
    opening: openingSchema.optional(),
    books: z.array(bookSchema).default([]),
    song: songSchema.optional(),
    scripts: z.array(scriptSchema).default([]),
    review: z.array(stripSchema).default([]),
    check: checkSchema,
    home: homeSchema.optional(),
    tags: tagsSchema,
    print: z.object({
      letterBox: z.object({ letter: z.string().optional() }).optional(),
      handout: mediaPath.optional(),
    }).optional(),
    /** The approval parts of the week. The app reads the status of the media parts and of the
     * loops part. */
    approval: storytimeApprovalsSchema.optional(),
  });

/**
 * Reads the sentence clips of every book of a week into its map.
 *
 * The map form of a book stays as it is. The array form of a decodable book holds the page number
 * to the clip file, and the array form of a read-along book holds the one-based sentence number
 * to the clip file.
 * @param week The parsed week.
 * @returns The week with the sentence clips of every book read.
 */
function readWeekClips(week: z.infer<typeof weekBodySchema>) {
  return { ...week, books: week.books.map(readSentenceClips) };
}

/** The contract of one Storytime week, version 1 (spec FR-3). */
export const weekSchema = weekBodySchema.superRefine(checkWeek).transform(readWeekClips);

/** One Storytime week. */
export type StorytimeWeek = z.infer<typeof weekSchema>;

/** One sentence of a book audio. */
export type StorytimeSentence = z.infer<typeof sentenceTimepointSchema>;

/** One media file that a week needs. */
export interface WeekMedia {
  /** The file, relative to the content folder. For a missing picture, the field path of the
   * image inside the week, not a file name. */
  file: string;
  /** The kind of media. */
  kind: string;
  /** The generation rule that checks this kind. */
  rule: string;
  /** Set when the picture has no file yet; names the book kind and the page number. */
  missing?: string;
}
