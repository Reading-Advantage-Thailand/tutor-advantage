import type { StorytimeBook, StorytimeSentence, StorytimeWeek } from "./contracts/week";

function picture(source: StorytimeBook["cover"]) {
  return source && { file: source.file, caption: source.caption };
}

function sentence({ sentence, startTime, endTime, page, words }: StorytimeSentence) {
  return { sentence, startTime, endTime, page, words: words.map(({ word, start, end }) => ({ word, start, end })) };
}

function learnerBook(book: StorytimeBook) {
  const { kind, cover, title, soundBook, names, pages, soundsPage, audio, questions } = book;
  return {
    kind, title, soundBook, names, cover: picture(cover),
    pages: pages.map(({ text, image }) => ({ text, image: picture(image) })),
    soundsPage: soundsPage && { tricky: soundsPage.tricky },
    audio: {
      file: audio.file, slowFile: audio.slowFile, wordClips: audio.wordClips, sentenceClips: audio.sentenceClips,
      sentences: audio.sentences.map(sentence), slowSentences: audio.slowSentences.map(sentence),
    },
    questions: questions?.map(({ kind, ask, answer }) => ({
      kind, ask: { en: ask.en, th: ask.th }, answer: { page: answer.page, word: answer.word },
    })),
  };
}

function learnerSong(song: NonNullable<StorytimeWeek["song"]>): PlayerSong {
  const { title, lines, times, audio, video, videoPhone, poster, posterPhone, videoLeadInSeconds } = song;
  return {
    title, audio, video, videoPhone, poster, posterPhone, videoLeadInSeconds,
    lines: lines.map(({ text, gesture }) => ({ text, gesture })),
    times: times.map(({ startTime, endTime }) => ({ startTime, endTime })),
  };
}

export type PlayerSong = Pick<NonNullable<StorytimeWeek["song"]>,
  "title" | "audio" | "video" | "videoPhone" | "poster" | "posterPhone" | "videoLeadInSeconds"> & {
  lines: { text: string; gesture: string }[];
  times: { startTime: number; endTime: number }[];
};

/** The release contract accepts production metadata. Only player fields cross into student pages or signed links. */
export function learnerContent({ books, song, focus, tags }: StorytimeWeek) {
  const { element, trickyWords, trickyWordClips } = focus;
  return {
    books: books.map(learnerBook),
    song: song && learnerSong(song),
    tags: { taught: tags.taught, reviewed: tags.reviewed },
    focus: {
      trickyWords, trickyWordClips,
      element: element && { graphemes: element.graphemes, sound: element.sound, audio: element.audio },
    },
  };
}
