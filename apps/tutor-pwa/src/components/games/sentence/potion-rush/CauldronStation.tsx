import React, { useEffect, useRef, useState } from "react";
import Konva from "konva";
import { Ellipse, Group, Image as KonvaImage, Path, Rect, Text } from "react-konva";
import { useReducedMotion } from "framer-motion";
import { usePotionRushStore } from "@/store/usePotionRushStore";
import { useGameImages } from "@/lib/games/useGameImages";
import { orderWords, POTION_RUSH_CAULDRON_OPENING_Y, potionRushStations } from "@/lib/games/potionRushOrders";
import { tx } from "@/lib/games/gameText";
import { BrewSteam } from "./PotionRushEffectsLayer";

const CAULDRON_IMAGES = {
  blue: "/games/sentence/potion-rush/cauldron-blue.webp",
  green: "/games/sentence/potion-rush/cauldron-green.webp",
  yellow: "/games/sentence/potion-rush/cauldron-yellow.webp",
  stove: "/games/sentence/potion-rush/brewing-station.webp",
};

const REJECTED_WORD_MS = 1_000;
const POT_WIDTH = 126;
const POT_FALLBACK_HEIGHT = 109;
const STOVE_WIDTH = 128;
const STATION_BACK_TO_FRONT = [2, 1, 0] as const;
const OPENING_Y = POTION_RUSH_CAULDRON_OPENING_Y;

const liquidShape = (progress: number) => ({
  y: OPENING_Y + 3 - progress * 5,
  radiusX: 17 + progress * 17,
  radiusY: 4 + progress * 3,
});

export default function CauldronStation({ width }: { width: number }) {
  const { images } = useGameImages(CAULDRON_IMAGES);
  const stations = potionRushStations(width);

  return (
    <Group>
      {STATION_BACK_TO_FRONT.map((slot) => {
        const { pot, scale } = stations[slot];
        return <SingleCauldron key={slot} slot={slot} x={pot.x} y={pot.y} scale={scale} images={images} />;
      })}
    </Group>
  );
}

function SingleCauldron({ slot, x, y, scale, images }: {
  slot: number;
  x: number;
  y: number;
  scale: number;
  images: Record<string, HTMLImageElement>;
}) {
  const potion = usePotionRushStore((state) => state.cauldrons[slot]);
  const targetWords = usePotionRushStore((state) => state.customers[slot]?.request.term);
  const hasCustomer = usePotionRushStore((state) => {
    const customer = state.customers[slot];
    return customer?.state === "WAITING" || customer?.state === "LEAVING_HAPPY";
  });
  const isFocused = usePotionRushStore((state) => state.focusedSlot === slot);
  const isDropTarget = usePotionRushStore((state) => state.dragTargetSlot === slot);
  const rejection = usePotionRushStore((state) => state.lastRejection?.slot === slot ? state.lastRejection : null);
  const setFocusedSlot = usePotionRushStore((state) => state.setFocusedSlot);

  const [rejectedWord, setRejectedWord] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const liquidRef = useRef<Konva.Ellipse>(null);
  const steamRef = useRef<Konva.Group>(null);

  const wordCount = potion?.currentWords.length ?? 0;
  const isFinished = potion?.state === "COMPLETED";
  const totalWords = targetWords ? orderWords(targetWords).length : 0;
  const progress = totalWords > 0 ? Math.min(wordCount / totalWords, 1) : 0;
  const previousBrew = useRef({ wordCount, progress });

  useEffect(() => {
    if (!rejection) {
      setRejectedWord(null);
      return;
    }
    setRejectedWord(rejection.word);
    const timer = setTimeout(() => setRejectedWord(null), REJECTED_WORD_MS);
    return () => clearTimeout(timer);
  }, [rejection]);

  useEffect(() => {
    const previous = previousBrew.current;
    previousBrew.current = { wordCount, progress };
    const liquid = liquidRef.current;
    const steam = steamRef.current;
    if (wordCount <= previous.wordCount) return;
    setRejectedWord(null);
    if (reduceMotion) return;

    // Use the order position to catch successive deposits of the same word.
    // These tweens run on the render layer even while the teaching clock is paused.
    liquid?.setAttrs(liquidShape(previous.progress));
    steam?.setAttrs({ opacity: 1, y: OPENING_Y - 3, scaleX: 0.82, scaleY: 0.82 });

    const liquidTween = liquid && new Konva.Tween({
      node: liquid,
      ...liquidShape(progress),
      duration: 0.24,
      easing: Konva.Easings.BackEaseOut,
    });
    const steamTween = steam && new Konva.Tween({
      node: steam,
      y: OPENING_Y - (isFinished ? 33 : 21),
      scaleX: 1,
      scaleY: 1,
      opacity: 0,
      duration: isFinished ? 0.64 : 0.38,
      easing: Konva.Easings.EaseOut,
    });
    liquidTween?.play();
    steamTween?.play();
    return () => {
      liquidTween?.destroy();
      steamTween?.destroy();
      liquid?.setAttrs(liquidShape(progress));
      steam?.opacity(0);
    };
  }, [isFinished, progress, reduceMotion, wordCount]);

  const img = isFinished ? images.yellow : potion?.state === "BREWING" ? images.green : images.blue;
  const height = img ? POT_WIDTH * img.height / img.width : POT_FALLBACK_HEIGHT;
  const stove = images.stove;
  const stoveHeight = stove ? STOVE_WIDTH * stove.height / stove.width : 0;
  const focus = () => setFocusedSlot(slot);
  const highlight = isDropTarget || (isFocused && hasCustomer);

  return (
    <Group x={x} y={y} scaleX={scale} scaleY={scale} opacity={hasCustomer ? 1 : 0.78}>
      <Ellipse y={83} radiusX={60} radiusY={13} fill="rgba(12, 17, 16, 0.46)" listening={false} />
      {stove && (
        <KonvaImage
          image={stove}
          x={-STOVE_WIDTH / 2}
          y={80 - stoveHeight}
          width={STOVE_WIDTH}
          height={stoveHeight}
          listening={false}
        />
      )}

      {img ? (
        <KonvaImage image={img} x={-POT_WIDTH / 2} y={-height / 2} width={POT_WIDTH} height={height} listening={false} />
      ) : (
        <Group listening={false}>
          <Rect x={-44} y={-43} width={88} height={84} fill="#343143" stroke="#c09969" strokeWidth={3} cornerRadius={32} />
          <Ellipse y={OPENING_Y} radiusX={39} radiusY={10} fill="#453641" stroke="#c09969" strokeWidth={3} />
        </Group>
      )}

      {highlight && (
        <Ellipse
          y={OPENING_Y}
          radiusX={46}
          radiusY={13}
          fill={isDropTarget ? "rgba(130, 218, 169, 0.2)" : "rgba(243, 186, 114, 0.08)"}
          stroke={isDropTarget ? "#c3f2d9" : "#f3ba72"}
          strokeWidth={isDropTarget ? 3 : 1.5}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      <Ellipse
        ref={liquidRef}
        {...liquidShape(progress)}
        fill={isFinished ? "#fff1af" : "#cbf6bc"}
        opacity={wordCount > 0 ? 0.66 : 0}
        listening={false}
        perfectDrawEnabled={false}
      />
      <Group ref={steamRef} y={OPENING_Y} opacity={0} listening={false}>
        <BrewSteam finished={isFinished} />
      </Group>

      <Rect x={-63} y={-57} width={126} height={119} fill="transparent" onClick={focus} onTap={focus} />

      {isFinished && (
        <Group x={-46} y={-1} listening={false}>
          <Rect width={92} height={30} fill="#544026" stroke="#f5cc79" strokeWidth={2} cornerRadius={8} />
          <Path data="M9 15 l5 4 l8 -9" stroke="#ffdf9c" strokeWidth={2.5} lineCap="round" lineJoin="round" />
          <Text text={tx("DONE!")} x={20} y={6} width={68} fontSize={17} fontStyle="bold" fill="#fff4d8" align="center" />
        </Group>
      )}

      {rejectedWord && (
        <Group x={-56} y={-14} listening={false}>
          <Rect width={112} height={30} fill="#752b32" stroke="#f6b1a9" strokeWidth={2} cornerRadius={6} />
          <Path data="M11 10 L21 20 M21 10 L11 20" stroke="#fff4ea" strokeWidth={2.5} lineCap="round" />
          <Text text={rejectedWord} fontSize={16} fontStyle="bold" fill="#fff4ea" x={25} y={7} width={81} align="center" wrap="none" ellipsis />
        </Group>
      )}
    </Group>
  );
}
