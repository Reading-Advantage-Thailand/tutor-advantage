"use client";

/**
 * The Storytime song part (plan task 3.5, spec FR-8).
 *
 * The stage shows the poster and plays no sound before a tap. A portrait phone uses the phone
 * video and the phone poster; every other screen uses the regular pair. Without a video the stage
 * plays the song audio. The lyric lines light from `song.times`. Amendment M-3 keeps the lyric
 * list free of pictures: each line shows its lyric and its gesture as text under it, and the
 * stage poster and the song tile picture stay (rule 9.1). The component never uses the phone
 * voice (rule 10.5): every sound is a recorded file.
 *
 * The stage holds the poster as its background until the video plays a frame (the `playing`
 * event), so a phone shows a picture and never a white box (council finding 9, AC-1.4). A video
 * starts the song `videoLeadInSeconds` after the song audio, so the lyric lines light from the
 * video time minus that lead-in (AC-1.13); the audio-only fallback has no lead-in.
 *
 * A tap on the video starts the song when it is paused and pauses it when it plays, so the child
 * needs no scroll to reach the control on a phone. The play mark sits over the poster while the
 * song is paused, and it is gone while the song plays (task 6.2, round 3). The Play button
 * stays, and its label follows the state of the song.
 *
 * The class screen of the teacher (plan task 4.5) caps the stage and bounds the lyric list, so
 * the open player fits the 1920x1080 and 1366x768 viewports with no page scroll. The lyric list
 * scrolls inside its bounded box. The at-home layout stays as it is.
 */
import { Music, Play } from "lucide-react";
import { mediaUrl } from "../../../../../lib/media/url";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import type { PlayerSong } from "../../../../../lib/learner-content";
import { usePartCompletion } from "../../../../../lib/part-completion";

/** The media query that marks a portrait phone (spec FR-8, AC-8.2). */
const PHONE_QUERY = "(max-width: 640px) and (orientation: portrait)";

/** The English control labels; the page passes the translated labels. */
const DEFAULT_LABELS: SongLabels = { play: "Play", pause: "Pause" };

/** The translated labels of the song controls. */
interface SongLabels {
  /** "Play". */
  play: string;
  /** "Pause". */
  pause: string;
}

/** The props of the client song view. */
interface StorytimeSongProps {
  /** The song of the week. */
  song: PlayerSong;
  /** The signed media URL of each file name; a file with no entry gets an empty URL. */
  mediaUrls?: Record<string, string>;
  /** The translated control labels. */
  labels?: SongLabels;
  /** The `<level>:<week>:<part>` key that the song writes to the done record when it ends. */
  doneKey?: string;
  /** The screen that shows the player: the at-home phone and the class screen of the teacher. */
  playerMode?: "at-home" | "class-screen";
}

/**
 * Picks the media files of the song for the screen that shows the player. The class screen is
 * 1920x1080, so it uses the regular pair and never the phone pair. A portrait phone uses the
 * phone video and the phone poster; every other screen uses the regular pair.
 * @param song The song of the week.
 * @param phone `true` when the screen is a portrait phone.
 * @param classScreen `true` when the player shows on a class screen.
 * @returns The video file, the poster file, and `true` when the player shows a video.
 */
function mediaFilesOf(
  song: PlayerSong,
  phone: boolean,
  classScreen: boolean,
): { video: string | undefined; poster: string | undefined; hasVideo: boolean } {
  if (classScreen) {
    return { video: song.video, poster: song.poster, hasVideo: Boolean(song.video) };
  }
  const hasVideo = Boolean(song.video || song.videoPhone);
  if (phone) {
    return {
      video: song.videoPhone ?? song.video,
      poster: song.posterPhone ?? song.poster,
      hasVideo,
    };
  }
  return { video: song.video, poster: song.poster, hasVideo };
}

/**
 * Builds the URL of one recorded file.
 * @param base The media base URL.
 * @param file The file, relative to the base.
 * @returns The URL, with one slash between the base and the file.
 */


/**
 * Renders one song for a child (spec FR-8).
 * @param props See `StorytimeSongProps`.
 * @returns The media stage with its play control, and the timed lyric lines.
 */
export function StorytimeSong({
  song,
  mediaUrls = {},
  labels = DEFAULT_LABELS,
  doneKey,
  playerMode = "at-home",
}: StorytimeSongProps) {
  const markPartDone = usePartCompletion();
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const [phone, setPhone] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [activeLine, setActiveLine] = useState(-1);
  const [framePlayed, setFramePlayed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(PHONE_QUERY);
    setPhone(query.matches);
    const onChange = (event: MediaQueryListEvent) => setPhone(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  // The class screen is 1920x1080, so it never uses the phone pair of the song.
  const classScreen = playerMode === "class-screen";
  const phonePair = phone && !classScreen;
  const pair = mediaFilesOf(song, phonePair, classScreen);
  const hasVideo = pair.hasVideo;
  const mediaFile = hasVideo ? pair.video : song.audio;
  const mediaSrc = mediaFile ? mediaUrl(mediaUrls, mediaFile) : undefined;
  const poster = pair.poster ? mediaUrl(mediaUrls, pair.poster) : undefined;
  const times = song.times;
  const leadIn = hasVideo ? (song.videoLeadInSeconds ?? 0) : 0;

  /**
   * Plays or pauses the media element; it never starts on its own.
   */
  function togglePlayback(): void {
    const element = mediaRef.current;
    if (!element) return;
    if (element.paused) {
      const result = element.play();
      if (result && typeof result.catch === "function") {
        result.catch(() => setPlaying(false));
      }
    } else {
      element.pause();
    }
  }

  /**
   * Starts the song from the play mark. The mark stops the tap, so one tap on the mark never
   * starts and pauses the song in one gesture.
   * @param event The tap on the mark.
   */
  function onPlayMarkTap(event: SyntheticEvent<HTMLButtonElement>): void {
    event.stopPropagation();
    togglePlayback();
  }

  /**
   * Marks the lyric line whose time interval holds the current playback time.
   * @param event The time update of the media element.
   */
  function onTimeUpdate(event: SyntheticEvent<HTMLMediaElement>): void {
    const current = event.currentTarget.currentTime - leadIn;
    setActiveLine(times.findIndex((row) => current >= row.startTime && current < row.endTime));
  }

  /**
   * Stops the playing state and records the finished song on this device.
   */
  function onEnded(): void {
    setPlaying(false);
    markPartDone(doneKey);
  }

  return (
    <div
      className="song-part flex flex-col gap-4"
      data-mode={classScreen ? "class-screen" : undefined}
    >
      <div
        className={classScreen ? "song-stage st-class-screen relative" : "song-stage relative"}
        data-phone={phonePair ? "true" : "false"}
        style={
          poster && !framePlayed
            ? {
                backgroundImage: `url(${JSON.stringify(poster)})`,
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
                backgroundSize: "contain",
              }
            : undefined
        }
      >
        {hasVideo ? (
          // Task 6.2, finding 3: the box of the video follows the screen. A portrait phone uses
          // the full width of the screen in the 9:16 shape of the phone file, and a landscape
          // screen below 500 px of height uses the full height of the viewport (the rules sit in
          // `app/look.css`). The class screen keeps the capped box of the lesson flow.
          // Task 6.2, round 3: a tap on the video starts the song when it is paused, and pauses it
          // when it plays, so the child needs no scroll to reach the control.
          <video
            ref={(node) => {
              mediaRef.current = node;
            }}
            src={mediaSrc}
            poster={poster}
            preload="metadata"
            playsInline
            aria-label={song.title}
            style={framePlayed ? undefined : { background: "transparent" }}
            onClick={togglePlayback}
            onTimeUpdate={onTimeUpdate}
            onPlaying={() => setFramePlayed(true)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={onEnded}
          />
        ) : (
          <audio
            ref={(node) => {
              mediaRef.current = node;
            }}
            src={mediaSrc}
            preload="none"
            aria-label={song.title}
            onTimeUpdate={onTimeUpdate}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={onEnded}
          />
        )}
        {hasVideo && !playing && !classScreen ? (
          // The play mark of the poster (task 6.2, round 3): the mark shows while the song is
          // paused or ended, and it is gone while the song plays. The name of the mark is the
          // play label, so a screen reader reads the same word as the button. The class screen
          // keeps its own Play button beside the video, so the mark would be a second play
          // control there; the mark belongs to the at-home phone, where the button sits under
          // the video. Round 6, finding N2: the mark sits above the title band of the poster
          // (the picture area between the logo and the title), so the title stays readable;
          // `app/look.css` owns the place and the size of the mark.
          <button
            type="button"
            data-play-mark
            aria-label={labels.play}
            onClick={onPlayMarkTap}
            className="absolute flex items-center justify-center rounded-full bg-brand-solid text-on-brand shadow-lg"
          >
            <Play className="ml-0.5 size-7 fill-current" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={togglePlayback}
        className="min-h-[60px] rounded-[var(--radius-ctl)] bg-brand-solid px-6 font-heading font-semibold text-on-brand shadow-[0_var(--ledge)_0_var(--brand-solid-edge)]"
      >
        {playing ? labels.pause : labels.play}
      </button>
      <ol className={classScreen ? "st-class-lyrics flex flex-col gap-2" : "flex flex-col gap-2"}>
        {song.lines.map((line, index) => {
          const active = index === activeLine;
          return (
            <li
              key={index}
              data-line-index={index}
              aria-current={active ? "true" : undefined}
              className={
                active
                  ? "grid min-h-12 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-3 rounded-2xl border-2 border-[var(--st-lyric-active-border)] bg-[var(--st-lyric-active-bg)] p-3 text-[var(--st-lyric-active-fg)]"
                  : "grid min-h-12 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-3 rounded-2xl border-2 border-transparent p-3 text-fg"
              }
            >
              {active ? (
                <Music data-lyric-icon className="mt-1 size-5 justify-self-center text-brand-fg" strokeWidth={2.4} aria-hidden="true" />
              ) : (
                <span className="mt-1 size-5 justify-self-center" aria-hidden="true" />
              )}
              <span className="flex min-w-0 flex-col">
                <span className="text-lg" lang="en">
                  {line.text}
                </span>
                <span data-action-chip className="text-[16px] leading-[1.6] text-[var(--st-gesture-fg)]" lang="en">
                  {line.gesture}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
