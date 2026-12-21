"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { useReducedMotion } from "../hooks/useReducedMotion";

export type ReedyMood = "happy" | "oops" | "calm" | "sleepy" | "cheer";
export type ReedyMiniSize = "xs" | "sm" | "smd" | "md" | "xl" | "lg" | "hero";
export type ReedyVoiceState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "celebrating"
  | "reassuring";

interface CommonReedyProps {
  /** Hide from screen readers when adjacent copy already carries the meaning. */
  decorative?: boolean;
  /** Factual Thai dialogue bubble (never generic cheerleading). */
  bubble?: string;
  className?: string;
}

export interface ReedyMiniVariantProps extends CommonReedyProps {
  variant?: "mini";
  mood?: ReedyMood;
  size?: ReedyMiniSize | number;
  narrowSize?: ReedyMiniSize | "hidden";
  narrowBelow?: 360 | 375;
  /** Gentle bobbing animation — allowed on home hero only; auto-off under reduced motion. */
  float?: boolean;
  badge?: ReactNode;
  badgeClassName?: string;
}

export interface ReedyVoiceVariantProps extends CommonReedyProps {
  variant: "voice";
  state: ReedyVoiceState;
  /** Normalized microphone energy level [0..1]. */
  level: number;
}

export type ReedyMascotProps = ReedyMiniVariantProps | ReedyVoiceVariantProps;

const SIZE_PX: Record<ReedyMiniSize, number> = {
  xs: 48,
  sm: 56,
  smd: 72,
  md: 88,
  xl: 96,
  lg: 120,
  hero: 124,
};

const NARROW_CLASS = {
  375: { size: "max-[375px]:size-(--reedy-narrow-size)", hidden: "max-[375px]:hidden" },
  360: { size: "max-[360px]:size-(--reedy-narrow-size)", hidden: "max-[360px]:hidden" },
} as const;

const MOOD_LABEL: Record<ReedyMood, string> = {
  happy: "รีดี้ยิ้มและโบกมือทักทาย",
  oops: "รีดี้ทำหน้ากังวลนิดหน่อย",
  calm: "รีดี้ยิ้มอย่างสบายใจ",
  sleepy: "รีดี้กำลังงีบหลับ",
  cheer: "รีดี้ดีใจชูมือ",
};

const VOICE_LABEL: Record<ReedyVoiceState, string> = {
  idle: "รีดี้ยิ้มและโบกมือทักทาย",
  connecting: "รีดี้กำลังรอเชื่อมต่อ",
  listening: "รีดี้ตั้งใจฟัง",
  thinking: "รีดี้กำลังคิด",
  speaking: "รีดี้กำลังพูด",
  muted: "รีดี้พักฟัง",
  celebrating: "รีดี้ดีใจกับการฝึกของคุณ",
  reassuring: "รีดี้ให้กำลังใจ",
};

const VOICE_BUBBLE_DEFAULT: Record<ReedyVoiceState, string> = {
  idle: "Hello! สวัสดี ♡",
  connecting: "กำลังมาหานะ…",
  listening: "ฟังอยู่ เล่าต่อได้เลย ♡",
  thinking: "ขอคิดนิดนึง…",
  speaking: "มาลองด้วยกันนะ!",
  muted: "พักได้เลย ♡",
  celebrating: "เก่งมากเลย! ♥",
  reassuring: "ทำได้แน่นอน! ♥",
};

const BROWS: Record<ReedyMood, string> = {
  happy: "M104 118q17-13 33-1M196 125q18-10 34 6",
  cheer: "M104 112q17-13 33-1M196 119q18-10 34 6",
  oops: "M103 124q18-4 33-16M197 113q16 6 34 18",
  calm: "M105 121q16-9 31-1M197 127q17-7 32 4",
  sleepy: "M106 124q15-5 29 0M198 129q15-4 30 3",
};

/**
 * Canonical Reedy Mascot (brand-locked SVG art: orange fur, jade #007352-family
 * hoodie, headphones, cream muzzle). Zero recolouring in dark mode or CSS hue filters.
 *
 * Guardrail: Warns in dev if mounted inside `data-volume="admin"` (Admin Console
 * never displays Reedy).
 */
export function ReedyMascot(props: ReedyMascotProps) {
  const rootRef = useRef<HTMLSpanElement | HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fur = `url(#${id}f)`;
  const hood = `url(#${id}h)`;

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" && rootRef.current) {
      if (rootRef.current.closest('[data-volume="admin"]')) {
        console.warn("[ReedyMascot] Reedy must never be rendered inside admin-console (data-volume=\"admin\").");
      }
    }
  }, []);

  if (props.variant === "voice") {
    const { state, level, decorative = false, bubble, className } = props;
    const clampedLevel = Math.min(1, Math.max(0, level));
    const happy = state === "celebrating";
    const thoughtful = state === "thinking";
    const listening = state === "listening";
    const reassuring = state === "reassuring";
    const resting = state === "muted";
    const bubbleText = bubble ?? VOICE_BUBBLE_DEFAULT[state];

    return (
      <div
        ref={(node) => {
          rootRef.current = node;
        }}
        data-state={state}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : VOICE_LABEL[state]}
        aria-hidden={decorative ? true : undefined}
        style={{ "--level": clampedLevel } as CSSProperties}
        className={cn("relative h-[257px] w-[280px] shrink-0 isolate", className)}
      >
        {/* Reactive acoustic halo (transform & opacity only) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-[19px] bottom-[10px] top-[27px] rounded-full border-2 border-brand-soft-border bg-surface opacity-55 transition-transform duration-150"
          style={{ transform: reducedMotion ? "scale(1)" : `scale(${1 + clampedLevel * 0.08})` }}
        />
        <span
          aria-hidden="true"
          className={cn(
            "font-heading pointer-events-none absolute -right-2 top-0 z-10 whitespace-nowrap rounded-[18px_18px_18px_6px] border-[1.5px] border-clay-rim bg-surface px-3 py-1.5 text-[15px] font-semibold leading-[1.45] text-fg shadow-[var(--shadow-card)]",
            !reducedMotion && "ru-animate-float",
          )}
        >
          {bubbleText}
        </span>

        <svg
          viewBox="0 0 320 330"
          aria-hidden="true"
          className="absolute bottom-0 left-[14px] h-[260px] w-[252px] overflow-visible"
        >
          <defs>
            <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#ffd078" />
              <stop offset=".55" stopColor="#ff9c43" />
              <stop offset="1" stopColor="#ee702d" />
            </linearGradient>
            <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#21d597" />
              <stop offset=".6" stopColor="#04ac78" />
              <stop offset="1" stopColor="#007e60" />
            </linearGradient>
          </defs>
          <ellipse cx="160" cy="319" rx="83" ry="9" fill="#003d2c" opacity=".15" />

          <g className={cn(!reducedMotion && "ru-reedy-body")}>
            {state === "idle" && (
              <g className={cn(!reducedMotion && "ru-reedy-wave")}>
                <path d="M108 236Q80 264 54 248Q28 234 22 202L46 195Q54 222 89 219Z" fill={hood} />
                <path d="M22 207Q9 193 12 177Q14 165 25 163Q37 160 43 174L47 195Q45 207 34 210Z" fill="#704731" stroke="#b97741" strokeWidth="2" />
                <path d="m22 203 23-7" stroke="#78dfb0" strokeWidth="5" strokeLinecap="round" />
              </g>
            )}
            {happy && (
              <g strokeLinecap="round">
                <path d="M107 246Q52 246 27 124" fill="none" stroke={hood} strokeWidth="29" />
                <path d="M220 246Q270 228 297 126" fill="none" stroke={hood} strokeWidth="29" />
                <ellipse cx="26" cy="115" rx="16" ry="21" fill="#71452f" />
                <ellipse cx="299" cy="117" rx="16" ry="21" fill="#71452f" />
              </g>
            )}
            {listening && (
              <path d="M103 245Q36 260 28 188" fill="none" stroke={hood} strokeWidth="29" strokeLinecap="round" />
            )}
            <path d="M111 219Q84 236 86 308Q155 334 233 307L224 247Q210 220 191 216Z" fill={hood} />
            <path d="M107 231Q159 259 209 229L198 215H121Z" fill="#008a64" stroke="#06976a" strokeWidth="3" />
            <path d="M118 238l-6 40m80-40 5 36" stroke="#8ae6bd" strokeWidth="5" strokeLinecap="round" />
            <circle cx="112" cy="280" r="4" fill="#a8efce" />
            <circle cx="197" cy="276" r="4" fill="#a8efce" />
            <path d="M119 292q40 13 76 0l-4 19q-36 10-67-1Z" fill="#059469" opacity=".6" />
            <text x="156" y="289" fill="#c6f6dd" fontSize="36" fontWeight="900" fontFamily="Arial,sans-serif" transform="rotate(6 156 289)">
              R
            </text>
            {!happy && !reassuring && state !== "speaking" && (
              <g>
                <path d="M220 239q33 4 35 42q-3 21-24 8l-20-31" fill={hood} />
                <ellipse cx="249" cy="278" rx="16" ry="20" fill="#71452f" />
              </g>
            )}
            {(resting || state === "connecting") && (
              <g fill="#71452f">
                <path d="M105 243Q79 267 113 289" fill="none" stroke={hood} strokeWidth="26" strokeLinecap="round" />
                <ellipse cx="119" cy="285" rx="19" ry="12" />
              </g>
            )}
          </g>

          {reassuring && (
            <g>
              <path d="M217 260Q258 292 287 247" fill="none" stroke={hood} strokeWidth="25" strokeLinecap="round" />
              <path d="M279 252v-24l9-23q4-10 10-3 4 7-2 23h15q10 2 7 12l-5 19h-27Z" fill="#71452f" stroke="#b97741" strokeWidth="2" />
            </g>
          )}
          {state === "speaking" && (
            <g>
              <path d="M218 261Q255 297 294 271" fill="none" stroke={hood} strokeWidth="25" strokeLinecap="round" />
              <path d="M282 272q-14-17-7-20l14 9 19-8q16-4 15 7-7 19-29 21Z" fill="#71452f" />
            </g>
          )}

          <g className={cn(!reducedMotion && (listening ? "ru-reedy-head-listen" : "ru-reedy-head"))}>
            <path d="M66 101 64 24Q65 17 72 24l55 49M228 84l54-22q10-4 6 7l-26 65" fill={fur} stroke="#cb632a" strokeWidth="4" strokeLinejoin="round" />
            <path d="m75 40 4 55 34-18Z M274 77l-37 15 22 26Z" fill="#ffdfb1" />
            <path d="m83 56 3 24 15-5m161 13-13 6 7 12" fill="#fff1d4" />
            <path d="M49 135C48 69 108 51 171 56s107 39 109 98c3 68-47 97-111 95S48 207 49 135" fill={fur} stroke="#e47e33" strokeWidth="3" />
            <path d="M52 167l26-14 23 13q17-42 60-38t65 42l23-9 29 21q-16 66-107 61-89-2-119-76" fill="#fff1d9" />
            <ellipse cx="77" cy="160" rx="16" ry="11" fill="#ffb196" opacity=".65" />
            <ellipse cx="248" cy="171" rx="16" ry="11" fill="#ffb196" opacity=".7" />
            <g stroke="#a55530" strokeWidth="6" strokeLinecap="round" fill="none">
              <path d={thoughtful ? "M104 120l28-9" : listening ? "M103 109q17-10 33 0" : "M104 118q17-13 33-1"} />
              <path d={thoughtful ? "M198 116q18-15 33 0" : listening ? "M196 116q18-10 34 1" : "M196 125q18-10 34 6"} />
            </g>
            <g className={cn(!reducedMotion && !resting && "ru-reedy-eyes")}>
              {happy || resting ? (
                <path
                  d={resting ? "M112 144q10 10 21 0m65 8q10 10 21 0" : "M113 149q10-15 19 0m66 6q10-15 19 1"}
                  stroke="#30231c"
                  strokeWidth="6"
                  fill="none"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <ellipse cx={thoughtful ? 130 : 123} cy={thoughtful ? 137 : 145} rx="10" ry={listening ? 18 : 14} fill="#20251f" />
                  {reassuring ? (
                    <path d="M199 154q9-12 19 0" fill="none" stroke="#30231c" strokeWidth="5" strokeLinecap="round" />
                  ) : (
                    <ellipse cx={thoughtful ? 215 : 208} cy={thoughtful ? 145 : 153} rx="10" ry={listening ? 18 : 14} fill="#20251f" />
                  )}
                  <circle cx={thoughtful ? 127 : 120} cy={thoughtful ? 132 : 140} r="4" fill="#ffffff" />
                  {!reassuring && <circle cx={thoughtful ? 212 : 205} cy={thoughtful ? 140 : 148} r="4" fill="#ffffff" />}
                </>
              )}
            </g>
            <path d="m163 168-13 11 15 9 13-7Z" fill="#643b2c" />
            {thoughtful || resting || listening || state === "connecting" ? (
              <path
                d={listening ? "M150 202q13 13 26 0" : "M150 205q13 5 23-1"}
                fill="none"
                stroke="#713a2b"
                strokeWidth="4"
                strokeLinecap="round"
              />
            ) : (
              <g className={cn(!reducedMotion && state === "speaking" && "ru-reedy-mouth")}>
                <path d="M138 196q27 15 51 5-6 31-28 28-18-3-23-33" fill="#612c24" />
                <path d="M145 198q21 10 38 5l-4 6q-19 2-31-5Z" fill="#fffdf1" />
                <path d="M151 219q14-9 26 1-13 13-26-1" fill="#ef7273" />
              </g>
            )}
            <g stroke="#865134" strokeWidth="2.5" strokeLinecap="round" opacity=".8">
              <path d="m80 179-35-4m34 13-31 7m194-6 31 10m-32 0 27 15" />
            </g>
            {/* Headphones */}
            <path d="M39 157C31 27 293 18 292 174" fill="none" stroke="#0c5847" strokeWidth="15" strokeLinecap="round" />
            <path d="M39 143C44 35 275 30 290 157" fill="none" stroke="#168269" strokeWidth="3" />
            <g transform="rotate(10 40 162)">
              <rect x="25" y="130" width="29" height="66" rx="13" fill="#12604e" />
              <rect x="28" y="135" width="18" height="52" rx="9" fill="#73ebbf" />
            </g>
            <g transform="rotate(13 280 185)">
              <rect x="268" y="154" width="29" height="65" rx="13" fill="#12604e" />
              <rect x="274" y="159" width="18" height="52" rx="9" fill="#73ebbf" />
            </g>
          </g>

          {listening && (
            <g>
              <path d="M20 201Q7 180 19 161Q25 153 29 160L27 173Q32 151 38 157L36 180Q47 171 49 179L40 201Z" fill="#71452f" stroke="#b97741" strokeWidth="2" />
              <path d="M4 144q-14 30 0 56m-10-65q-20 40 0 75" fill="none" stroke="#63e8b1" strokeWidth="3" strokeLinecap="round" />
            </g>
          )}
          {thoughtful && (
            <g>
              <path d="M102 250Q103 287 143 263L160 235" fill="none" stroke={hood} strokeWidth="25" strokeLinecap="round" />
              <path d="M147 245q-8-13 0-23l17-10q9-4 11 3l-13 12 18-2q11 2 5 11l-20 12Z" fill="#71452f" />
              <text x="244" y="50" fill="#e8cd89" fontSize="35" fontWeight="bold">?</text>
            </g>
          )}
          {reassuring && (
            <path d="M311 155c-24-25-45 6 0 32 45-26 24-57 0-32" fill="#ff809e" />
          )}
          {state === "speaking" && (
            <g fill="#79e7c2">
              <circle cx="271" cy="92" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} />
              <circle cx="289" cy="92" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} style={{ animationDelay: "0.2s" }} />
              <circle cx="307" cy="92" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} style={{ animationDelay: "0.4s" }} />
            </g>
          )}
          {state === "connecting" && (
            <g fill="#8ce9cf">
              <circle cx="125" cy="267" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} />
              <circle cx="146" cy="267" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} style={{ animationDelay: "0.2s" }} />
              <circle cx="167" cy="267" r="5" className={cn(!reducedMotion && "ru-reedy-dot")} style={{ animationDelay: "0.4s" }} />
            </g>
          )}
          {happy && (
            <g strokeWidth="5" strokeLinecap="round">
              <path d="m16 60 6 10m274-44-6 9" stroke="#ffe08b" />
              <path d="m8 95-6 4m298-40 7 7" stroke="#ff8cab" />
              <path d="m40 40 4-8m262 19 7 2" stroke="#83eccc" />
            </g>
          )}
        </svg>
      </div>
    );
  }

  // Mini variant (all 5 static moods)
  const {
    mood = "happy",
    size = "md",
    narrowSize,
    narrowBelow = 375,
    float = false,
    decorative = false,
    badge,
    badgeClassName,
    bubble,
    className,
  } = props;

  const px = typeof size === "number" ? size : SIZE_PX[size];
  const narrowPx =
    narrowSize && narrowSize !== "hidden" ? SIZE_PX[narrowSize] : undefined;
  const boxStyle = {
    "--reedy-size": `${px}px`,
    "--reedy-narrow-size": narrowPx ? `${narrowPx}px` : undefined,
  } as CSSProperties;

  const openEyes = mood === "happy" || mood === "oops";
  const bigSmile = mood === "happy" || mood === "cheer";

  return (
    <span
      ref={(node) => {
        rootRef.current = node;
      }}
      data-mood={mood}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : MOOD_LABEL[mood]}
      aria-hidden={decorative ? true : undefined}
      style={boxStyle}
      className={cn(
        "relative inline-block size-(--reedy-size) shrink-0",
        narrowSize && NARROW_CLASS[narrowBelow][narrowSize === "hidden" ? "hidden" : "size"],
        float && !reducedMotion && "ru-animate-float",
        className,
      )}
    >
      {bubble ? (
        <span className="font-heading absolute -top-8 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-[14px_14px_14px_4px] border-[1.5px] border-clay-rim bg-surface px-2.5 py-1 text-[13px] font-semibold leading-[1.4] text-fg shadow-[var(--shadow-card)]">
          {bubble}
        </span>
      ) : null}
      <svg viewBox="0 8 320 322" width="100%" height="100%" aria-hidden="true" className="block overflow-visible">
        <defs>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#ffd078" />
            <stop offset=".55" stopColor="#ff9c43" />
            <stop offset="1" stopColor="#ee702d" />
          </linearGradient>
          <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#21d597" />
            <stop offset=".6" stopColor="#04ac78" />
            <stop offset="1" stopColor="#007e60" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="319" rx="83" ry="9" fill="#003d2c" opacity=".15" />

        {mood === "happy" && (
          <g>
            <path d="M108 236Q80 264 54 248Q28 234 22 202L46 195Q54 222 89 219Z" fill={hood} />
            <path d="M22 207Q9 193 12 177Q14 165 25 163Q37 160 43 174L47 195Q45 207 34 210Z" fill="#704731" stroke="#b97741" strokeWidth="2" />
          </g>
        )}
        {mood === "cheer" && (
          <g strokeLinecap="round" fill="none" stroke={hood} strokeWidth="29">
            <path d="M107 246Q52 246 27 124" />
            <path d="M220 246Q270 228 297 126" />
            <ellipse cx="26" cy="115" rx="16" ry="21" fill="#71452f" stroke="none" />
            <ellipse cx="299" cy="117" rx="16" ry="21" fill="#71452f" stroke="none" />
          </g>
        )}

        {/* Hoodie body */}
        <path d="M111 219Q84 236 86 308Q155 334 233 307L224 247Q210 220 191 216Z" fill={hood} />
        <path d="M107 231Q159 259 209 229L198 215H121Z" fill="#008a64" stroke="#06976a" strokeWidth="3" />
        <path d="M118 238l-6 40m80-40 5 36" stroke="#8ae6bd" strokeWidth="5" strokeLinecap="round" />
        <text x="156" y="289" fill="#c6f6dd" fontSize="36" fontWeight="900" fontFamily="Arial,sans-serif" transform="rotate(6 156 289)">
          R
        </text>
        {mood !== "cheer" && (
          <g>
            <path d="M220 239q33 4 35 42q-3 21-24 8l-20-31" fill={hood} />
            <ellipse cx="249" cy="278" rx="16" ry="20" fill="#71452f" />
          </g>
        )}
        {(mood === "calm" || mood === "sleepy") && (
          <g>
            <path d="M105 243Q79 267 113 289" fill="none" stroke={hood} strokeWidth="26" strokeLinecap="round" />
            <ellipse cx="119" cy="285" rx="19" ry="12" fill="#71452f" />
          </g>
        )}

        {/* Head */}
        <path d="M66 101 64 24Q65 17 72 24l55 49M228 84l54-22q10-4 6 7l-26 65" fill={fur} stroke="#cb632a" strokeWidth="4" strokeLinejoin="round" />
        <path d="m75 40 4 55 34-18Z M274 77l-37 15 22 26Z" fill="#ffdfb1" />
        <path d="M49 135C48 69 108 51 171 56s107 39 109 98c3 68-47 97-111 95S48 207 49 135" fill={fur} stroke="#e47e33" strokeWidth="3" />
        <path d="M52 167l26-14 23 13q17-42 60-38t65 42l23-9 29 21q-16 66-107 61-89-2-119-76" fill="#fff1d9" />
        <ellipse cx="77" cy="160" rx="16" ry="11" fill="#ffb196" opacity=".65" />
        <ellipse cx="248" cy="171" rx="16" ry="11" fill="#ffb196" opacity=".7" />
        <path d={BROWS[mood]} stroke="#a55530" strokeWidth="6" strokeLinecap="round" fill="none" />
        {openEyes ? (
          <g>
            <ellipse cx="123" cy="145" rx="10" ry={mood === "oops" ? 15 : 14} fill="#20251f" />
            <ellipse cx="208" cy="153" rx="10" ry={mood === "oops" ? 15 : 14} fill="#20251f" />
            <circle cx="120" cy="140" r="4" fill="#ffffff" />
            <circle cx="205" cy="148" r="4" fill="#ffffff" />
          </g>
        ) : (
          <path
            d={
              mood === "cheer"
                ? "M113 149q10-15 19 0m66 6q10-15 19 1"
                : mood === "calm"
                  ? "M112 144q10 10 21 0m65 8q10 10 21 0"
                  : "M112 147h21m65 6h21"
            }
            stroke="#30231c"
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
          />
        )}
        <path d="m163 168-13 11 15 9 13-7Z" fill="#643b2c" />
        {bigSmile ? (
          <g>
            <path d="M138 196q27 15 51 5-6 31-28 28-18-3-23-33" fill="#612c24" />
            <path d="M145 198q21 10 38 5l-4 6q-19 2-31-5Z" fill="#fffdf1" />
            <path d="M151 219q14-9 26 1-13 13-26-1" fill="#ef7273" />
          </g>
        ) : mood === "oops" ? (
          <path d="M146 208q8-8 16 0t16 0" fill="none" stroke="#713a2b" strokeWidth="4" strokeLinecap="round" />
        ) : (
          <path d={mood === "calm" ? "M150 202q13 13 26 0" : "M154 205q9 4 17 0"} fill="none" stroke="#713a2b" strokeWidth="4" strokeLinecap="round" />
        )}
        <g stroke="#865134" strokeWidth="2.5" strokeLinecap="round" opacity=".8">
          <path d="m80 179-35-4m34 13-31 7m194-6 31 10m-32 0 27 15" />
        </g>

        {/* Headphones */}
        <path d="M39 157C31 27 293 18 292 174" fill="none" stroke="#0c5847" strokeWidth="15" strokeLinecap="round" />
        <g transform="rotate(10 40 162)">
          <rect x="25" y="130" width="29" height="66" rx="13" fill="#12604e" />
          <rect x="28" y="135" width="18" height="52" rx="9" fill="#73ebbf" />
        </g>
        <g transform="rotate(13 280 185)">
          <rect x="268" y="154" width="29" height="65" rx="13" fill="#12604e" />
          <rect x="274" y="159" width="18" height="52" rx="9" fill="#73ebbf" />
        </g>

        {/* Mood extras */}
        {mood === "oops" && (
          <path d="M270 88q-13 20 0 26 13-6 0-26" fill="#8fd3ff" stroke="#4fa8e0" strokeWidth="2" />
        )}
        {mood === "sleepy" && (
          <g fill="#5fbfa0" fontFamily="Arial,sans-serif" fontWeight="900">
            <text x="262" y="70" fontSize="34">z</text>
            <text x="290" y="42" fontSize="24">z</text>
          </g>
        )}
        {mood === "cheer" && (
          <g strokeWidth="6" strokeLinecap="round">
            <path d="m16 60 6 10m274-44-6 9" stroke="#ffc94a" />
            <path d="m8 95-6 4m298-40 7 7" stroke="#ff8cab" />
            <path d="m40 40 4-8m262 19 7 2" stroke="#3fd3a4" />
          </g>
        )}
        {mood === "calm" && (
          <path d="M290 104c-9-10-18 3 0 13 18-10 9-23 0-13" fill="#ff809e" />
        )}
      </svg>
      {badge ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -right-1 bottom-0 inline-flex size-[38%] items-center justify-center rounded-full bg-surface ring-[3px] ring-surface shadow-[var(--shadow-card)] [&>svg]:size-[55%]",
            badgeClassName,
          )}
        >
          {badge}
        </span>
      ) : null}
    </span>
  );
}
