import { createThaiTextFormatter, STUDENT_THAI_PHRASES } from "@tutor-advantage/ui";

/**
 * Student LIFF Thai typography helpers backed by `@tutor-advantage/ui`'s
 * shared wrapping engine with the student-specific phrase dictionary.
 */
export const { keepThaiWords, thaiCopy } = createThaiTextFormatter(STUDENT_THAI_PHRASES);
