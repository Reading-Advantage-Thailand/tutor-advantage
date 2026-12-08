import React, { useEffect, useRef } from "react";
import Konva from "konva";
import { Ellipse, Group, Rect, Text, Image as KonvaImage } from "react-konva";
import { useReducedMotion } from "framer-motion";
import { usePotionRushStore, type CustomerType } from "@/store/usePotionRushStore";
import { useGameImages } from "@/lib/games/useGameImages";
import { orderWords, potionRushStations } from "@/lib/games/potionRushOrders";

const CUSTOMER_IMAGES = {
  sheet1: "/games/sentence/potion-rush/market-customers-a.webp",
  sheet2: "/games/sentence/potion-rush/market-customers-b.webp",
};

const CUSTOMER_ASSETS: Record<CustomerType, { sheetKey: "sheet1" | "sheet2"; row: number }> = {
  orc: { sheetKey: "sheet1", row: 0 },
  elf: { sheetKey: "sheet1", row: 1 },
  wizard: { sheetKey: "sheet1", row: 2 },
  dwarf: { sheetKey: "sheet2", row: 0 },
  goblin: { sheetKey: "sheet2", row: 1 },
  human: { sheetKey: "sheet2", row: 2 },
  skeleton: { sheetKey: "sheet1", row: 0 },
};

const BACK_TO_FRONT = [2, 1, 0] as const;
const CUSTOMER_HEIGHT = 118;
const PATIENCE_STEPS = 40;
const CROP_INSET = 0.015;

export default function CustomerQueue({ width }: { width: number }) {
  const { images } = useGameImages(CUSTOMER_IMAGES);
  const stations = potionRushStations(width);
  return (
    <Group>
      {BACK_TO_FRONT.map((slot) => {
        const { customer, scale } = stations[slot];
        return <CustomerSlot key={slot} slot={slot} x={customer.x} y={customer.y} scale={scale} images={images} />;
      })}
    </Group>
  );
}

type CustomerSlotProps = {
  slot: number;
  x: number;
  y: number;
  scale: number;
  images: Record<string, HTMLImageElement>;
};

function CustomerSlot(props: CustomerSlotProps) {
  const customerId = usePotionRushStore((state) => state.customers[props.slot]?.id ?? null);
  return customerId ? <SingleCustomer key={customerId} {...props} /> : null;
}

function SingleCustomer({ slot, x, y, scale, images }: CustomerSlotProps) {
  const type = usePotionRushStore((state) => state.customers[slot]?.type ?? "human");
  const customerState = usePotionRushStore((state) => state.customers[slot]?.state ?? "WAITING");
  const term = usePotionRushStore((state) => state.customers[slot]?.request.term ?? "");
  // Bucket patience changes so a waiting customer does not redraw the scene on each tick.
  const patienceStep = usePotionRushStore((state) => {
    const customer = state.customers[slot];
    return customer ? Math.ceil(customer.patience / customer.maxPatience * PATIENCE_STEPS) : 0;
  });
  const placedWords = usePotionRushStore((state) => state.cauldrons[slot]?.currentWords.length ?? 0);
  const isFocused = usePotionRushStore((state) => state.focusedSlot === slot);
  const setFocusedSlot = usePotionRushStore((state) => state.setFocusedSlot);
  const visual = useRef<Konva.Group>(null);
  const reduceMotion = useReducedMotion();

  const isWaiting = customerState === "WAITING";
  const isHappy = customerState === "LEAVING_HAPPY";
  const { sheetKey, row } = CUSTOMER_ASSETS[type];
  const sheet = images[sheetKey];
  const col = isWaiting ? 0 : isHappy ? 1 : 2;
  const cellW = (sheet?.width ?? 360) / 3;
  const cellH = (sheet?.height ?? 360) / 3;
  const customerWidth = cellW / cellH * CUSTOMER_HEIGHT;

  // Only the illustration moves. The hit region and customer anchor stay fixed.
  useEffect(() => {
    const node = visual.current;
    if (!node || !isHappy || reduceMotion) return;
    node.setAttrs({ y: 4, scaleX: 0.96, scaleY: 0.96 });
    const reaction = new Konva.Tween({
      node,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      duration: 0.34,
      easing: Konva.Easings.BackEaseOut,
    });
    reaction.play();
    return () => {
      reaction.destroy();
      node.setAttrs({ y: 0, scaleX: 1, scaleY: 1 });
    };
  }, [isHappy, reduceMotion]);

  const patienceRatio = patienceStep / PATIENCE_STEPS;
  const patienceColor = patienceRatio > 0.5 ? "#8fd0aa" : patienceRatio > 0.2 ? "#f1cb7b" : "#ef9b88";
  const focus = () => setFocusedSlot(slot);

  return (
    <Group x={x} y={y} scaleX={scale} scaleY={scale}>
      <Ellipse radiusX={30} radiusY={7} fill="rgba(9, 14, 14, 0.46)" listening={false} />
      {isFocused && isWaiting && (
        <Ellipse radiusX={36} radiusY={9} stroke="#e6b877" strokeWidth={2} listening={false} />
      )}
      <Group ref={visual} listening={false}>
        {sheet ? (
          <KonvaImage
            image={sheet}
            x={-customerWidth / 2}
            y={-CUSTOMER_HEIGHT}
            width={customerWidth}
            height={CUSTOMER_HEIGHT}
            crop={{
              x: col * cellW,
              y: (row + CROP_INSET) * cellH,
              width: cellW,
              height: (1 - 2 * CROP_INSET) * cellH,
            }}
          />
        ) : (
          <Rect x={-28} y={-83} width={56} height={78} fill="#445653" stroke="#a58a6f" strokeWidth={2} cornerRadius={17} />
        )}
      </Group>
      <Rect
        x={-customerWidth / 2}
        y={-CUSTOMER_HEIGHT}
        width={customerWidth}
        height={CUSTOMER_HEIGHT}
        fill="transparent"
        onClick={focus}
        onTap={focus}
      />

      {isWaiting && (
        <Group y={4} listening={false}>
          <Rect x={-24} width={48} height={24} fill="#252128" stroke={isFocused ? "#edbd79" : "#ac8970"} strokeWidth={1.5} cornerRadius={7} />
          <Text
            text={`${placedWords}/${orderWords(term).length}`}
            x={-24}
            width={48}
            height={24}
            align="center"
            verticalAlign="middle"
            fontSize={15}
            fontStyle="bold"
            fill="#fff2d6"
          />
          <Rect x={-26} y={27} width={52} height={6} fill="#2b2324" cornerRadius={3} />
          <Rect x={-26} y={27} width={52 * patienceRatio} height={6} fill={patienceColor} cornerRadius={3} />
        </Group>
      )}
    </Group>
  );
}
