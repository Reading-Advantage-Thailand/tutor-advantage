import { Fragment, type ElementType, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { thaiCopy, thaiLabel } from "../lib/thaiText";

export type ThaiTextRole =
  | "display"
  | "heading"
  | "body"
  | "reading"
  | "caption"
  | "numeric"
  | "phraseBreak";

export interface ThaiTextProps {
  role?: ThaiTextRole;
  lang?: "th" | "en";
  as?: ElementType;
  balance?: boolean;
  noOrphan?: boolean;
  nowrapPhrases?: readonly string[];
  className?: string;
  children?: ReactNode;
}

const ROLE_CLASS: Record<ThaiTextRole, string> = {
  display: "font-heading text-[28px] font-bold leading-[1.3] tracking-normal normal-case not-italic",
  heading: "font-heading text-[20px] font-bold leading-[1.35] tracking-normal normal-case not-italic",
  body: "font-sans text-[16px] font-normal leading-[1.65] tracking-normal normal-case not-italic",
  reading: "font-sans text-[17px] font-normal leading-[1.7] tracking-normal normal-case not-italic",
  caption: "font-sans text-[12px] font-medium leading-[1.5] tracking-normal normal-case not-italic",
  // Numeric strictly uses reading face + tabular-nums (never Kodchasan!).
  numeric: "font-sans tabular-nums leading-[1.4] tracking-normal normal-case not-italic",
  phraseBreak: "font-sans text-[16px] font-normal leading-[1.6] tracking-normal normal-case not-italic",
};

/**
 * Thai-safe typography wrapper enforcing:
 * - line-height >= 1.6 for body/reading, >= 1.3 for display/heading
 * - >= 12px floor, font-synthesis: none
 * - zero letter-spacing / uppercase / italic for Thai text
 * - reading face + tabular-nums for `role="numeric"`
 * - optional `nowrapPhrases` and `noOrphan` line-break protection
 */
export function ThaiText({
  role = "body",
  lang = "th",
  as: Component = role === "display" ? "h1" : role === "heading" ? "h2" : "span",
  balance = false,
  noOrphan = false,
  nowrapPhrases,
  className,
  children,
}: ThaiTextProps) {
  let content: ReactNode = children;

  if (nowrapPhrases && nowrapPhrases.length > 0) {
    content = nowrapPhrases.map((phrase, idx) => (
      <Fragment key={idx}>
        {idx > 0 ? " " : null}
        <span className="inline-block whitespace-nowrap">{phrase}</span>
      </Fragment>
    ));
  } else if (typeof children === "string" && lang === "th") {
    if (noOrphan || role === "body" || role === "reading" || role === "phraseBreak") {
      content = noOrphan ? thaiCopy(children) : thaiLabel(children);
    } else {
      content = thaiLabel(children);
    }
  }

  return (
    <Component
      lang={lang}
      style={{ fontSynthesis: "none" }}
      className={cn(
        ROLE_CLASS[role],
        balance && "[text-wrap:balance]",
        lang === "th" && "tracking-normal normal-case not-italic",
        className,
      )}
    >
      {content}
    </Component>
  );
}
