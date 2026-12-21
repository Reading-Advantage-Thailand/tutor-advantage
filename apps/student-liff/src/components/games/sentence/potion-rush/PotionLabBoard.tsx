"use client";

import React, { useEffect, useRef, type ReactNode } from "react";
import { Beaker, Check, Clock, FlaskConical, X } from "lucide-react";
import { withBasePath } from "@/lib/games/basePath";
import { lessonGameArtPath } from "@/lib/games/lessonGameArtPath";
import { hasThaiText } from "@/lib/games/lessonContent";
import {
  POTION_RUSH_REAGENTS,
  type PotionRushLabFeedback,
  type PotionRushLabState,
  type PotionRushReagent,
} from "@/lib/games/potionRushLab";
import styles from "./PotionLabBoard.module.css";

const GAME_ART = "/games/sentence/potion-rush";

export const POTION_LAB_ART = {
  portrait: GAME_ART + "/shop-interior-portrait.webp",
  wide: GAME_ART + "/shop-interior-wide.webp",
  stove: GAME_ART + "/brewing-station.webp",
  idle: GAME_ART + "/cauldron-blue.webp",
  mixing: GAME_ART + "/cauldron-green.webp",
  served: GAME_ART + "/cauldron-yellow.webp",
  bottle: GAME_ART + "/potion.webp",
  customerA: GAME_ART + "/market-customers-a.webp",
  customerB: GAME_ART + "/market-customers-b.webp",
  herb: GAME_ART + "/herb.webp",
  mineral: GAME_ART + "/mineral.webp",
  mushroom: GAME_ART + "/mushroom.webp",
} as const;

const reagentLabel: Record<PotionRushReagent, string> = {
  herb: "ใบสมุนไพร",
  mineral: "ผลึกแร่",
  mushroom: "เห็ด",
};

type PotionLabBoardProps = {
  round: PotionRushLabState;
  seconds: number;
  onSelectWord: (id: string) => void;
  onSelectReagent: (id: PotionRushReagent) => void;
  interactive?: boolean;
  highlightedId?: string | null;
  activePrompt?: ReactNode;
};

const feedbackCopy: Record<PotionRushLabFeedback["kind"], string> = {
  "word-correct": "ใส่คำถูกลำดับแล้ว",
  "word-wrong": "คำนี้ยังไม่ถึงลำดับ ลองคำอื่น",
  "reagent-correct": "ใส่วัตถุดิบตรงตามสูตรแล้ว",
  "reagent-wrong": "วัตถุดิบยังไม่ตรงลำดับ ดูสูตรแล้วลองใหม่",
  served: "ส่งยาให้ลูกค้าแล้ว",
  "order-timeout": "ออเดอร์ก่อนหมดเวลา ลูกค้าคนถัดไปมาแล้ว",
};

const art = (path: string) => withBasePath(lessonGameArtPath(path));

function CustomerPortrait({ customer, pose, leaving = false }: {
  customer: number;
  pose: "waiting" | "happy" | "upset";
  leaving?: boolean;
}) {
  const sheet = customer < 3 ? POTION_LAB_ART.customerA : POTION_LAB_ART.customerB;
  const column = pose === "waiting" ? 0 : pose === "happy" ? 1 : 2;
  return (
    <span className={styles.customer} data-pose={pose} data-leaving={leaving || undefined}>
      <span
        className={styles.customerSprite}
        style={{ backgroundImage: "url(" + art(sheet) + ")", backgroundPosition: (column * 50) + "% " + ((customer % 3) * 50) + "%" }}
      />
    </span>
  );
}

function BrewingStation({ phase, feedback, hasWords, customer, customerNumber }: Pick<PotionRushLabState, "phase" | "feedback"> & {
  hasWords: boolean;
  customer: number;
  customerNumber: number;
}) {
  const brewed = phase === "served";
  const hasLiquid = phase === "reagents" || brewed || hasWords;
  const reacts = feedback && ["word-correct", "reagent-correct", "served"].includes(feedback.kind);
  return (
    <figure className={styles.workbench} aria-hidden="true">
      <div className={styles.diorama}>
        <div className={styles.customerStand}>
          {feedback?.kind === "order-timeout" && (
            <CustomerPortrait key={feedback.sequence + "-leaving"} customer={(customer + 5) % 6} pose="upset" leaving />
          )}
          <CustomerPortrait key={customerNumber + "-" + brewed} customer={customer} pose={brewed ? "happy" : "waiting"} />
          <span className={styles.customerLabel}>{brewed ? "รับยาแล้ว" : "ลูกค้า " + customerNumber}</span>
        </div>

        <div className={styles.vessel} data-phase={phase}>
          <img className={styles.stove} src={art(POTION_LAB_ART.stove)} alt="" draggable={false} />
          <img
            className={styles.cauldron}
            src={art(brewed ? POTION_LAB_ART.served : hasLiquid ? POTION_LAB_ART.mixing : POTION_LAB_ART.idle)}
            alt=""
            draggable={false}
          />
          {reacts && (
            <span key={feedback.sequence} className={styles.steam} data-brewed={brewed || undefined}>
              <i /><i /><i />
            </span>
          )}
          {brewed && (
            <span className={styles.bottle}>
              <img src={art(POTION_LAB_ART.bottle)} alt="" draggable={false} />
            </span>
          )}
        </div>
      </div>
    </figure>
  );
}

export function PotionLabBoard({
  round,
  seconds,
  onSelectWord,
  onSelectReagent,
  interactive = true,
  highlightedId,
  activePrompt,
}: PotionLabBoardProps) {
  const { phase, recipe, feedback } = round;
  const board = useRef<HTMLDivElement>(null);
  const keyboardAction = useRef(false);
  const filled = round.selectedTokenIds.length;
  const mixing = phase === "reagents";
  const served = phase === "served";
  const error = feedback?.kind === "word-wrong" || feedback?.kind === "reagent-wrong" || feedback?.kind === "order-timeout";

  useEffect(() => {
    if (!keyboardAction.current || !interactive) return;
    // Serving has no action to focus. Carry keyboard focus to the next recipe.
    const next = board.current?.querySelector<HTMLButtonElement>("[data-lab-action]:not([aria-disabled=true]):not(:disabled)");
    if (next) {
      keyboardAction.current = false;
      next.focus({ preventScroll: true });
    }
  }, [filled, phase, interactive, recipe?.id]);

  if (!recipe || phase === "ended") return null;

  const timeLeft = Math.max(0, round.orderDeadlineMs - round.elapsedMs);
  const orderSeconds = Math.ceil(timeLeft / 1000);
  const orderTimeShare = Math.min(1, timeLeft / recipe.durationMs);
  const thai = [recipe.sentence.thaiTranslation, recipe.sentence.translation].find((text) => hasThaiText(text ?? ""));
  const title = served ? "ปรุงยาสำเร็จ!" : mixing ? "ผสมวัตถุดิบ" : "เรียงคำทำสูตรยา";
  const orderPrompt = activePrompt ?? (thai ? <p>{thai}</p> : <p lang="en">{recipe.sentence.term}</p>);

  return (
    <div ref={board} className={styles.board} data-arcade-skin="potion-rush" data-testid="potion-lab-board" data-phase={phase}>
      <picture className={styles.illustration} aria-hidden="true">
        <source media="(min-width: 700px) and (orientation: landscape)" srcSet={art(POTION_LAB_ART.wide)} />
        <img src={art(POTION_LAB_ART.portrait)} alt="" draggable={false} />
      </picture>
      <div className={styles.content}>
        <header className={styles.status} aria-label="สถานะรอบ">
          <span><span>คะแนน</span><strong>{round.score}<small> / 10</small></strong></span>
          <span aria-label={"เวลารอบ " + seconds + " วินาที"}><Clock size={15} aria-hidden="true" /><span>รอบ</span><strong>{seconds}<small> วิ</small></strong></span>
          <span><FlaskConical size={18} aria-hidden="true" /><span>ปรุงแล้ว</span><strong>{round.served}</strong></span>
        </header>

        <div className={styles.scene}>
          <section className={styles.recipe} aria-label="สูตรยา">
            <div className={styles.recipeHeading}>
              {served
                ? <Check size={22} strokeWidth={3} aria-hidden="true" />
                : <Beaker size={22} aria-hidden="true" />}
              <h2>{title}</h2>
              {!served && (
                <span
                  className={styles.orderClock}
                  data-urgent={orderSeconds <= 5 || undefined}
                  data-testid="potion-order-clock"
                  aria-label={"เวลาออเดอร์ " + orderSeconds + " วินาที"}
                >
                  <span>ออเดอร์</span> <strong>{orderSeconds} วิ</strong>
                </span>
              )}
            </div>
            {!served && (
              <div className={styles.orderTimeRail} aria-hidden="true">
                <span data-urgent={orderSeconds <= 5 || undefined} style={{ transform: "scaleX(" + orderTimeShare + ")" }} />
              </div>
            )}
            <div className={styles.order}>
              {mixing || served ? <p lang="en">{recipe.sentence.term}</p> : orderPrompt}
            </div>
            {phase === "words" && (
              <ol className={styles.sentence} aria-label={`คำที่เรียงแล้ว ${filled} จาก ${recipe.words.length}`}>
                {recipe.words.map((word, index) => (
                  <li
                    key={index}
                    lang={index < filled ? "en" : undefined}
                    aria-hidden={index >= filled}
                    data-filled={index < filled || undefined}
                    data-next={index === filled || undefined}
                  >
                    {index < filled ? word : <span />}
                  </li>
                ))}
              </ol>
            )}
            {mixing && (
              <ol className={styles.reagentSteps} aria-label="ลำดับวัตถุดิบในสูตร">
                {recipe.reagents.map((reagent, index) => (
                  <li
                    key={index}
                    data-filled={index < round.reagentIndex || undefined}
                    aria-current={index === round.reagentIndex ? "step" : undefined}
                  >
                    {index < round.reagentIndex ? <Check size={15} aria-hidden="true" /> : <span>{index + 1}</span>}
                    {reagentLabel[reagent]}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <BrewingStation
            phase={phase}
            feedback={feedback}
            hasWords={filled > 0}
            customer={recipe.customer}
            customerNumber={round.recipeIndex + 1}
          />
        </div>

        <section
          className={styles.tray}
          data-served={served || undefined}
          aria-label={served ? "เสิร์ฟยา" : mixing ? "ถาดวัตถุดิบ" : "ถาดคำศัพท์"}
        >
          {!served && (
            <div className={styles.trayHeader}>
              <h3>{mixing ? "แตะวัตถุดิบตามลำดับในสูตร" : "แตะคำตามลำดับประโยค"}</h3>
              {mixing
                ? <span aria-hidden="true">{round.reagentIndex}/{recipe.reagents.length}</span>
                : <span aria-hidden="true">{filled}/{recipe.words.length}</span>}
            </div>
          )}

          <div className={served ? styles.servedMessage : styles.feedback} role="status" aria-atomic="true">
            {feedback && (
              <span key={feedback.sequence} className={error ? styles.feedbackError : styles.feedbackGood}>
                {error ? <X size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
                {served ? "ส่งยาแล้ว กำลังรับออเดอร์ถัดไป" : feedbackCopy[feedback.kind]}
              </span>
            )}
          </div>

          {phase === "words" && (
            <div className={styles.words}>
              {recipe.tokens.map(({ id, label }) => {
                const used = round.selectedTokenIds.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    lang="en"
                    disabled={!interactive}
                    aria-disabled={used || undefined}
                    tabIndex={used ? -1 : undefined}
                    data-lab-action
                    data-highlighted={highlightedId === id || undefined}
                    data-wrong={feedback?.kind === "word-wrong" && feedback.id === id || undefined}
                    className={styles.word}
                    onClick={(event) => {
                      if (used) return;
                      keyboardAction.current = event.detail === 0;
                      onSelectWord(id);
                    }}
                  >
                    {used && <Check size={14} aria-hidden="true" />}
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {mixing && (
            <div className={styles.reagentChoices}>
              {POTION_RUSH_REAGENTS.map((reagent) => (
                <button
                  key={reagent}
                  type="button"
                  disabled={!interactive}
                  data-lab-action
                  data-highlighted={highlightedId === reagent || undefined}
                  data-wrong={feedback?.kind === "reagent-wrong" && feedback.id === reagent || undefined}
                  className={styles.ingredient}
                  onClick={(event) => {
                    keyboardAction.current = event.detail === 0;
                    onSelectReagent(reagent);
                  }}
                >
                  <img src={art(POTION_LAB_ART[reagent])} alt="" draggable={false} />
                  {reagentLabel[reagent]}
                </button>
              ))}
            </div>
          )}

        </section>
      </div>
    </div>
  );
}
