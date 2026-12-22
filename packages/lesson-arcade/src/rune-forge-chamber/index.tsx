"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Award, Clock3, Flame, Hammer, Sparkles, Swords } from "lucide-react";
import type { ArcadeGameProps, ArcadeItem } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { GraphicsMenu, Prompt, Scene } from "../ui";
import { ForgeFlatScene } from "./ForgeFlatScene";
import {
  FORGE_HEAT_MAX,
  FORGE_HEAT_MIN,
  FORGE_MAX_POINTS,
  FORGE_QUENCH_MS,
  forgeCurrentRelic,
  forgePassage,
  forgeResult,
  forgeScore,
  forgeStage,
  forgeStageName,
  prepareForge,
  reduceForge,
  type ForgeAction,
  type ForgeState,
} from "./model";
import styles from "./styles.module.css";

const GAME = "rune-forge-chamber";
const loadForgeWorld = () => import("../three/worlds/forge");
const PRACTICE_ITEMS: readonly ArcadeItem[] = [{ term: "We forge", thaiTranslation: "พวกเราหลอม" }];
const noop = () => undefined;
const zero = () => 0;
const remainingSeconds = (ms: number) => Math.max(0, Math.ceil(ms / 1_000));

type SessionProps = ArcadeGameProps & { sampleOnly?: boolean };

function ForgeSession({
  items,
  seed,
  elapsedMs,
  durationMs,
  ended,
  mode,
  getElapsedMs,
  audioEnabled,
  onComplete,
  onDemoComplete,
  onPracticeComplete,
  sampleOnly = false,
}: SessionProps) {
  const [practice, setPractice] = useState(sampleOnly || !!onPracticeComplete);
  const [state, setState] = useState<ForgeState>(() =>
    practice ? prepareForge(PRACTICE_ITEMS, 32, 0, durationMs) : prepareForge(items, seed, elapsedMs, durationMs),
  );
  const [practiceQuenchProgress, setPracticeQuenchProgress] = useState(0);

  const current = useRef(state);
  const completed = useRef(false);
  const demoCompleted = useRef(false);
  const practiceCompleted = useRef(false);
  const keyboard = useRef(false);
  const board = useRef<HTMLDivElement>(null);
  const draft = useRef<HTMLDivElement>(null);
  const getTime = useRef(getElapsedMs);
  getTime.current = getElapsedMs;

  const { phase, sentence, position, notice } = state;
  const auto = mode === "tutorial";
  const passage = forgePassage(state);
  const wordCount = passage?.words.length ?? 0;
  const stage = forgeStage(position, wordCount, phase);
  const currentRelic = forgeCurrentRelic(sentence);
  const guidedChoice = (practice || auto) && phase === "forging" ? state.correctChoice : null;
  const interactive = !ended && !auto && phase === "forging";

  const dispatch = useCallback((action: ForgeAction) => {
    const next = reduceForge(current.current, action);
    if (next !== current.current) {
      current.current = next;
      setState(next);
    }
  }, []);

  // Sync round clock in live play / teacher / tutorial sessions
  useEffect(() => {
    if (!practice && !ended) {
      dispatch({ type: "tick", at: elapsedMs });
    }
  }, [dispatch, elapsedMs, ended, practice]);

  // Complete scored play round strictly once
  useEffect(() => {
    if (practice || auto || completed.current) return;
    if (!ended && phase !== "ended") return;
    completed.current = true;
    const settleAt = Math.min(durationMs, Math.max(elapsedMs, current.current.elapsed));
    const final = reduceForge(current.current, { type: "tick", at: settleAt });
    if (mode === "play") {
      onComplete(forgeResult(final, final.elapsed));
    }
  }, [auto, durationMs, elapsedMs, ended, mode, onComplete, phase, practice]);

  // Practice quench choreography -> seamlessly start real lesson on the SAME mounted ThreeStage
  useEffect(() => {
    if (!practice || phase !== "quench" || practiceCompleted.current) return;
    const started = performance.now();
    setPracticeQuenchProgress(0);
    const anim = window.setInterval(() => {
      setPracticeQuenchProgress(Math.min(1, (performance.now() - started) / FORGE_QUENCH_MS));
    }, 60);
    const finish = window.setTimeout(() => {
      window.clearInterval(anim);
      setPracticeQuenchProgress(1);
      practiceCompleted.current = true;
      if (sampleOnly) {
        onDemoComplete?.();
      } else {
        const lesson = prepareForge(items, seed, 0, durationMs);
        current.current = lesson;
        setState(lesson);
        setPractice(false);
        setPracticeQuenchProgress(0);
        onPracticeComplete?.();
      }
    }, FORGE_QUENCH_MS);
    return () => {
      window.clearInterval(anim);
      window.clearTimeout(finish);
    };
  }, [durationMs, items, onDemoComplete, onPracticeComplete, phase, practice, sampleOnly, seed]);

  // Teacher classroom projector demo: complete once after the first forged relic's quench wave finishes
  useEffect(() => {
    if (practice || mode !== "teacher" || demoCompleted.current) return;
    if (state.forgedRelics.length === 0) return;

    if (phase !== "quench") {
      demoCompleted.current = true;
      onDemoComplete?.();
      return;
    }

    const remaining = state.quenchEndsAt !== null
      ? Math.max(0, state.quenchEndsAt - state.elapsed)
      : FORGE_QUENCH_MS;
    const timer = window.setTimeout(() => {
      if (demoCompleted.current) return;
      demoCompleted.current = true;
      onDemoComplete?.();
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [mode, onDemoComplete, phase, practice, state.elapsed, state.forgedRelics.length, state.quenchEndsAt]);

  // Automated tutorial self-playing loop (steps through words and advances past quench)
  useEffect(() => {
    if (!auto || ended) return;

    if (phase === "forging" && guidedChoice) {
      const timer = window.setTimeout(() => {
        const now = practice ? current.current.elapsed + 120 : Math.max(getTime.current(), current.current.elapsed + 120);
        if (!practice && now >= durationMs) return;
        dispatch({ type: "rune", choice: guidedChoice, at: now });
      }, practice ? 520 : 680);
      return () => window.clearTimeout(timer);
    }

    if (phase === "quench" && !practice) {
      const timer = window.setTimeout(() => {
        const targetAt = Math.max(getTime.current(), current.current.quenchEndsAt ?? current.current.elapsed + FORGE_QUENCH_MS);
        if (targetAt < durationMs) {
          dispatch({ type: "tick", at: targetAt });
        }
      }, FORGE_QUENCH_MS);
      return () => window.clearTimeout(timer);
    }
  }, [auto, dispatch, durationMs, ended, guidedChoice, phase, practice, sentence, position]);

  // Keep 2-line accepted word strip scrolled to latest word & preserve keyboard focus flow
  useLayoutEffect(() => {
    if (draft.current) {
      draft.current.scrollTop = draft.current.scrollHeight;
    }
    if (keyboard.current && interactive) {
      board.current?.querySelector<HTMLButtonElement>("[data-forge-rune]:not(:disabled)")?.focus({ preventScroll: true });
    }
  }, [interactive, phase, position, sentence]);

  const act = useCallback((choiceId: string, detail: number) => {
    const at = practice ? current.current.elapsed + 50 : getTime.current();
    if (!interactive || (!practice && at >= durationMs)) return;
    keyboard.current = detail === 0;
    dispatch({ type: "rune", choice: choiceId, at });
  }, [dispatch, durationMs, interactive, practice]);

  // Keyboard shortcuts 1–9 for Forging Tray rune buttons (never intercepts GraphicsMenu <select>)
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLSelectElement ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (event.key < "1" || event.key > "9") return;
      const index = Number(event.key) - 1;
      const choice = current.current.choices[index];
      if (!choice) return;
      event.preventDefault();
      act(choice.id, 0);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [act, interactive]);

  const quenchProgress =
    phase !== "quench"
      ? 0
      : practice
        ? practiceQuenchProgress
        : state.quenchStartedAt !== null
          ? Math.max(0, Math.min(1, (state.elapsed - state.quenchStartedAt) / FORGE_QUENCH_MS))
          : 0;

  const visualState = useMemo(
    () => ({
      elapsed: state.elapsed,
      phase,
      position,
      wordCount,
      heat: state.heat,
      streak: state.streak,
      forgedCount: state.forgedRelics.length,
      currentRelicKind: currentRelic.kind,
      notice,
      quenchProgress,
    }),
    [
      currentRelic.kind,
      notice,
      phase,
      position,
      quenchProgress,
      state.elapsed,
      state.forgedRelics.length,
      state.heat,
      state.streak,
      wordCount,
    ],
  );

  if (!passage) {
    return (
      <Scene gameId={GAME} className={styles.scene} backdrop={false}>
        <p className={styles.empty}>บทเรียนนี้ยังไม่มีประโยคสำหรับเตาหลอมเวทมนตร์</p>
      </Scene>
    );
  }

  const heatNorm = Math.max(0, Math.min(1, (state.heat - FORGE_HEAT_MIN) / (FORGE_HEAT_MAX - FORGE_HEAT_MIN)));
  const heatPercent = Math.round(state.heat);
  const timeLeftMs = Math.max(0, durationMs - state.elapsed);
  const wrong = notice?.kind === "wrong";
  const forgedRelicNotice = notice?.kind === "quench" ? notice.relic ?? currentRelic : currentRelic;
  const score = practice ? 0 : forgeScore(state);

  const deskHeading =
    phase === "quench"
      ? "ชุบศาสตราสำเร็จ!"
      : phase === "ended"
        ? "จบรอบเตาหลอม"
        : practice
          ? "ฝึกหลอมรูน"
          : "แบบพิมพ์รูน";

  const feedbackText = wrong
    ? "ไฟเตาหลอมอ่อนลงนิดหน่อย คำที่หลอมไว้ยังอยู่ครบ ลองแตะรูนคำถัดไปอีกครั้ง!"
    : phase === "quench"
      ? `หลอม ${forgedRelicNotice.thaiName} สำเร็จ! เตรียมขึ้นแท่นสะสม`
      : notice?.kind === "strike" && state.streak >= 3
        ? `ตีรูนต่อเนื่อง ${state.streak} ครั้ง! ไฟเตาหลอมลุกโชติช่วง`
        : notice?.kind === "strike"
          ? "ตีรูนเข้าทั่งแล้ว! แตะคำถัดไปเลย"
          : practice
            ? "ลองแตะรูนที่มีกรอบสว่าง เพื่อตีคำแรกลงบนทั่ง"
            : "แตะรูนคำศัพท์ตามลำดับประโยค หรือกดเลข 1–9";

  return (
    <Scene gameId={GAME} className={styles.scene} backdrop={false}>
      <div
        ref={board}
        className={styles.board}
        data-testid="rune-forge-chamber-v3"
        data-motion="full"
        data-phase={phase}
        data-stage={stage}
        data-position={position}
        data-sentence={sentence}
        data-practice={practice || undefined}
      >
        <header className={styles.hud} aria-label="สถานะเตาหลอม">
          <div className={styles.hudLeft}>
            <div className={styles.heatBox} aria-label={`ความร้อนเตาหลอม ${heatPercent} เปอร์เซ็นต์`}>
              <Flame size={16} aria-hidden="true" />
              <span className={styles.heatTrack} aria-hidden="true">
                <i className={styles.heatFill} style={{ "--heat-fill": heatNorm } as CSSProperties} />
              </span>
              <span className={styles.heatValue} data-testid="forge-heat-value">{heatPercent}%</span>
            </div>
            <span className={styles.hudChip} data-testid="forge-relics-count">
              <Swords size={15} aria-hidden="true" />
              ศาสตรา {state.forgedRelics.length}
            </span>
            {state.streak >= 2 && (
              <span className={styles.streakChip} data-testid="forge-streak">
                <Sparkles size={13} aria-hidden="true" />
                คอมโบ {state.streak}
              </span>
            )}
          </div>
          <div className={styles.hudRight}>
            {!practice && (
              <span className={styles.hudChip} data-testid="forge-lesson-score">
                <Award size={15} aria-hidden="true" />
                {score}/{FORGE_MAX_POINTS}
              </span>
            )}
            <span
              className={styles.clockChip}
              data-urgent={!practice && timeLeftMs <= 10_000 ? true : undefined}
              data-testid="forge-round-clock"
            >
              <Clock3 size={15} aria-hidden="true" />
              {practice ? "รอบฝึก" : `${remainingSeconds(timeLeftMs)} วิ`}
            </span>
            <GraphicsMenu />
          </div>
        </header>

        <section className={styles.stageArea}>
          <ThreeStage
            load={loadForgeWorld}
            className={styles.stage}
            role="img"
            aria-label="เตาหลอมเวทมนตร์ ช่างตีเหล็กฝึกหัดกำลังตีรูนบนทั่งเวทมนตร์เพื่อหลอมศาสตราคริสตัล"
            state={visualState}
            fallbackOnly
          >
            <ForgeFlatScene state={state} />
          </ThreeStage>
          <div className={styles.stageBadge} aria-hidden="true">
            <i className={styles.stageDot} />
            <strong>{currentRelic.thaiName}</strong>
            <span>· {forgeStageName(stage)}</span>
          </div>
        </section>

        <section className={styles.desk} aria-label="แท่นหลอมรูนคำศัพท์">
          <div className={styles.deskHeader}>
            <div className={styles.deskTitle}>
              <Hammer size={16} aria-hidden="true" />
              <h2>{deskHeading}</h2>
              <span className={styles.relicPill}>{currentRelic.thaiName}</span>
            </div>
            <span className={styles.progressCount} data-testid="forge-word-progress">
              {position}/{wordCount}
            </span>
          </div>

          <div className={styles.promptArea}>
            <Prompt item={passage.item} kind="sentence" audioEnabled={!practice && audioEnabled} />
          </div>

          <div className={styles.draftWrap}>
            <div ref={draft} className={styles.draft} aria-label="คำอังกฤษที่หลอมแล้ว" lang="en">
              {passage.words.slice(0, position).map((word, index) => (
                <span key={index} className={styles.draftWord}>{word}</span>
              ))}
              {phase === "forging" && <i className={styles.draftCursor} aria-hidden="true" />}
            </div>
          </div>

          <div className={styles.tray} aria-label="วงแหวนรูนคำให้เลือก">
            {phase === "forging" ? (
              <div className={styles.runeGrid}>
                {state.choices.map((choice, index) => (
                  <button
                    key={choice.id}
                    type="button"
                    lang="en"
                    className={styles.runeButton}
                    disabled={!interactive}
                    aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
                    data-forge-rune={choice.id}
                    data-cue={guidedChoice === choice.id || undefined}
                    data-error={wrong && notice?.choiceId === choice.id ? true : undefined}
                    onClick={(event) => act(choice.id, event.detail)}
                  >
                    <span className={styles.keyBadge} aria-hidden="true">{index + 1}</span>
                    <span className={styles.runeLabel}>{choice.label}</span>
                  </button>
                ))}
              </div>
            ) : phase === "quench" ? (
              <div className={styles.quenchBanner} data-testid="forge-quench-banner">
                <span className={styles.quenchTitle}>
                  <Sparkles size={18} aria-hidden="true" />
                  หลอม {forgedRelicNotice.thaiName} สำเร็จ!
                </span>
                <span className={styles.quenchSentence} lang="en">{passage.item.term}</span>
              </div>
            ) : (
              <div className={styles.doneBanner}>
                <Swords size={20} aria-hidden="true" />
                หลอมศาสตราสำเร็จ {state.forgedRelics.length} ชิ้น
              </div>
            )}
          </div>

          <div
            className={styles.feedback}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-cool={wrong || undefined}
          >
            {feedbackText}
          </div>
        </section>
      </div>
    </Scene>
  );
}

export default function RuneForgeChamber(props: ArcadeGameProps) {
  return <ForgeSession {...props} />;
}

export function RuneForgePractice({
  autoDemo = false,
  onComplete,
}: {
  autoDemo?: boolean;
  onComplete?: () => void;
}) {
  return (
    <ForgeSession
      items={PRACTICE_ITEMS}
      seed={32}
      elapsedMs={0}
      durationMs={60_000}
      ended={false}
      mode={autoDemo ? "tutorial" : "teacher"}
      audioEnabled={false}
      getElapsedMs={zero}
      onComplete={noop}
      onDemoComplete={onComplete}
      sampleOnly
    />
  );
}
