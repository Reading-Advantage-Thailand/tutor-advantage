import { createThaiTextFormatter, ADMIN_THAI_PHRASES } from "@tutor-advantage/ui";

/**
 * Admin Console Thai typography helpers backed by `@tutor-advantage/ui`'s
 * shared wrapping engine with the admin-specific phrase dictionary.
 */
export const { keepThaiWords, thaiCopy } = createThaiTextFormatter(ADMIN_THAI_PHRASES);
