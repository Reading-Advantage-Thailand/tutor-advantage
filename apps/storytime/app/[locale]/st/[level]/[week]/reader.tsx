"use client";

/**
 * The Storytime client reader (plan task 3.3, spec FR-6).
 *
 * The server page loads and gates the week, then passes the read-along book and the translated
 * labels. The reader holds the audio element, the page turner, the modes, and the page-end stop.
 * The end of the book leaves for the week home page, so the child sees the same start page again
 * (Daniel's finding 1 of task 6.2).
 * The highlight follows each frame through the `useReadAlong` loop of the package. A tap on a word
 * in "My turn" plays the clip of that word from the week package; it never plays a slice of the
 * sentence recording. It never speaks with the phone voice (rule 10.5): every sound is a recorded
 * file.
 */
import { mediaUrl } from "../../../../../lib/media/url";
import { ReaderControlIcon } from "./reader-control-icon";
import barStyles from "./tutor-reader-bar.module.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReadAlongPassage } from "@/lib/read-along/components/read-along/read-along-passage";
import type { ReadAlongSentence } from "@/lib/read-along/lib/align";
import { useReadAlong } from "@/lib/read-along/hooks/use-read-along";
import { findPosition, sentencesOfPage } from "@/lib/read-along/lib/position";
import { seekOrWait } from "@/lib/read-along/lib/seek";
import { usePartCompletion } from "../../../../../lib/part-completion";
import { isAbortError } from "../../../../../lib/is-abort-error";
import { highlightWindows } from "../../../../../lib/highlight-windows";
import type { BookQuestion } from "../../../../../lib/questions";
import {
  StorytimeQuestions,
  useAppPathname,
  useAppRouter,
  type QuestionLabels,
  type QuestionTile,
} from "./questions";

/** The decodable part of the client reader (plan task 3.4, spec FR-7). */
export { StorytimeDecodable } from "./decodable";

/** One timed sentence of a book audio, with its 1-based page. */
type TimedSentence = ReadAlongSentence & { page?: number };

/** One picture of a book page. */
interface ReaderImage {
  /** The file, relative to the media base. */
  file?: string;
  /** The alt text; an empty caption gives an empty alt. */
  caption?: string;
}

/** One page of the read-along book. */
interface ReaderPage {
  /** The page text. */
  text?: string;
  /** The page picture. */
  image?: ReaderImage;
}

/** The narration and the real slow reading of the book. */
interface ReaderAudio {
  /** The normal recording. */
  file?: string;
  /** The real slow recording (rule 10.1). */
  slowFile?: string;
  /** The sentence timings of the normal recording. */
  sentences?: TimedSentence[];
  /** The sentence timings of the slow recording. */
  slowSentences?: TimedSentence[];
  /** The lower-case word to the clip file of that word; a tap plays the clip. */
  wordClips?: Record<string, string>;
}

/** The read-along book that the server page passes. */
interface ReaderBook {
  /** The pages in order. */
  pages: ReaderPage[];
  /** The audio of the book. */
  audio?: ReaderAudio;
}

/** The translated labels of the reader controls. */
interface ReaderLabels {
  /** "Read it to me". */
  readToMe: string;
  /** "My turn". */
  myTurn: string;
  /** The slow mode. */
  slow: string;
  /** The previous page arrow. */
  previousPage: string;
  /** The next page arrow. */
  nextPage: string;
  /** The message of a failed sound. */
  audioError: string;
  /** The message at the end of the book. */
  finished: string;
  /** The label of an audio button while its sound plays; the locale default holds without it. */
  playing?: string;
}

/** The props of the client reader. */
interface StorytimeReaderProps {
  /** The read-along book of the week. */
  book: ReaderBook;
  /** The page language; it also names the language of the error message. */
  locale: string;
  /** The translated control labels. */
  labels: ReaderLabels;
  /** The questions of the read-along book; the screen shows when the page passes them. */
  questions?: BookQuestion[];
  /** The entry tiles of the week page; the end of the book leaves for the week home, so the reader
   * shows no tile copy. */
  tiles?: QuestionTile[];
  /** The translated labels of the question screen. */
  questionLabels?: QuestionLabels;
  /** The signed media URL of each file name; a file with no entry gets an empty URL. */
  mediaUrls?: Record<string, string>;
  /** The `<level>:<week>:<part>` key that the book writes to the done record at its last page. */
  doneKey?: string;
  /** The screen that shows the player: the at-home phone and the class screen of the teacher. */
  playerMode?: "at-home" | "class-screen";
  /** Compact page and audio controls on an enrolled student's Tutor reader. */
  tutorBar?: { label: string; listen: string };
  /** The path of the week home page; the end of the book leaves for it. */
  weekHref?: string;
}

/** The Thai message of a failed sound, so the Thai page needs no Thai label from the caller. */
const THAI_AUDIO_ERROR = "เล่นเสียงไม่ได้";

/** The playing label of each locale, for a caller that passes none (draft Thai, plan task 1.5). */
const DEFAULT_PLAYING = { th: "กำลังเล่น", en: "Playing" } as const;

/** The horizontal swipe distance, in pixels, that turns one page. */
const SWIPE_MIN_PX = 50;

/** The last window of a page, in seconds, inside which the page stop arms its timer (finding F123). */
const PAGE_STOP_WINDOW_S = 0.3;

/** The longest wait, in milliseconds, for the picture of the next page before the page turns. */
const PAGE_TURN_HOLD_MS = 3000;

/**
 * Builds the URL of one recorded file.
 * @param base The media base URL.
 * @param file The file, relative to the base.
 * @returns The URL, with one slash between the base and the file.
 */


/**
 * Renders one read-along book for a child (spec FR-6).
 *
 * "Read it to me" plays the page recording and lights the current word. "My turn" stays silent
 * until a word tap, then plays the clip of that word. "Slow" plays the real slow recording at a
 * normal rate. The arrows and a horizontal swipe move one page. A press on Next keeps the old
 * page until the new picture has loaded, so the sentence never shows over the wrong picture.
 * The audio stops at the last sentence of the page. The end of the book leaves for the week home
 * page, so the child sees the same start page again (Daniel's finding 1 of task 6.2).
 * @param props See `StorytimeReaderProps`.
 * @returns The book page, the controls, and the audio element.
 */
export function StorytimeReader({
  book,
  locale,
  labels,
  questions = [],
  tiles = [],
  questionLabels,
  mediaUrls = {},
  doneKey,
  playerMode = "at-home",
  tutorBar,
  weekHref,
}: StorytimeReaderProps) {
  const markPartDone = usePartCompletion();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipRef = useRef<HTMLAudioElement | null>(null);
  const cancelSeekRef = useRef<(() => void) | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leftRef = useRef(false);
  const [pageIndex, setPageIndex] = useState(0);
  // The page that waits for its picture after a press on Next; the shown page stays until then.
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [mode, setMode] = useState<"idle" | "listen" | "myTurn" | "slow">("idle");
  const [clipPlaying, setClipPlaying] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [finished, setFinished] = useState(false);
  const router = useAppRouter();
  const pathname = useAppPathname();
  // The path of the week home page. The caller gives it; the path of the page is the fallback.
  const weekHomeHref = weekHref ?? pathname;

  const pageNumber = pageIndex + 1;
  const normalSentences = useMemo(
    () => sentencesOfPage(book.audio?.sentences ?? [], pageNumber),
    [book.audio, pageNumber],
  );
  const slowSentences = useMemo(
    () => sentencesOfPage(book.audio?.slowSentences ?? [], pageNumber),
    [book.audio, pageNumber],
  );
  const timingSentences =
    mode === "slow" && slowSentences.length > 0 ? slowSentences : normalSentences;
  // The highlight windows borrow time for a short word; the page stop keeps the recorded times.
  const highlightSentences = useMemo(
    () =>
      timingSentences.map((sentence) => {
        const windows = highlightWindows(sentence.words);
        return {
          ...sentence,
          words: sentence.words.map((word, index) => ({ ...word, ...windows[index] })),
        };
      }),
    [timingSentences],
  );
  const { position, isPlaying, select, reset } = useReadAlong({
    audioRef,
    sentences: highlightSentences,
  });
  const page = book.pages[pageIndex];
  const wordClips = book.audio?.wordClips ?? {};
  const hasEnd = tiles.length > 0 || (questions.length > 0 && questionLabels !== undefined);
  const pressedMode = isPlaying || (mode === "myTurn" && clipPlaying) ? mode : null;
  const playingLabel = labels.playing ?? DEFAULT_PLAYING[locale === "th" ? "th" : "en"];

  useEffect(() => () => {
    clearStopTimer();
    cancelSeekRef.current?.();
  }, []);

  // The book is done on this device when it reaches its last page or its end. A one-page
  // book reaches its last page on its first view; a longer book needs the last page itself.
  useEffect(() => {
    if (finished || (book.pages.length > 0 && pageIndex >= book.pages.length - 1)) markPartDone(doneKey);
  }, [finished, pageIndex, book.pages.length, doneKey, markPartDone]);

  // The clip of a tapped word plays on its own element, never on the sentence recording.
  useEffect(() => {
    const clip = new Audio();
    const done = () => {
      setClipPlaying(false);
      reset();
    };
    const failed = () => {
      setAudioFailed(true);
      done();
    };
    clip.addEventListener("ended", done);
    clip.addEventListener("error", failed);
    clipRef.current = clip;
    return () => {
      clip.pause();
      clip.removeEventListener("ended", done);
      clip.removeEventListener("error", failed);
      clipRef.current = null;
    };
  }, [reset]);

  // A page that waits for its picture turns after the hold, so a failed picture cannot freeze it.
  useEffect(() => {
    if (pendingIndex === null) return;
    const timer = setTimeout(() => {
      setPageIndex(pendingIndex);
      setPendingIndex(null);
    }, PAGE_TURN_HOLD_MS);
    return () => clearTimeout(timer);
  }, [pendingIndex]);

  /**
   * Plays the audio element and reports a rejected playback as a failed sound.
   * A rejected play fires no media event, so the rejection also cancels the pending stop
   * loop or page stop; playback that never starts must not keep a stop armed (finding F147).
   * @param element The audio element.
   */
  function playAudio(element: HTMLAudioElement): void {
    try {
      const result = element.play();
      if (result && typeof result.catch === "function") {
        result.catch((error: unknown) => {
          // A new src on the same element aborts the pending play; that is no failed sound
          // (finding F120), so a mode-switch storm shows no alert.
          if (isAbortError(error)) return;
          setAudioFailed(true);
          clearStopTimer();
        });
      }
    } catch (error) {
      if (isAbortError(error)) return;
      setAudioFailed(true);
      clearStopTimer();
    }
  }

  /** Clears the pending page stop timer (finding F123). */
  function clearStopTimer(): void {
    if (stopTimerRef.current !== null) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }

  /**
   * Arms the timer that stops the audio at an end time without a `timeupdate` event. A browser
   * fires `timeupdate` about every 250 ms, so the page stop can overshoot when it waits for the
   * next update (finding F123).
   * @param delayMs The delay from now, in milliseconds.
   * @param onFire The stop action.
   */
  function armStop(delayMs: number, onFire: () => void): void {
    clearStopTimer();
    stopTimerRef.current = setTimeout(() => {
      stopTimerRef.current = null;
      onFire();
    }, Math.max(0, delayMs));
  }

  /**
   * Stops the audio and clears the current mark.
   */
  function stopAudio(): void {
    resetMarks();
    const element = audioRef.current;
    if (!element) return;
    element.pause();
    element.currentTime = 0;
  }

  /**
   * Resets the marks of the previous mode.
   */
  function resetMarks(): void {
    clearStopTimer();
    cancelSeekRef.current?.();
    cancelSeekRef.current = null;
    clipRef.current?.pause();
    setClipPlaying(false);
    reset();
    setAudioFailed(false);
    setFinished(false);
  }

  /**
   * Starts the page recording from the first sentence of the page. A word clip that still
   * plays stops first, so the child never hears two sounds at once (carried item N3).
   */
  function startNarration(readingMode: "listen" | "slow"): void {
    resetMarks();
    setMode(readingMode);
    const element = audioRef.current;
    const file = readingMode === "slow" ? book.audio?.slowFile : book.audio?.file;
    if (!element || !file) return;
    element.src = mediaUrl(mediaUrls, file);
    element.playbackRate = 1;
    const first = readingMode === "slow" ? slowSentences[0] ?? normalSentences[0] : normalSentences[0];
    if (first) {
      seekOrWait(element, Math.max(0, first.startTime - 0.05), cancel => { cancelSeekRef.current = cancel; });
      select({ sentenceIndex: 0, wordIndex: -1 });
    }
    playAudio(element);
  }

  /**
   * Starts "My turn": the reader stays silent until the child taps a word that has a clip.
   * A word clip that still plays stops first (carried item N3).
   */
  function startMyTurn(): void {
    resetMarks();
    setMode("myTurn");
    audioRef.current?.pause();
  }

  /**
   * Plays the clip of one tapped word in "My turn" (rule 10.2). A word with no clip does nothing.
   * The clip comes from the week package: a slice of the sentence recording would carry the
   * sound of the words next to it.
   * @param sentenceIndex Index of the sentence on the page.
   * @param audioWordIndex Index of the audio word; -1 when the screen word has no timing.
   */
  function onWordTap(sentenceIndex: number, audioWordIndex: number): void {
    if (mode !== "myTurn") return;
    const clip = clipRef.current;
    const sentence = timingSentences[sentenceIndex] ?? normalSentences[sentenceIndex];
    const word = sentence?.words[audioWordIndex];
    if (!clip || !word) return;
    const key = word.word.toLowerCase();
    if (!Object.hasOwn(wordClips, key)) return;
    const url = mediaUrl(mediaUrls, wordClips[key]!);
    if (url === "") {
      setAudioFailed(true);
      return;
    }
    setAudioFailed(false);
    select({ sentenceIndex, wordIndex: audioWordIndex });
    setClipPlaying(true);
    // A new clip replaces the one that plays: the source write restarts the same element.
    clip.src = url;
    const failed = () => {
      setAudioFailed(true);
      setClipPlaying(false);
      reset();
    };
    try {
      const result = clip.play();
      if (result && typeof result.catch === "function") {
        // A replaced clip aborts its own play; that is not a failure.
        result.catch((error: unknown) => {
          if ((error as { name?: string } | null)?.name !== "AbortError") failed();
        });
      }
    } catch {
      failed();
    }
  }

  /**
   * Follows the playback and stops at the last sentence of the page. The frame loop of
   * `useReadAlong` lights the words; this update lights them too, so a paused seek shows the word.
   */
  function onTimeUpdate(): void {
    const element = audioRef.current;
    if (!element) return;
    if (mode !== "listen" && mode !== "slow") return;
    select(findPosition(highlightSentences, element.currentTime, position));
    const last = timingSentences[timingSentences.length - 1];
    if (!last) return;
    const remaining = last.endTime - element.currentTime;
    // A browser fires timeupdate about every 250 ms, so the stop arms a timer inside the last
    // window and runs without the next timeupdate (finding F123).
    if (remaining > 0 && remaining <= PAGE_STOP_WINDOW_S && stopTimerRef.current === null) {
      armStop(remaining * 1000, stopAtPageEnd);
    }
    if (element.currentTime >= last.endTime) stopAtPageEnd();
  }

  /**
   * Stops the audio at the end of the page and clears the current mark (task 7.6, finding F2).
   * The browser queues the `pause` event of the call after it; the hook ignores that late event
   * after the reset, so no word stays lit with no voice. The stop also leaves the play mode, so
   * a late `timeupdate` at the paused time marks no word (task 7.9, finding F3 of Review A).
   */
  function stopAtPageEnd(): void {
    const element = audioRef.current;
    if (!element) return;
    element.pause();
    setMode("idle");
    reset();
  }

  /**
   * Leaves for the week home page, so the child sees the same start page again (Daniel's finding 1
   * of task 6.2). The done record is written before the leave, so the week page shows the Done
   * mark. A page outside the app router has no router, so the reader stays where it is.
   */
  function leaveForWeekHome(): void {
    if (leftRef.current) return;
    if (!router || !weekHomeHref) return;
    leftRef.current = true;
    markPartDone(doneKey);
    router.push(weekHomeHref);
  }

  /**
   * Moves to one page at once, or to the end of the book past the last page.
   * @param next The next page index.
   */
  function goToPage(next: number): void {
    stopAudio();
    setMode("idle");
    setPendingIndex(null);
    if (next < 0) return;
    if (next >= book.pages.length) {
      setFinished(true);
      // The book is done on this device before the leave, so the week page shows the Done mark.
      markPartDone(doneKey);
      // The question screen shows first when the book holds questions, so the screen leads the
      // leave and the reader leaves only when the book holds no questions.
      if (questions.length === 0 || !questionLabels) leaveForWeekHome();
      return;
    }
    setPageIndex(next);
  }

  /**
   * Presses Next. A page with a picture waits for that picture to load before it shows, so the
   * old sentence and the old picture leave together with the new pair (council finding 12). A
   * second press before the load moves on from the waiting page.
   */
  function goToNext(): void {
    const next = (pendingIndex ?? pageIndex) + 1;
    if (next >= book.pages.length || !book.pages[next]?.image?.file) {
      goToPage(next);
      return;
    }
    stopAudio();
    setMode("idle");
    setPendingIndex(next);
  }

  /**
   * Shows the page that waited for its picture.
   * @param next The index of the waiting page.
   */
  function showPendingPage(next: number): void {
    setPageIndex(next);
    setPendingIndex(null);
  }

  const pendingFile = pendingIndex === null ? undefined : book.pages[pendingIndex]?.image?.file;
  const pageButtonClass = tutorBar ? `${barStyles.control} ${barStyles.pageTurn}` :
    "min-h-12 min-w-12 rounded-[var(--radius-ctl)] bg-brand-solid px-4 text-on-brand shadow-[0_var(--ledge)_0_var(--brand-solid-edge)] disabled:opacity-45 disabled:shadow-none";
  const audioButtonClass = tutorBar ? barStyles.control :
    "min-h-12 rounded-[var(--radius-ctl)] border-[1.5px] border-clay-rim bg-surface-muted px-4 text-fg aria-pressed:border-2 aria-pressed:border-brand-solid aria-pressed:bg-brand-soft aria-pressed:text-brand-soft-fg";
  const selectedMode = tutorBar && mode === "myTurn" ? "myTurn" : pressedMode;
  const modeButtons = [
    { name: "listen", label: tutorBar?.listen ?? labels.readToMe, action: () => startNarration("listen") },
    { name: "myTurn", label: labels.myTurn, action: startMyTurn },
    { name: "slow", label: labels.slow, action: () => startNarration("slow") },
  ] as const;

  const image = page?.image;
  const nextPageButton = (
    <button
      type="button"
      aria-label={labels.nextPage}
      disabled={pendingIndex === null && pageIndex >= book.pages.length - 1 && !hasEnd}
      onClick={goToNext}
      className={pageButtonClass}
    >
      {tutorBar ? <ReaderControlIcon name="next" /> : "→"}
    </button>
  );

  return (
    <div
      className={`flex flex-col gap-4 ${tutorBar && image?.file && !finished ? barStyles.illustrated : ""}`}
      data-mode={playerMode === "class-screen" ? "class-screen" : undefined}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
      }}
      onTouchEnd={(event) => {
        const start = touchStartRef.current;
        const touch = event.changedTouches[0];
        touchStartRef.current = null;
        if (!start || !touch) return;
        const deltaX = touch.clientX - start.x;
        const deltaY = touch.clientY - start.y;
        if (Math.abs(deltaX) < SWIPE_MIN_PX || Math.abs(deltaX) <= Math.abs(deltaY)) return;
        // A swipe moves on from the page that waits for its picture, as the Next control does.
        goToPage(deltaX < 0 ? (pendingIndex ?? pageIndex) + 1 : pageIndex - 1);
      }}
    >
      {finished && questions.length > 0 && questionLabels ? (
        <StorytimeQuestions
          questions={questions}
          pages={book.pages}
          tiles={tiles}
          locale={locale}
          labels={questionLabels}
          mediaUrls={mediaUrls}
          weekHref={weekHomeHref ?? undefined}
        />
      ) : finished ? (
        // The end of the book leaves for the week home page (Daniel's finding 1 of task 6.2), so
        // the reader shows no end view with a copy of the week tiles. The line shows for the
        // moment before the page changes.
        <p data-reader-finished className="text-lg font-semibold">
          {labels.finished}
        </p>
      ) : (
        <>
          <div
            data-page-content
            data-page-number={pageNumber}
            className="flex flex-col gap-3 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-start"
          >
            {image?.file ? (
              <img
                src={mediaUrl(mediaUrls, image.file)}
                alt={image.caption ?? ""}
                loading="lazy"
                decoding="async"
                className="w-full rounded-2xl object-cover [@media(max-height:500px)]:max-h-[40vh] [@media(max-height:500px)]:basis-[45%] [@media(max-height:500px)]:shrink-0"
              />
            ) : null}
            {/* The book text is English on every locale, so the nearest lang of a word is en
                even on the printed th route (finding F134). The passage stays interactive in
                every mode, so a child sees the clip-word marker from the first view (N2): a
                tap outside "My turn" still plays nothing, because onWordTap checks the mode,
                and the highlight follows the playback position alone. */}
            <div className={`[@media(max-height:500px)]:flex-1 ${tutorBar ? barStyles.passage : ""}`}>
              <div lang="en">
                <ReadAlongPassage
                  sentences={normalSentences}
                  passage=""
                  position={position}
                  active
                  onWordTap={onWordTap}
                  wordIsTarget={(audioWord) => Object.hasOwn(wordClips, audioWord.toLowerCase())}
                  tapTargetFloor
                />
              </div>
              {tutorBar && (
                <span data-page-count lang={locale} className={barStyles.count} aria-live="polite" aria-atomic="true">
                  <span className="sr-only">{locale === "th" ? "หน้า " : "Page "}</span>{pageNumber}/{book.pages.length}
                </span>
              )}
            </div>
          </div>
          <div className={tutorBar ? barStyles.bar : "flex flex-wrap items-center gap-2"}
            role={tutorBar ? "group" : undefined} aria-label={tutorBar?.label}>
            <button
              type="button"
              aria-label={labels.previousPage}
              disabled={pageIndex === 0}
              onClick={() => goToPage(pageIndex - 1)}
              className={pageButtonClass}
            >
              {tutorBar ? <ReaderControlIcon name="previous" /> : "←"}
            </button>
            {!tutorBar && <>
              <span data-page-count aria-live="polite" aria-atomic="true">{pageNumber} / {book.pages.length}</span>
              {nextPageButton}
            </>}
            {modeButtons.map(({ name, label, action }) => (
              <button
                key={name}
                type="button"
                data-mode-button
                aria-pressed={selectedMode === name}
                title={tutorBar && name === "listen" ? labels.readToMe : undefined}
                className={audioButtonClass}
                onClick={action}
              >
                {tutorBar && <ReaderControlIcon name={name} />}
                {!tutorBar && pressedMode === name ? playingLabel : label}
              </button>
            ))}
            {tutorBar && nextPageButton}
          </div>
          {pendingFile ? (
            // The next picture loads here while the old page stays; its load turns the page.
            <img
              key={pendingIndex}
              hidden
              alt=""
              src={mediaUrl(mediaUrls, pendingFile) || undefined}
              loading="eager"
              decoding="async"
              onLoad={() => showPendingPage(pendingIndex!)}
              onError={() => showPendingPage(pendingIndex!)}
            />
          ) : null}
          <audio
            ref={audioRef}
            preload="metadata"
            onError={() => setAudioFailed(true)}
            onTimeUpdate={onTimeUpdate}
          />
          {audioFailed ? (
            <p role="alert" lang={locale} className="rounded-[var(--radius-ctl)] border border-danger-border bg-danger-bg px-3 py-2 text-[15px] leading-[1.6] text-danger-fg">
              {locale === "th" ? THAI_AUDIO_ERROR : labels.audioError}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
