import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { weekSchema, type StorytimeWeek } from "./contracts/week";

/** The environment value that moves the content folder. */
export const CONTENT_DIRECTORY_ENV = "STORYTIME_CONTENT_DIR";

/**
 * Gives the folder that holds the received weeks.
 * @returns The absolute content folder.
 */
export function contentDirectory(): string {
  return process.env[CONTENT_DIRECTORY_ENV] || resolve(process.cwd(), "content");
}

/**
 * Gives the file of one week.
 * @param level The Storytime level.
 * @param week The week of the level.
 * @returns The absolute file path.
 */
export function weekFile(level: number, week: number): string {
  return resolve(contentDirectory(), `l${level}`, `w${String(week).padStart(2, "0")}.json`);
}

/** The result of one load: the week, an absent file, or a week that breaks the contract. */
export type WeekLoad =
  | { kind: "ok"; week: StorytimeWeek }
  | { kind: "absent" }
  | { kind: "invalid"; issues: string };

/**
 * Loads and parses one week.
 * @param level The Storytime level.
 * @param week The week of the level.
 * @returns The parsed week, `absent` when the file does not exist, or `invalid` with the issue
 * paths when the file holds no JSON or breaks the contract.
 * @throws When the file exists and the read fails for another reason than absence.
 */
export async function loadWeek(level: number, week: number): Promise<WeekLoad> {
  const path = weekFile(level, week);
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { kind: "absent" };
    throw error;
  }

  let source: unknown;
  try {
    source = JSON.parse(text);
  } catch {
    return { kind: "invalid", issues: "the file holds no JSON" };
  }

  const parsed = weekSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(week)"}: ${issue.message}`)
      .join("; ");
    return { kind: "invalid", issues };
  }
  return { kind: "ok", week: parsed.data };
}
