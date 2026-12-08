"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowUpRight, Check, Clock3, FlaskConical, RotateCcw } from "lucide-react";
import type { ArcadeGameProps, ArcadeItem } from "../contracts";
import { ThreeStage } from "../three/ThreeStage";
import { asset, GraphicsMenu, Prompt, Scene } from "../ui";
import { nextPotionWord, potionOptions, potionResult, preparePotion, reducePotion, type PotionAction, type Reagent } from "./model";
import styles from "./styles.module.css";

const GAME = "potion-rush";
const loadWorld = () => import("../three/worlds/potion");
const JARS: Record<Reagent, string> = { root: "herb", petal: "mushroom", crystal: "mineral", dew: "potion" };
const SAMPLE: readonly ArcadeItem[] = [{ term: "I read", thaiTranslation: "ฉันอ่าน" }];
type Move = { type: "word"; id: string } | { type: "dump" | "serve" };
type Carry = {
  pointer: number; orderId: number; move: Move; label: string; reagent?: Reagent;
  x: number; y: number; dragging: boolean;
};
type SessionProps = ArcadeGameProps & { sampleOnly?: boolean };

function Ingredient({ kind }: { kind: Reagent }) {
  return <img className={styles.itemArt} src={`/games/sentence/potion-rush/${JARS[kind]}.webp`} alt="" draggable={false} />;
}

function Session({ items, seed, elapsedMs, durationMs, ended, mode, getElapsedMs, audioEnabled,
  onComplete, onDemoComplete, onPracticeComplete, sampleOnly = false }: SessionProps) {
  const [practice, setPractice] = useState(sampleOnly || !!onPracticeComplete);
  const [state, publish] = useState(() => practice ? preparePotion(SAMPLE, 32, 0) : preparePotion(items, seed, elapsedMs));
  const current = useRef(state);
  const board = useRef<HTMLDivElement>(null);
  const draft = useRef<HTMLDivElement>(null);
  const pot = useRef<HTMLDivElement>(null);
  const customer = useRef<HTMLDivElement>(null);
  const carry = useRef<Carry | null>(null);
  const ignoreClick = useRef(false);
  const byKeyboard = useRef(false);
  const reported = useRef(false);
  const practiceDone = useRef(false);
  const demonstrated = useRef(false);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string; reagent?: Reagent } | null>(null);
  const { order, phase, position } = state;
  const orderId = order?.id;
  const auto = mode === "tutorial";
  const live = !ended && !auto;
  const guidedWord = (practice || auto) && phase === "words" ? nextPotionWord(state) : undefined;
  const feedback = state.feedback?.kind;

  const dispatch = useCallback((action: PotionAction) => {
    const next = reducePotion(current.current, action);
    if (next !== current.current) {
      current.current = next;
      publish(next);
    }
  }, []);

  useEffect(() => {
    if (!practice && !ended) dispatch({ type: "tick", at: elapsedMs });
  }, [dispatch, elapsedMs, ended, practice]);

  useEffect(() => {
    if (practice || auto || (!ended && order) || reported.current) return;
    reported.current = true;
    if (mode === "play") onComplete(potionResult(current.current, Math.min(durationMs, elapsedMs)));
  }, [auto, durationMs, elapsedMs, ended, mode, onComplete, order, practice]);

  useEffect(() => {
    if (phase !== "served") return;
    if (practice && !practiceDone.current) {
      // Let the bottle reach the customer's hand before opening the real order on the same canvas.
      const timer = window.setTimeout(() => {
        practiceDone.current = true;
        if (sampleOnly) onDemoComplete?.();
        else {
          const lesson = preparePotion(items, seed, 0);
          current.current = lesson;
          publish(lesson);
          setPractice(false);
          onPracticeComplete?.();
        }
      }, 740);
      return () => window.clearTimeout(timer);
    }
    if (!practice && mode === "teacher" && !demonstrated.current) {
      demonstrated.current = true;
      onDemoComplete?.();
    }
  }, [items, mode, onDemoComplete, onPracticeComplete, phase, practice, sampleOnly, seed]);

  useEffect(() => {
    if (!auto || ended || orderId === undefined || phase === "served") return;
    const timer = window.setTimeout(() => {
      const at = practice ? 0 : getElapsedMs();
      if (at >= durationMs) return;
      if (phase === "ready") dispatch({ type: "serve", at, orderId });
      else if (guidedWord) dispatch({ type: "word", id: guidedWord, at, orderId });
    }, practice ? 530 : 640);
    return () => window.clearTimeout(timer);
  }, [auto, dispatch, durationMs, ended, getElapsedMs, guidedWord, orderId, phase, practice]);

  useLayoutEffect(() => {
    if (draft.current) draft.current.scrollTop = draft.current.scrollHeight;
  }, [orderId, position]);

  useEffect(() => {
    carry.current = null;
    setGhost(null);
    if (byKeyboard.current && live) {
      board.current?.querySelector<HTMLButtonElement>("[data-potion-action]:not(:disabled)")?.focus({ preventScroll: true });
    }
  }, [live, orderId, position, phase, practice]);

  const act = (move: Move, detail: number) => {
    const at = practice ? 0 : getElapsedMs();
    if (!live || orderId === undefined || at >= durationMs) return;
    byKeyboard.current = detail === 0;
    dispatch({ ...move, at, orderId });
  };

  // A tap, keyboard activation and a completed drag enter exactly the same model action.
  const interaction = (move: Move, label: string, reagent?: Reagent) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (!live || !event.isPrimary || event.button !== 0 || orderId === undefined) return;
      ignoreClick.current = false;
      carry.current = { pointer: event.pointerId, orderId, move, label, reagent, x: event.clientX, y: event.clientY, dragging: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const hand = carry.current;
      if (!hand || hand.pointer !== event.pointerId || hand.move.type === "dump") return;
      if (!hand.dragging && Math.hypot(event.clientX - hand.x, event.clientY - hand.y) < 8) return;
      hand.dragging = true;
      const bounds = board.current!.getBoundingClientRect();
      setGhost({ x: event.clientX - bounds.left, y: event.clientY - bounds.top, label: hand.label, reagent: hand.reagent });
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      const hand = carry.current;
      if (!hand || hand.pointer !== event.pointerId) return;
      carry.current = null;
      setGhost(null);
      ignoreClick.current = true;
      const dest = hand.dragging
        ? (hand.move.type === "word" ? pot : customer).current?.getBoundingClientRect()
        : event.currentTarget.getBoundingClientRect();
      if (hand.orderId === current.current.order?.id && dest && event.clientX >= dest.left && event.clientX <= dest.right &&
          event.clientY >= dest.top && event.clientY <= dest.bottom) act(hand.move, 1);
    },
    onLostPointerCapture() {
      if (carry.current?.dragging) ignoreClick.current = true;
      carry.current = null;
      setGhost(null);
    },
    onClick(event: { detail: number }) {
      if (event.detail === 0 || !ignoreClick.current) act(move, event.detail);
      ignoreClick.current = false;
    },
  });

  if (!order) return <Scene gameId={GAME} className={styles.scene} backdrop={false}><p className={styles.empty}>บทเรียนนี้ยังไม่มีประโยคสำหรับปรุงยา</p></Scene>;
  const served = phase === "served";
  const spoiled = phase === "spoiled";
  const ready = phase === "ready";
  const remaining = Math.max(0, state.startedAt + order.duration - elapsedMs);
  const seconds = Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000));
  const status = spoiled ? "ใส่คำผิด เทหม้อแล้วเรียงใหม่" : ready ? "ยาพร้อมแล้ว ส่งให้ลูกค้า" : served ? "ลูกค้ารับยาแล้ว" :
    feedback === "timeout" ? "ลูกค้าคนใหม่มาแล้ว เลือกคำใส่หม้อ" : feedback === "dump" ? "หม้อสะอาดแล้ว เลือกคำแรกอีกครั้ง" :
    practice ? "ลองแตะคำที่มีกรอบ หรือจะลากลงหม้อก็ได้" : "แตะคำถัดไป หรือลากลงหม้อ";
  const lastReagent = state.ingredients.at(-1);

  return <Scene gameId={GAME} className={styles.scene} backdrop={false}>
    <div className={styles.board} ref={board} data-testid="potion-rush-v3" data-phase={phase} data-order={order.id}
      data-position={position} data-practice={practice || undefined} data-carrying={ghost ? carry.current?.move.type : undefined}>
      <div className={styles.view}>
        <ThreeStage className={styles.bench} load={loadWorld} state={{ orderId: order.id, customer: order.customer, phase, ingredients: state.ingredients }}>
          <div className={styles.playPlane}>
            <div className={styles.fallback} aria-hidden="true">
              <img src={asset(GAME, order.customer % 3 ? `workshop-${order.customer % 3}` : "workshop")} className={styles.poster} alt="" draggable={false} />
              <span className={styles.brewMist} data-colored={lastReagent || undefined} data-spoiled={spoiled || undefined} data-ready={ready || undefined} />
              {lastReagent && !served && <span className={styles.toss} key={order.id + "-" + state.ingredients.length}><Ingredient kind={lastReagent} /></span>}
              {served && <span className={styles.handoff}><FlaskConical /></span>}
            </div>
            <div ref={customer} className={styles.customerTarget} data-potion-customer aria-hidden="true" />
            <div ref={pot} className={styles.potTarget} data-potion-pot>
              {ready && live && <button type="button" tabIndex={-1} aria-label="ส่งขวดยาให้ลูกค้า" {...interaction({ type: "serve" }, "ขวดยา")} />}
            </div>
          </div>
        </ThreeStage>
        <header className={styles.hud} aria-label="สถานะร้าน">
          <span className={styles.servedCount}><FlaskConical size={17} aria-hidden="true" />{practice ? "ฝึกปรุงยา" : `เสิร์ฟ ${state.served}`}</span>
          <span className={styles.hudRight}>
            {!practice && <span className={styles.clock}><Clock3 size={16} aria-hidden="true" />{seconds} วิ</span>}
            <GraphicsMenu />
          </span>
        </header>
      </div>
      <div className={styles.desk}>
        <section className={styles.ticket} aria-label="ใบสั่งลูกค้า">
          <div className={styles.ticketTop}>
            <h2>{practice ? "ใบสั่งฝึก" : `ใบสั่งที่ ${order.id + 1}`}</h2>
            {!practice && !served && <span className={styles.timer} data-testid="potion-order-clock" data-urgent={remaining <= 5000}>
              <span>ลูกค้ารอได้</span> {Math.ceil(remaining / 1000)} วิ
            </span>}
            {served && <span className={styles.stamp}><Check size={15} />เสิร์ฟแล้ว</span>}
          </div>
          <div className={styles.request}><Prompt item={order.item} kind="sentence" audioEnabled={audioEnabled && !practice} /></div>
          <div className={styles.recipeLine}>
            <div ref={draft} className={styles.draft} aria-label={`เรียงแล้ว ${position} จาก ${order.words.length} คำ`}>
              <span lang="en">{order.words.slice(0, position).join(" ")}</span>
              {phase === "words" && <span className={styles.blank} aria-hidden="true" />}
            </div>
            <span className={styles.position}>{position}/{order.words.length}</span>
          </div>
        </section>
        <section className={styles.factory} aria-label="สายพานวัตถุดิบ">
          <p role="status" className={styles.instruction} data-spoiled={spoiled || undefined}>{status}</p>
          <div className={styles.belt} data-paused={phase !== "words" || undefined}>
            {phase === "words" ? (
              <div className={styles.slots} key={`${practice}-${order.id}-${position}-${potionOptions(state)[0]?.id}`}>
                {potionOptions(state).map((token) => <button key={token.id} type="button" lang="en" data-potion-action
                  data-potion-word={token.id} data-reagent={token.reagent} data-cue={guidedWord === token.id || undefined}
                  disabled={!live} {...interaction({ type: "word", id: token.id }, token.label, token.reagent)}>
                  <Ingredient kind={token.reagent} /><span className={styles.wordLabel}>{token.label}</span>
                </button>)}
              </div>
            ) : served ? <div className={styles.delivered}><Check aria-hidden="true" />{practice ? "เสิร์ฟยาฝึกสำเร็จ" : "เสิร์ฟสำเร็จ"}</div> :
              <button className={styles.orderAction} type="button" disabled={!live} data-potion-action
                data-potion-serve={ready || undefined} data-potion-dump={spoiled || undefined} data-cue={practice || auto || undefined}
                {...interaction({ type: spoiled ? "dump" : "serve" }, spoiled ? "เทหม้อ" : "ขวดยา")}>
                {spoiled ? <RotateCcw /> : <FlaskConical />} {spoiled ? "เทหม้อ" : "เสิร์ฟยา"}{ready && <ArrowUpRight size={18} />}
              </button>}
          </div>
        </section>
      </div>
      {ghost && <div aria-hidden="true" className={styles.ghost} style={{ "--x": `${ghost.x}px`, "--y": `${ghost.y}px` } as CSSProperties}>
        {ghost.reagent ? <Ingredient kind={ghost.reagent} /> : <FlaskConical />} {ghost.label}
      </div>}
    </div>
  </Scene>;
}

export default function PotionRush(props: ArcadeGameProps) {
  return <Session {...props} />;
}

const zero = () => 0;
const noop = () => undefined;

export function PotionPractice({ autoDemo = false, onComplete }: { autoDemo?: boolean; onComplete?: () => void }) {
  return <Session items={SAMPLE} seed={32} elapsedMs={0} durationMs={60_000} ended={false} getElapsedMs={zero}
    mode={autoDemo ? "tutorial" : "teacher"} audioEnabled={false} onComplete={noop} onDemoComplete={onComplete} sampleOnly />;
}
