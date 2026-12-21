"use client";

import { BookOpen, Check, Clock3, Hourglass, Sparkles, X } from "lucide-react";
import { memo, useEffect, useRef, type CSSProperties } from "react";
import { ThreeStage } from "../three/ThreeStage";
import { GraphicsMenu, Prompt, Scene } from "../ui";
import { FlatRunnerScene } from "./FlatRunnerScene";
import type { WizardState } from "./model";
import styles from "./wizard.module.css";

const GAME = "wizard-vs-zombie";
const loadWorld = () => import("../three/worlds/wizard");
const obstacleNames = { bridge: "สะพานขาด", cart: "รถเข็นขวางทาง", vines: "เถาวัลย์ขวางทาง" };
const sides = [0, 1] as const;
type Side = typeof sides[number];

const ChoiceMeasure = memo(function ChoiceMeasure({ deck }: { deck: WizardState["deck"] }) {
  const labels = new Set(deck.flatMap((q) => q.choices.map((choice) => choice.label)));
  // All phrases share one hidden grid cell. Its tallest wrap reserves the thumb row for the entire round.
  return <div aria-hidden="true" className={styles.sizer}>
    {Array.from(labels, (label) => <span className={styles.measureChoice} key={label}>{label}</span>)}
  </div>;
});

const endingText = {
  complete: "ร่ายคาถาครบบท!", caught: "ฝูงซอมบี้ไล่ทันแล้ว", time: "หมดเวลาแล้ว",
  closed: "คุณครูจบรอบแล้ว", empty: "บทนี้มีคำแปลไม่พอสำหรับสร้างด่าน",
};

export function WizardRunnerView({ state, active, onChoose, durationMs, audioEnabled, practice = false, demonstrating = false }: {
  state: WizardState; active: boolean; onChoose: (side: Side, encounterId: number) => void;
  durationMs?: number; audioEnabled: boolean; practice?: boolean; demonstrating?: boolean;
}) {
  const layout = useRef<HTMLDivElement>(null);
  const pointerGate = useRef<number | null>(null);
  const { phase, question, encounterId, outcome, gap } = state;
  useEffect(() => { pointerGate.current = null; }, [practice, encounterId]);
  const opened = phase === "choice";
  const feedback = phase === "feedback";
  const finished = phase === "finished" || phase === "finale";
  const caught = state.endReason === "caught";
  const interactive = active && opened;
  const complete = state.endReason === "complete";
  const showAnswers = !!question && (opened || feedback);
  const remaining = Math.max(0, state.transitionAtMs - state.elapsedMs);
  const timedChoice = opened && Number.isFinite(state.transitionAtMs);
  const fraction = timedChoice ? Math.min(1, remaining / Math.max(1, state.transitionAtMs - state.startedAtMs)) : 0;
  const seconds = durationMs === undefined ? undefined : Math.max(0, Math.ceil((durationMs - (state.finishedAtMs ?? state.elapsedMs)) / 1000));

  useEffect(() => {
    if (!interactive) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      const target = event.target;
      if (target instanceof HTMLElement && target !== document.body) {
        if (!layout.current?.contains(target) ||
          target.closest("input,select,textarea,[contenteditable=true],[aria-expanded=true],[aria-haspopup]")) return;
      }
      event.preventDefault();
      onChoose(event.key === "ArrowLeft" ? 0 : 1, encounterId);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [encounterId, interactive, onChoose]);

  const successText = practice ? "ข้ามสะพานได้แล้ว" : "ได้รูนแล้ว";
  const instruction = caught ? endingText.caught : finished ? "" :
    feedback ? (outcome === "correct" ? successText : outcome === "missed" ? "หมดเวลาเลือก" : "สะดุดแล้ว จำคำนี้ไว้") :
    opened ? (demonstrating ? "ดูตัวอย่างการเลือกคำแปล" : practice ? "ลองแตะคำแปลที่มีกรอบสีทอง" : "แตะคำแปลเพื่อร่ายเวท") :
    "ข้างหน้ามี";
  const endTitle = practice && complete ? "ผ่านสะพานแล้ว" : state.endReason ? endingText[state.endReason] : "";

  return (
    <Scene gameId={GAME} className={styles.scene}>
      <div ref={layout} className={styles.layout} role="group" aria-label="พ่อมดวิ่งหนีฝูงซอมบี้"
        data-testid={practice ? "wizard-practice" : "wizard-runner"} data-practice={practice || undefined}
        data-phase={phase} data-encounter={encounterId} data-outcome={outcome ?? undefined}
        data-wizard-obstacle={state.obstacle} data-end={state.endReason ?? undefined}>
        <header className={styles.hud}>
          {practice ? <span className={styles.practiceMark}>ฝึกข้ามสะพาน</span> : <span className={styles.book} data-wizard-runes={state.runes}
            aria-label={`รูนในคัมภีร์ ${state.runes} จาก ${state.deck.length}`}>
            <BookOpen aria-hidden="true" size={21} /><span>รูน</span><strong>{state.runes}/{state.deck.length}</strong>
          </span>}
          <span className={styles.hudEnd}>
            {seconds !== undefined && <span className={styles.clock} data-wizard-clock={seconds} data-urgent={seconds <= 10}
              aria-label={`เวลารอบเหลือ ${seconds} วินาที`}><Clock3 size={17} aria-hidden="true" />{seconds} วิ</span>}
            <GraphicsMenu />
          </span>
        </header>
        <div className={styles.board} data-wizard-gap={gap} data-close={gap === 1 || undefined}>
          <ThreeStage load={loadWorld} state={state} className={styles.stage} data-wizard-field fallbackOnly aria-hidden="true">
            <FlatRunnerScene state={state} />
          </ThreeStage>
          {gap === 1 && !finished && <span className={styles.danger}><i />ซอมบี้ประชิด!</span>}
        </div>
        <section className={styles.dock} aria-label="เลือกคาถา" data-wizard-dock>
          <div className={styles.reading} aria-live="polite" aria-atomic="true">
            {instruction && <div className={styles.instruction}>{feedback && (outcome === "correct" ? <Sparkles /> : <Hourglass />)}{instruction}</div>}
            <div className={styles.prompt} data-feedback={feedback || caught || undefined} data-wizard-term={question?.item.term}>
              {(feedback || caught) && question ?
                <><bdi lang="en">{question.item.term}</bdi><span aria-hidden="true" className={styles.pairArrow}>→</span><span>{question.meaning}</span></> : finished ? endTitle :
                opened && question ? <Prompt item={question.item} audioEnabled={audioEnabled && !demonstrating} kind="vocabulary" /> :
                obstacleNames[state.obstacle]}
            </div>
          </div>
          <div className={styles.timeTrack} role="progressbar" aria-label="เวลาเลือกคำแปล"
            aria-valuemax={100} aria-valuemin={0} aria-valuenow={Math.round(fraction * 100)}
            aria-hidden={!timedChoice} data-open={timedChoice} data-urgent={timedChoice && fraction < .28}>
            <i style={{ "--remaining": fraction } as CSSProperties} />
          </div>
          <div className={styles.choices}>
            <ChoiceMeasure deck={state.deck} />
            {sides.map((side) => {
              const choice = question?.choices[side];
              const mark = feedback ? choice?.correct ? "right" : state.selectedSide === side ? "wrong" : undefined : undefined;
              const guide = opened && (practice || demonstrating) && choice?.correct;
              return <button key={side} type="button" className={styles.choice} disabled={!interactive}
                data-wizard-choice={side} data-visible={showAnswers} data-guide={guide || undefined} data-result={mark}
                aria-hidden={!showAnswers} aria-keyshortcuts={side === 0 ? "ArrowLeft" : "ArrowRight"}
                onPointerDown={() => { pointerGate.current = encounterId; }}
                onPointerCancel={() => { pointerGate.current = null; }}
                onClick={(event) => {
                  if (interactive && (event.detail === 0 || pointerGate.current === encounterId)) onChoose(side, encounterId);
                  pointerGate.current = null;
                }}>
                <span>{choice?.label}</span>
                {mark && <i className={styles.answerMark} aria-hidden="true">{mark === "right" ? <Check /> : <X />}</i>}
              </button>;
            })}
          </div>
        </section>
      </div>
    </Scene>
  );
}
