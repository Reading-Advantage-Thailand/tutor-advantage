/** Stable catalogue identity shared by learning and checkout. */
export const STORYTIME_BOOK_CODE = "Storytime Level 2 Unit 1";
export const STORYTIME_BOOK_ID = "74ae87e0-12f8-4bd2-97a3-6ce1143f0201";

// apps/storytime/content/l2/w01.json through w08.json at monorepo 9e863f4.
export const STORYTIME_UNIT_WEEK_TITLES = [
  "Hello!", "How Many?", "Paint!", "My Family", "I Have Two", "I Can See", "Is It a Ball?", "Unit 1 Review",
] as const;

export const STORYTIME_UNIT = {
  level: 2,
  unit: 1,
  firstWeek: 1,
  lastWeek: 8,
  dailyPlans: 40,
  minutesPerPlan: 30,
} as const;

export function isStorytimeBook(bookCode?: string | null) {
  return bookCode === STORYTIME_BOOK_CODE;
}

export function storytimeSalesEnabled() {
  return process.env.STORYTIME_CATALOG_ENABLED === "true";
}

/** Existing catalogue rows can have a different UUID under the same book code. */
export function storytimeSaleClosed(bookCode?: string | null) {
  return isStorytimeBook(bookCode) && !storytimeSalesEnabled();
}
