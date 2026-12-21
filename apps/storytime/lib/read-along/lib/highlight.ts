/**
 * Highlight contract for Storytime read-along — Reedy Universe 2.0 semantic tokens.
 * `on-brand` on `brand-solid`: 5.88:1 light (#fff on #007352), 7.77:1 dark (#062a21 on #3ccf98).
 */
export const HIGHLIGHT_CLASSES = {
  playingSentence: "bg-brand-soft/65 text-fg",
  hoverWord: "hover:bg-brand-100 dark:hover:bg-brand-900/60",
  currentWord: "bg-brand-solid text-on-brand",
} as const;
