/**
 * Backend service base URLs — read from env vars at runtime.
 * Server-side only (no NEXT_PUBLIC_ prefix needed).
 */
export const IDENTITY_URL =
  process.env.IDENTITY_SERVICE_URL || "http://localhost:3001";

export const LEARNING_URL =
  process.env.LEARNING_API_BASE_URL || "http://localhost:3002";

export const FINANCE_URL =
  process.env.FINANCE_API_BASE_URL || "http://localhost:3003";

export const STUDENT_APP_URL = (
  process.env.STUDENT_APP_URL ||
  process.env.STORYTIME_STUDENT_ORIGIN ||
  "https://student-liff-hxamzdhgwa-as.a.run.app"
).replace(/\/+$/, "");
