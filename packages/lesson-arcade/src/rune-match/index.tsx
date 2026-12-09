"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { BookOpen, Clock3, Diamond, Flame, Heart, Shield, Swords, WandSparkles } from "lucide-react";
import type { ArcadeGameProps, ArcadeItem } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { runeBattleFrame, type RuneVisualState } from "../three/worlds/runeLayout";
import { GraphicsMenu, Scene } from "../ui";
import { createRunes, findRunePair, reduceRunes, runeResult, RUNE_GUARD_CONTACT_MS, RUNE_MATCH_GOAL, type RuneAction, type RuneEvent } from "./model";
import { RuneFlatScene } from "./RuneFlatScene";
import styles from "./runes.module.css";

const loadWorld = () => import("../three/worlds/rune");
const SAMPLE: readonly ArcadeItem[] = [
  { term: "sun", translation: "ดวงอาทิตย์" },
  { term: "moon", translation: "ดวงจันทร์" },
  { term: "star", translation: "ดาว" },
];
const SAMPLE_SEED = 9;
const zero = () => 0;
const noop = () => undefined;

function combatCaption(event: RuneEvent, age: number, hit: boolean) {
  if (event.kind === "wrong") return hit ? "เสียหัวใจ 1 ดวง · เฉลย" : "คำแปลยังไม่ตรง · เฉลย";
  if (event.kind === "strike") return hit ? "ยิงโดน! เกราะแตก 1 ชิ้น" : "ยิงรูน!";
  if (hit) return "สะท้อนโดน! เกราะแตก 1 ชิ้น";
  return age < RUNE_GUARD_CONTACT_MS ? "กางโล่!" : "สะท้อนกลับ!";
}

function RuneSession({ items, seed, durationMs, elapsedMs, getElapsedMs, ended, mode, audioEnabled,
  onComplete, onDemoComplete, onPracticeComplete, sampleOnly }: ArcadeGameProps & { sampleOnly?: boolean }) {
  const [practice, setPractice] = useState(!!onPracticeComplete || !!sampleOnly);
  const [state, setState] = useState(() => practice ? createRunes(SAMPLE, SAMPLE_SEED) :
    reduceRunes(createRunes(items, seed, durationMs), { type: "tick", atMs: elapsedMs }));
  const current = useRef(state);
  const clock = useRef(getElapsedMs);
  clock.current = getElapsedMs;
  const setup = useRef({ items, seed, durationMs, onPracticeComplete, onDemoComplete });
  setup.current = { items, seed, durationMs, onPracticeComplete, onDemoComplete };
  const demonstrated = useRef(false);
  const finished = useRef(false);
  const nextDemo = useRef(580);
  const audio = useRef<HTMLAudioElement | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);
  const dispatch = useCallback((action: RuneAction) => {
    const next = reduceRunes(current.current, action);
    if (next !== current.current) { current.current = next; setState(next); }
  }, []);
  const { cells, selected, event, guardTurn } = state;
  const terms = cells.filter(tile => tile.face === "term");
  const meanings = cells.filter(tile => tile.face === "meaning");
  const guided = practice || mode === "tutorial";
  const ready = !ended && !state.ended && !event && mode !== "tutorial";
  const chosen = selected ?? event?.from ?? null;
  const now = state.elapsedMs;
  const presentation: RuneVisualState = {
    hearts: state.hearts, bossHp: state.bossHp, matched: state.matched, guardTurn,
    columns: terms.length, selection: chosen,
    event: event ? { id: event.id, kind: event.kind, from: event.from, ageMs: Math.max(0, now - event.startedAtMs) } : null,
  };
  const impact = runeBattleFrame(presentation, false);

  useEffect(() => {
    if (!practice) dispatch({ type: ended ? "finish" : "tick", atMs: elapsedMs });
  }, [dispatch, elapsedMs, ended, practice]);

  // Settle against the clock even when the next host frame is up to 100ms away.
  useEffect(() => {
    if (!event || practice || ended || state.ended) return;
    const timer = window.setTimeout(() => dispatch({ type: "tick", atMs: Math.max(event.untilMs, clock.current()) }),
      Math.max(0, event.untilMs - clock.current()));
    return () => window.clearTimeout(timer);
  }, [dispatch, ended, event, practice, state.ended]);

  // A sample waits for both touches. Its local animation clock never touches the Lesson clock.
  useEffect(() => {
    if (!practice || !event || demonstrated.current) return;
    const start = performance.now();
    const animationMs = event.untilMs - event.startedAtMs;
    const timer = window.setInterval(() => dispatch({ type: "tick", atMs:
      event.startedAtMs + Math.min(animationMs - 1, Math.floor(performance.now() - start)) }), 50);
    const done = window.setTimeout(() => {
      window.clearInterval(timer);
      if (event.kind === "wrong") {
        const fresh = createRunes(SAMPLE, SAMPLE_SEED);
        current.current = fresh;
        setState(fresh);
      } else {
        demonstrated.current = true;
        const lesson = setup.current;
        if (sampleOnly) lesson.onDemoComplete?.();
        else {
          const fresh = createRunes(lesson.items, lesson.seed, lesson.durationMs);
          current.current = fresh;
          setState(fresh);
          setPractice(false);
          lesson.onPracticeComplete?.();
        }
      }
    }, animationMs);
    return () => { window.clearInterval(timer); window.clearTimeout(done); };
  }, [dispatch, event, practice, sampleOnly]);

  useEffect(() => {
    if (mode !== "tutorial" || event || ended || state.ended || demonstrated.current || state.matched >= 2) return;
    const pair = selected === null ? findRunePair(cells) : null;
    const cell = selected === null ? pair?.[0] ?? -1 :
      cells.findIndex(tile => tile.face === "meaning" && tile.word.meaningKey === cells[selected].word.meaningKey);
    if (cell < 0) return;
    const act = () => dispatch({ type: "pick", cell, tileId: cells[cell].id, atMs: practice ? 0 : clock.current() });
    if (practice) {
      const timer = window.setTimeout(act, selected === null ? 460 : 620);
      return () => window.clearTimeout(timer);
    }
    if (now < nextDemo.current) return;
    nextDemo.current = now + (selected === null ? 760 : 1500);
    act();
  }, [mode, event, ended, state.ended, state.matched, practice, cells, selected, now, dispatch]);

  useEffect(() => {
    if (practice || finished.current) return;
    const done = current.current;
    if (mode === "play") {
      if (!done.ended) return;
      finished.current = true;
      onComplete(runeResult(done));
    } else if (!demonstrated.current && (done.ended || (!done.event && done.matched >= (mode === "tutorial" ? 2 : 1)))) {
      demonstrated.current = true;
      onDemoComplete?.();
    }
  }, [mode, onComplete, onDemoComplete, practice, state]);

  useEffect(() => {
    if (ended || !audioEnabled) audio.current?.pause();
    return () => audio.current?.pause();
  }, [audioEnabled, ended]);

  useLayoutEffect(() => {
    if (!keyboard.current || !ready || !board.current) return;
    const active = document.activeElement;
    if (active && active !== document.body && !active.hasAttribute("data-scene-target")) return;
    const row = selected === null ? "term" : "meaning";
    board.current.querySelector<HTMLButtonElement>(`[data-face="${row}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }, [ready, selected, state.wave, practice]);

  function pick(cell: number, detail: number) {
    const tile = cells[cell];
    if (!ready || !tile || (tile.face === "meaning" && selected === null)) return;
    const atMs = practice ? 0 : clock.current();
    if (!practice && atMs >= durationMs) { dispatch({ type: "tick", atMs }); return; }
    keyboard.current = detail === 0;
    if (!practice && audioEnabled && tile.face === "term" && tile.word.audioUrl && current.current.selected !== cell) {
      audio.current ??= new Audio();
      audio.current.src = tile.word.audioUrl;
      void audio.current.play()?.catch(() => undefined);
    }
    dispatch({ type: "pick", cell, tileId: tile.id, atMs });
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, cell: number) {
    if (!board.current || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const row = event.key === "ArrowUp" ? "term" : event.key === "ArrowDown" ? "meaning" : cells[cell].face;
    const buttons = Array.from(board.current.querySelectorAll<HTMLButtonElement>(`[data-face="${row}"]:not(:disabled)`));
    if (!buttons.length) return;
    event.preventDefault();
    const offset = event.key === "ArrowLeft" ? -1 : 1;
    const i = buttons.indexOf(event.currentTarget);
    buttons[i < 0 ? 0 : (i + offset + buttons.length) % buttons.length].focus();
  }

  const guidedTerm = guided && !event && selected === null ? findRunePair(cells)?.[0] : null;
  const longMeanings = state.vocabulary.some(word => word.meaning.length > 20);
  return <Scene gameId="rune-match" className={styles.scene} backdrop={false}>
    <div ref={board} className={styles.board} data-testid="rune-match-v3" data-wave={state.wave}
      data-matched={state.matched} data-hearts={state.hearts} data-guard={guardTurn} data-practice={practice || undefined}
      data-long={longMeanings || undefined}>
      <header className={styles.hud}>
        <div className={styles.hearts} role="img" aria-label={`หัวใจเหลือ ${impact.hearts} จาก 3 ดวง`}>
          {[0, 1, 2].map(i => <Heart key={i} size={19} aria-hidden="true" data-full={i < impact.hearts || undefined} />)}
        </div>
        <span className={styles.clock}>{practice ? "รอบฝึก" : <><Clock3 size={16} aria-hidden="true" />{Math.ceil(Math.max(0, durationMs - now) / 1000)} วิ</>}</span>
        <GraphicsMenu />
      </header>
      <div className={styles.arena}>
        <ThreeStage load={loadWorld} state={presentation} className={styles.world} fallbackOnly>
          <RuneFlatScene state={presentation} />
        </ThreeStage>
        <div className={styles.armor} role="meter" aria-label="เกราะผู้พิทักษ์" aria-valuenow={impact.hp} aria-valuemin={0} aria-valuemax={RUNE_MATCH_GOAL}>
          <Shield aria-hidden="true" size={13} /><span>เกราะ<span className={styles.guardianName}>ผู้พิทักษ์</span></span>
          <span className={styles.shards} aria-hidden="true">{Array.from({ length: RUNE_MATCH_GOAL }, (_, i) =>
            <i key={i} data-full={i < impact.hp || undefined} />)}</span><b>{impact.hp}/{RUNE_MATCH_GOAL}</b>
        </div>
      </div>
      <div className={styles.console}>
        <div className={styles.notice} role="status" aria-atomic="true" data-kind={event?.kind ?? (guardTurn ? "warning" : "ready")}>
          {event ? <>
            {event.kind === "wrong" ? <BookOpen aria-hidden="true" /> : event.kind === "guard" ? <Shield aria-hidden="true" /> : <Swords aria-hidden="true" />}
            <div>
              <strong aria-hidden="true">{combatCaption(event, now - event.startedAtMs, event.kind === "wrong" ? impact.hearts === state.hearts : impact.hp === state.bossHp)}</strong>
              <span className={styles.srOnly}>{event.kind === "wrong" ? "คำแปลยังไม่ตรง เสียหนึ่งหัวใจ เฉลย" : event.kind === "guard" ? "จับคู่ถูก สะท้อนเวท" : "จับคู่ถูก ยิงรูน"}</span>
              <span><b lang="en">{event.word.term}</b> → {event.word.meaning}</span></div>
          </> : <>
            {guardTurn ? <Shield /> : <WandSparkles />}
            <strong>{!terms.length ? "ยังไม่มีคำศัพท์ให้จับคู่" : guardTurn ? "ผู้พิทักษ์เตรียมยิง! จับคู่เพื่อสะท้อนเวท" : practice ? "ลองจับคู่ แล้วดูรูนยิงเวท" : "จับคู่เพื่อยิงเกราะผู้พิทักษ์"}</strong>
          </>}
        </div>
        {(["term", "meaning"] as const).map(face => {
          const isTerm = face === "term";
          const active = !event && (isTerm ? selected === null : selected !== null);
          const choices = isTerm ? terms : meanings;
          return <div className={styles.row} key={face} data-row={face} data-active={active || undefined} role="group"
            aria-label={isTerm ? "เลือกรูนคำอังกฤษ" : "เลือกความหมาย"}>
            <h3><i aria-hidden="true">{isTerm ? 1 : 2}</i>{isTerm ? "เลือกรูนอังกฤษ" : "แตะคำแปล"}</h3>
            <div className={styles.tiles}>
              {choices.map((tile, i) => {
                const cell = isTerm ? i : terms.length + i;
                const label = isTerm ? tile.word.term : tile.word.meaning;
                const cue = isTerm ? cell === guidedTerm : guided && !event && selected !== null && tile.word.meaningKey === cells[selected].word.meaningKey;
                const selectedTerm = isTerm && chosen === cell;
                return <button key={cell} type="button" className={styles.tile} data-scene-target={`rune-${cell}`}
                  data-face={face} data-color={isTerm ? i : undefined} data-selected={selectedTerm || undefined}
                  data-cue={cue || undefined} data-wrong={event?.kind === "wrong" && event.to === cell || undefined}
                  data-reveal={event?.kind === "wrong" && event.correctCell === cell || undefined}
                  data-cast={event && event.kind !== "wrong" && event.to === cell || undefined}
                  aria-pressed={isTerm ? selectedTerm : undefined} aria-label={`${isTerm ? "คำอังกฤษ" : "คำแปล"} ${label}`}
                  disabled={!ready || (!isTerm && selected === null)} onClick={e => pick(cell, e.detail)} onKeyDown={e => navigate(e, cell)}>
                  {isTerm && (i === 0 ? <Diamond aria-hidden="true" /> : <Flame aria-hidden="true" />)}
                  <span lang={isTerm || !/[\u0e00-\u0e7f]/u.test(label) ? "en" : "th"}>{label}</span>
                </button>;
              })}
            </div>
          </div>;
        })}
      </div>
    </div>
  </Scene>;
}

export default function RuneMatch(props: ArcadeGameProps) { return <RuneSession {...props} />; }
export function RunePractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  return <RuneSession items={SAMPLE} seed={SAMPLE_SEED} durationMs={60_000} elapsedMs={0} ended={false}
    getElapsedMs={zero} mode={autoDemo ? "tutorial" : "teacher"} audioEnabled={false} onComplete={noop}
    onDemoComplete={onComplete} sampleOnly />;
}
