"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Hand, Volume2 } from "lucide-react";

import { orderWords, type DropPoint } from "@/lib/games/potionRushOrders";
import { SENTENCE_REPLAY_LABEL, useSentencePrompt } from "@/lib/games/useSentencePrompt";
import { usePotionRushStore } from "@/store/usePotionRushStore";

const HINT_MS = 1_600;
const ROUND_SECONDS = 60;
const WAITING_FOR_CUSTOMER = "รอลูกค้าคนถัดไป...";
const DRAG_HINT = "ลากคำลงหม้อ";

/** Only whole seconds reach React, so the clock does not re-render the game every frame. */
export function RoundTimer() {
  const seconds = usePotionRushStore((state) => Math.max(0, Math.ceil(ROUND_SECONDS - state.gameTime)));
  return <>{seconds}s</>;
}

/** Long sentences step down in size so they still fit under the score line. */
function promptFontSize(text: string): number {
  if (text.length <= 60) return 18;
  if (text.length <= 110) return 16;
  return 14;
}

function OrderWords({
  words,
  placed,
  showAll,
  fontSize,
}: {
  words: string[];
  placed: number;
  showAll: boolean;
  fontSize: number;
}) {
  return (
    <p lang="en" className="flex flex-wrap items-baseline justify-center gap-x-1.5 font-bold leading-snug" style={{ fontSize }}>
      {words.map((word, index) => {
        if (index < placed) {
          return (
            <span key={index} className="text-[var(--arcade-correct-edge)]">
              {word}
            </span>
          );
        }
        const isNext = index === placed;
        if (showAll) {
          return (
            <span key={index} className={isNext ? "underline decoration-[var(--arcade-accent)] decoration-[3px] underline-offset-4" : undefined}>
              {word}
            </span>
          );
        }
        return (
          <span key={index} className={isNext ? "text-[var(--arcade-accent)]" : "opacity-60"} aria-hidden="true">
            ___
          </span>
        );
      })}
    </p>
  );
}

/**
 * The one order on screen: the customer the player is working for, the words
 * already in that pot, and what comes next. A served order stays up in full for
 * a moment, with its recording if there is one.
 */
export function OrderBanner({
  top,
  left,
  right,
  slotCentres,
  promptEnabled,
  fontScale = 1,
}: {
  top: number;
  left: number;
  right: number;
  /** Where each customer stands, in px from the banner's left edge. */
  slotCentres: readonly number[];
  /** False in tutor demos: the text stays up and nothing plays on its own. */
  promptEnabled: boolean;
  fontScale?: number;
}) {
  const slot = usePotionRushStore((state) => state.focusedSlot);
  const request = usePotionRushStore((state) => state.customers[state.focusedSlot]?.request ?? null);
  const customerState = usePotionRushStore((state) => state.customers[state.focusedSlot]?.state ?? null);
  const placed = usePotionRushStore((state) => state.cauldrons[state.focusedSlot]?.currentWords.length ?? 0);

  const isActive = customerState === "WAITING" || customerState === "LEAVING_HAPPY";
  const isServed = customerState === "LEAVING_HAPPY";
  const promptItem = isActive ? request : null;
  const prompt = useSentencePrompt(promptItem, { enabled: promptEnabled });
  const words = useMemo(() => (promptItem ? orderWords(promptItem.term) : []), [promptItem]);

  // Hear the sentence once more when it has just been finished.
  const { replay } = prompt;
  useEffect(() => {
    if (isServed && promptEnabled) replay();
  }, [isServed, promptEnabled, replay]);

  const fontSize = promptFontSize(promptItem?.term ?? "") * fontScale;
  const showEnglishNow = prompt.kind === "peek" && !prompt.hidden;
  const canHearAgain = prompt.kind === "thai" && Boolean(promptItem?.audioUrl) && !isServed;

  return (
    <div className="pointer-events-none absolute z-20" style={{ top, left, right }} data-testid="potion-order-banner">
      <div className="arcade-hud-prompt relative px-3 py-1.5 text-center">
        {!promptItem && <p className="py-1 text-sm font-semibold">{WAITING_FOR_CUSTOMER}</p>}

        {promptItem && isServed && (
          <>
            <p lang="en" data-arcade-feedback="correct" className="arcade-feedback flex items-center justify-center gap-1.5 px-2 py-0.5 font-bold leading-snug" style={{ fontSize }}>
              <Check className="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />
              {promptItem.term}
            </p>
            {prompt.kind === "thai" && (
              <p className="font-semibold leading-snug" style={{ fontSize: 14 * fontScale }}>
                {prompt.text}
              </p>
            )}
          </>
        )}

        {promptItem && !isServed && (
          <>
            {prompt.kind === "thai" && (
              <p className="font-bold leading-snug" style={{ fontSize: promptFontSize(prompt.text) * fontScale }}>
                {prompt.text}
                {canHearAgain && (
                  <button
                    type="button"
                    onClick={replay}
                    aria-label="ฟังอีกครั้ง"
                    className="arcade-hud-control pointer-events-auto relative ml-1.5 inline-flex size-7 items-center justify-center align-middle after:absolute after:-inset-2.5 after:content-['']"
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </p>
            )}
            {prompt.hidden && (
              <button
                type="button"
                onClick={replay}
                className="arcade-hud-control pointer-events-auto relative mb-0.5 inline-flex min-h-9 items-center gap-1.5 px-4 text-sm font-bold after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']"
              >
                <Volume2 className="size-4" aria-hidden="true" />
                {SENTENCE_REPLAY_LABEL}
              </button>
            )}
            <OrderWords
              words={words}
              placed={placed}
              showAll={showEnglishNow}
              fontSize={prompt.kind === "thai" ? Math.min(fontSize, 16 * fontScale) : fontSize}
            />
          </>
        )}

        {promptItem && (
          <span
            aria-hidden="true"
            className="absolute top-full size-0 -translate-x-1/2 border-x-[9px] border-t-[11px] border-x-transparent border-t-[var(--arcade-surface)]"
            style={{ left: slotCentres[slot] }}
          />
        )}
      </div>
    </div>
  );
}

/** A short message above the hold slots: a missed drop, or coming back to the game. */
export function GameHint({ top }: { top: number }) {
  const hint = usePotionRushStore((state) => state.hint);
  const [visibleSeq, setVisibleSeq] = useState<number | null>(null);

  useEffect(() => {
    if (!hint) return;
    setVisibleSeq(hint.seq);
    const timer = setTimeout(() => setVisibleSeq(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  if (!hint || visibleSeq !== hint.seq) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-20 flex justify-center" style={{ top }} role="status">
      <span data-arcade-feedback="info" className="arcade-feedback px-4 py-1.5 text-sm font-bold">{hint.text}</span>
    </div>
  );
}

/** Before the first word goes in: a finger showing the drag from the belt to the pot. */
export function DragHint({
  from,
  potCentres,
}: {
  from: DropPoint;
  /** The opening of each pot, in px inside the game area. */
  potCentres: readonly [DropPoint, DropPoint, DropPoint];
}) {
  const isActive = usePotionRushStore((state) => state.gameState === "PLAYING" && state.placedWords === 0);
  const slot = usePotionRushStore((state) => state.focusedSlot);
  const reduceMotion = useReducedMotion();
  if (!isActive) return null;

  const to = potCentres[slot];
  return (
    <div data-testid="potion-drag-hint" className="pointer-events-none absolute inset-0 z-30">
      <span
        className="arcade-hud-panel absolute flex -translate-x-1/2 -translate-y-full items-center gap-1.5 whitespace-nowrap px-2.5 py-1 text-xs font-bold"
        style={{ left: from.x, top: from.y - 7 }}
      >
        {reduceMotion && <Hand className="size-4" aria-hidden="true" />}
        {DRAG_HINT}
      </span>
      {!reduceMotion && (
        <motion.div
          key={slot}
          aria-hidden="true"
          className="absolute"
          style={{ left: from.x, top: from.y }}
          initial={{ x: 0, y: 0, opacity: 0 }}
          animate={{
            x: [0, 0, to.x - from.x, to.x - from.x],
            y: [0, 0, to.y - from.y, to.y - from.y],
            opacity: [0, 1, 1, 0],
          }}
          transition={{ duration: 2.2, times: [0, 0.15, 0.8, 1], repeat: Infinity, repeatDelay: 0.5, delay: 0.8 }}
        >
          <div className="flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--arcade-ink)] bg-[var(--arcade-paper)] text-[var(--arcade-ink)]">
            <Hand className="size-4" />
          </div>
        </motion.div>
      )}
    </div>
  );
}
