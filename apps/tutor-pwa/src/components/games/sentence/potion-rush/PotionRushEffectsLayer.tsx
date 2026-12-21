import React from "react";
import { Circle, Ellipse, Group, Path } from "react-konva";
import { usePotionRushStore } from "@/store/usePotionRushStore";

const REJECTION_PARTICLES = [
  { x: -8, rise: 17, radius: 4 },
  { x: 2, rise: 27, radius: 7 },
  { x: 11, rise: 20, radius: 5 },
];

/** The animated group in each pot keeps this cue tied to its opening and clears it after the deposit. */
export function BrewSteam({ finished }: { finished: boolean }) {
  const color = finished ? "#ffe3a1" : "#d6f5c4";
  return (
    <Group listening={false}>
      <Ellipse radiusX={33} radiusY={7} stroke={color} strokeWidth={2} opacity={0.72} perfectDrawEnabled={false} />
      <Path data="M -15 -4 C -23 -10 -11 -13 -16 -19" stroke={color} strokeWidth={3} lineCap="round" opacity={0.82} />
      <Path data="M 9 -5 C 2 -12 17 -16 11 -23" stroke={color} strokeWidth={3} lineCap="round" opacity={0.82} />
      {finished && (
        <Path
          data="M 23 -16 L 25 -10 L 31 -8 L 25 -6 L 23 0 L 21 -6 L 15 -8 L 21 -10 Z M -1 -29 L 1 -24 L 6 -22 L 1 -20 L -1 -15 L -3 -20 L -8 -22 L -3 -24 Z"
          fill="#fff1c9"
        />
      )}
    </Group>
  );
}

/** Success is drawn by the pot and its customer. Wrong drops leave a small, dark puff. */
export default function PotionRushEffectsLayer() {
  const effects = usePotionRushStore((state) => state.effects);
  return (
    <Group listening={false}>
      {effects.filter(({ type }) => type === "SMOKE").slice(-3).map((effect) => {
        const progress = Math.min(1, effect.age / (effect.duration * 0.55));
        if (progress === 1) return null;
        return (
          <Group key={effect.id} x={effect.x} y={effect.y} opacity={0.75 * (1 - progress)}>
            {REJECTION_PARTICLES.map(({ x, rise, radius }) => (
              <Circle
                key={x}
                x={x * (0.45 + progress)}
                y={-rise * progress}
                radius={radius * (0.8 + progress * 0.6)}
                fill="#b98987"
              />
            ))}
          </Group>
        );
      })}
    </Group>
  );
}
