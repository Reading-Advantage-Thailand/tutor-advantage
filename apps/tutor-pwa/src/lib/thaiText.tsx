import { createThaiTextFormatter, TUTOR_THAI_PHRASES } from "@tutor-advantage/ui";

/**
 * Tutor PWA Thai typography helpers backed by `@tutor-advantage/ui`'s
 * shared wrapping engine with the tutor-specific phrase dictionary.
 */
export const { keepThaiWords, thaiCopy, thaiLabel, bilingualCopy } =
  createThaiTextFormatter(TUTOR_THAI_PHRASES);
