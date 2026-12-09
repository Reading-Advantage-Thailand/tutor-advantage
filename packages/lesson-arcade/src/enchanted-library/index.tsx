"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { BookOpen, BookOpenCheck, Check, Clock3, Flame, ShieldCheck, Star } from "lucide-react";
import type { ArcadeGameProps, ArcadeItem } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { LIBRARY_VIEW, libraryScreenPoint, libraryShelfAnchor, type LibraryVisualState } from "../three/worlds/libraryLayout";
import { GraphicsMenu, Prompt, Scene } from "../ui";
import { LibraryFlatScene } from "./LibraryFlatScene";
import {
  createLibrary, LIBRARY_MAX_FLAMES, LIBRARY_MISS_MS, LIBRARY_PICKUP_MS, LIBRARY_STAMP_MS, libraryCollected, libraryGhost, libraryResult,
  libraryVisualTrips, reduceLibrary, type LibraryAction, type LibraryState,
} from "./model";
import styles from "./library.module.css";

const loadWorld = () => import("../three/worlds/library");
const SAMPLE: readonly ArcadeItem[] = [
  { term: "whale", translation: "วาฬ" }, { term: "moon", translation: "ดวงจันทร์" }, { term: "sun", translation: "ดวงอาทิตย์" },
];
const SAMPLE_SEED = 5;
const SAMPLE_AT = 4_100;
const zero = () => 0;
const noop = () => undefined;

const shelfStyle = [0, 1, 2].map((i) => {
  const { minWidth, minHeight } = LIBRARY_VIEW;
  const p = libraryScreenPoint(libraryShelfAnchor(i), minWidth, minHeight);
  return {
    "--book-x": (p.x - .5) * minWidth,
    "--book-y": (p.y - .5) * minHeight,
  } as CSSProperties;
});

type Props = ArcadeGameProps & { sampleOnly?: boolean };
type Display = Pick<LibraryState, "shelves"> & { prompt: LibraryState["prompts"][number] };

function freshPractice() {
  return reduceLibrary(createLibrary(SAMPLE, SAMPLE_SEED, 60_000, 1), { type: "tick", atMs: SAMPLE_AT });
}

function LibrarySession({ items, seed, durationMs, elapsedMs, ended, mode, getElapsedMs,
  audioEnabled, onComplete, onDemoComplete, onPracticeComplete, sampleOnly }: Props) {
  const [practice, setPractice] = useState(!!onPracticeComplete || !!sampleOnly);
  const [state, setState] = useState(() => practice ? freshPractice() : reduceLibrary(createLibrary(items, seed, durationMs), { type: "tick", atMs: elapsedMs }));
  const current = useRef(state);
  const previous = useRef<Display | null>(null);
  const finished = useRef(false);
  const demonstrated = useRef(false);
  const clock = useRef(getElapsedMs);
  clock.current = getElapsedMs;
  const nextLesson = useRef({ items, seed, durationMs, onPracticeComplete, onDemoComplete });
  nextLesson.current = { items, seed, durationMs, onPracticeComplete, onDemoComplete };
  const board = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);
  const { promptIndex, feedback, trips, elapsedMs: now } = state;
  const livePrompt = state.prompts[promptIndex];
  const showLast = !!previous.current && (!livePrompt || (practice && (state.delivered > 0 || state.reviewKeys.size > 0)));
  const prompt = showLast ? previous.current?.prompt : livePrompt;
  const shelves = showLast && previous.current ? previous.current.shelves : state.shelves;
  const lastTrip = trips.at(-1);
  const locked = showLast || state.unlockAtMs !== null;
  const interactive = mode !== "tutorial" && !ended && !state.ended && !locked && !!livePrompt;
  const cue = (practice || mode === "tutorial") && !locked && livePrompt
    ? shelves.findIndex(book => book?.meaningKey === livePrompt.meaningKey) : -1;
  const ghost = libraryGhost(state.seed, now);
  const collected = libraryCollected(state);
  const stamp = trips.find(trip => now >= trip.startedAtMs + LIBRARY_STAMP_MS);
  const opening = lastTrip && now - lastTrip.startedAtMs < LIBRARY_PICKUP_MS ? lastTrip : null;
  const accepted = feedback?.kind === "delivered" ? feedback : null;
  const wrong = feedback?.kind === "wrong";
  const passed = feedback?.kind === "passed";
  const reveal = wrong || passed ? feedback : null;
  const picked = !reveal && (lastTrip?.promptIndex === promptIndex || showLast) ? lastTrip?.shelf ?? null : null;
  const presentation: LibraryVisualState = {
    ghostShelf: ghost.shelf, ghostPhase: ghost.phase, trips: libraryVisualTrips(state),
    pickedShelf: picked, collected, books: shelves.map(Boolean), wrongShelf: wrong ? feedback.shelf : null,
    flames: state.flames, stars: state.stars,
    mistake: wrong ? { shelf: feedback.shelf, correctShelf: feedback.correctShelf, elapsedMs: now - feedback.startedAtMs } : null,
  };

  const dispatch = useCallback((action: LibraryAction) => {
    const before = current.current;
    const next = reduceLibrary(before, action);
    if (next === before) return;
    if ((action.type === "take" || action.type === "pass") && next.feedback !== before.feedback && next.feedback?.promptIndex === action.promptIndex) {
      previous.current = { shelves: before.shelves, prompt: before.prompts[action.promptIndex] };
    }
    current.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (!practice) dispatch({ type: ended ? "finish" : "tick", atMs: Math.min(elapsedMs, durationMs) });
  }, [dispatch, durationMs, elapsedMs, ended, practice]);

  const unlockAt = state.unlockAtMs;
  useEffect(() => {
    if (practice || ended || state.ended || unlockAt === null || unlockAt >= durationMs) return;
    const timer = window.setTimeout(() => dispatch({ type: "tick", atMs: Math.max(unlockAt, clock.current()) }),
      Math.max(0, unlockAt - clock.current()));
    return () => window.clearTimeout(timer);
  }, [dispatch, durationMs, ended, practice, state.ended, unlockAt]);

  // Freeze the sample while the child reads. Play the entire delivery using the real game clock.
  const practiceOutcome = !practice ? null : state.reviewKeys.size ? "miss" : state.delivered ? "rescue" : null;
  useEffect(() => {
    if (!practiceOutcome || demonstrated.current) return;
    const start = performance.now();
    const advance = () => dispatch({ type: "tick", atMs: SAMPLE_AT + Math.floor(performance.now() - start) });
    const timer = window.setInterval(advance, 50);
    const transition = window.setTimeout(() => {
      advance();
      window.clearInterval(timer);
      if (practiceOutcome === "miss") {
        const fresh = freshPractice();
        current.current = fresh;
        previous.current = null;
        setState(fresh);
        return;
      }
      demonstrated.current = true;
      const setup = nextLesson.current;
      if (sampleOnly) setup.onDemoComplete?.();
      else {
        const fresh = createLibrary(setup.items, setup.seed, setup.durationMs);
        current.current = fresh;
        previous.current = null;
        setState(fresh);
        setPractice(false);
        setup.onPracticeComplete?.();
      }
    }, practiceOutcome === "miss" ? LIBRARY_MISS_MS : LIBRARY_STAMP_MS + 260);
    return () => { window.clearInterval(timer); window.clearTimeout(transition); };
  }, [dispatch, practiceOutcome, sampleOnly]);

  useEffect(() => {
    if (!practice && mode === "teacher" && collected > 0 && !demonstrated.current) {
      demonstrated.current = true;
      onDemoComplete?.();
    }
    if (!practice && mode === "play" && state.ended && !finished.current) {
      finished.current = true;
      onComplete(libraryResult(state, state.elapsedMs));
    }
  }, [collected, mode, onComplete, onDemoComplete, practice, state]);

  useEffect(() => {
    if (mode !== "tutorial" || ended || state.ended || !livePrompt || cue < 0) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: "take", atMs: practice ? SAMPLE_AT : clock.current(),
        shelf: cue, bookKey: livePrompt.key, promptIndex });
    }, practice ? 700 : 950);
    return () => window.clearTimeout(timer);
  }, [cue, dispatch, ended, livePrompt, mode, practice, promptIndex, state.ended]);

  useLayoutEffect(() => {
    const focus = document.activeElement;
    if (keyboard.current && interactive && (!board.current?.contains(focus) || focus?.matches("button:disabled"))) {
      board.current?.querySelector<HTMLButtonElement>("button[data-scene-target]:not(:disabled)")?.focus({ preventScroll: true });
    }
  }, [interactive, promptIndex]);

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = ["ArrowDown", "ArrowRight"].includes(event.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    keyboard.current = true;
    const books = Array.from(board.current?.querySelectorAll<HTMLButtonElement>("button[data-scene-target]") ?? []);
    for (let n = 1; n <= books.length; n++) {
      const target = books[(index + step * n + books.length) % books.length];
      if (!target.disabled) { target.focus({ preventScroll: true }); return; }
    }
  };
  const take = (shelf: number, detail: number) => {
    const book = shelves[shelf];
    const atMs = practice ? SAMPLE_AT : clock.current();
    if (!interactive || !book || atMs >= durationMs) return;
    keyboard.current = detail === 0;
    dispatch({ type: "take", shelf, bookKey: book.key, promptIndex, atMs });
  };

  const pass = (detail: number) => {
    const atMs = clock.current();
    if (practice || !interactive || !state.passAvailable || atMs >= durationMs) return;
    keyboard.current = detail === 0;
    dispatch({ type: "pass", promptIndex, atMs });
  };
  const instruction = wrong ? "ไฟดับ 1 ดวง · ดูคำแปลที่ถูก" : passed ? "ผ่านคำนี้ · ดูคำแปลที่ถูก"
    : accepted && locked && !practice && !accepted.star ? `ถูกติดกัน ${state.streak}/3 คำ`
    : practice ? "รอบฝึก · แตะคำแปลที่มีกรอบ" : "แตะคำแปล กู้หนังสือก่อนโคมดับ";

  return <Scene gameId="enchanted-library" className={styles.scene} backdrop={false}>
    <div ref={board} className={styles.board} data-testid="enchanted-library-v3" data-prompt-index={promptIndex}
      data-delivered={state.delivered} data-collected={collected} data-practice={practice || undefined}
      data-flames={state.flames} data-stars={state.stars} data-streak={state.streak}>
      <header className={styles.hud}>
        <div className={styles.flames} role="img" aria-label={`ไฟโคมเหลือ ${state.flames} จาก ${LIBRARY_MAX_FLAMES} ดวง`}>
          {Array.from({ length: LIBRARY_MAX_FLAMES }, (_, index) =>
            <Flame key={index} size={18} aria-hidden="true" data-lit={index < state.flames || undefined} />)}
        </div>
        <span className={styles.stamps} role="img" aria-label={`กู้หนังสือ ${collected} จาก ${state.prompts.length} เล่ม`}>
          <BookOpenCheck size={17} aria-hidden="true" /><b>{collected}/{state.prompts.length}</b>
          {stamp && <i key={stamp.promptIndex} className={styles.inkStamp} aria-hidden="true" />}
        </span>
        <span className={styles.stars} role="img" aria-label={`ดาว ${state.stars} ดวง`}>
          <Star size={16} aria-hidden="true" /><b>{state.stars}</b>
        </span>
        {!practice && <span className={styles.clock}><Clock3 size={16} aria-hidden="true" />{Math.ceil(Math.max(0, durationMs - now) / 1000)} วิ</span>}
        <GraphicsMenu />
      </header>
      <div className={styles.question}>
        <h2 data-testid="library-prompt">{prompt ? <Prompt item={prompt} kind="vocabulary" audioEnabled={!practice && audioEnabled} /> : "ยังไม่มีคำศัพท์ให้จับคู่"}</h2>
        <p>{instruction}</p>
      </div>
      <section className={styles.field} aria-label="ชั้นหนังสือคำแปล">
        <ThreeStage load={loadWorld} state={presentation} className={styles.world} fallbackOnly>
          <LibraryFlatScene state={presentation} />
        </ThreeStage>
        <div className={styles.bookLayer}>
          {shelves.map((book, i) => {
            const haunted = ghost.phase !== "away" && ghost.shelf === i;
            return <button key={i} type="button" className={styles.book} style={shelfStyle[i]}
              data-scene-target={`book-${i}`} data-cover={i} data-long={book && book.translation.length > 19 || undefined} data-empty={!book || undefined}
              data-cue={cue === i || undefined} data-accepted={picked === i || undefined} data-answer={reveal?.correctShelf === i || undefined} data-wrong={wrong && feedback.shelf === i || undefined}
              disabled={!book || !interactive} onKeyDown={event => navigate(event, i)} onClick={event => take(i, event.detail)}
              aria-label={book ? `ชั้น ${i + 1} ${book.translation}${reveal?.correctShelf === i ? " คำเฉลยที่ถูก" : wrong && feedback.shelf === i ? " เล่มที่เลือกผิด" : ""}${haunted ? " มีผี ตอบถูกแล้วมีโล่" : ""}` : `ชั้น ${i + 1} ว่าง`}>
              {book && <span lang="th">{book.translation}</span>}
              {opening?.shelf === i && <i key={opening.promptIndex} className={styles.bindingGlint} aria-hidden="true" />}
            </button>;
          })}
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={styles.notice} role="status" aria-atomic="true" data-feedback={feedback?.kind}>
          {reveal ? <><BookOpen size={18} aria-hidden="true" /><span>เฉลย · <b lang="en">{reveal.word.term}</b> → {reveal.word.translation}</span></>
            : accepted?.star ? <><Star size={20} aria-hidden="true" /><span>{accepted.restored ? "ได้ดาว! เติมไฟ 1 ดวง" : "ได้ดาว! ไฟโคมเต็มแล้ว"}</span></>
            : accepted ? <><Check size={18} aria-hidden="true" /><span><b lang="en">{accepted.word.term}</b> → {accepted.word.translation}</span>
                {accepted.warded && <ShieldCheck size={18} aria-label="โล่พาผ่านผี" />}</>
            : practice ? <><BookOpen size={18} aria-hidden="true" /><span>แต่ละชั้นมีสัตว์กระดาษซ่อนอยู่</span></>
            : <><Star size={17} aria-hidden="true" /><span>{state.streak ? `ถูกติดกัน ${state.streak}/3 · ครบแล้วเติมไฟ` : "ถูกติดกัน 3 คำ ได้ดาวและเติมไฟ"}</span></>}
        </div>
        {!practice && mode !== "tutorial" && <button className={styles.pass} type="button" data-pass
          disabled={!interactive || !state.passAvailable} onClick={event => pass(event.detail)}>
          {state.passAvailable ? "ขอผ่าน 1 ครั้ง" : "ใช้สิทธิ์ผ่านแล้ว"}
        </button>}
      </footer>
    </div>
  </Scene>;
}

export default function EnchantedLibrary(props: ArcadeGameProps) { return <LibrarySession {...props} />; }
export function LibraryPractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  return <LibrarySession items={SAMPLE} seed={SAMPLE_SEED} elapsedMs={0} durationMs={60_000} ended={false}
    mode={autoDemo ? "tutorial" : "teacher"} getElapsedMs={zero} onComplete={noop} audioEnabled={false} onDemoComplete={onComplete} sampleOnly />;
}
