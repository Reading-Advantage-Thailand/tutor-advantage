import { passageSegments, type ReadingCue } from "../GuidedReading";

export type Entitlement = {
  enabled: boolean;
  totalSeconds: number;
  unlockedSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  completedArticles: number;
  eligibleArticles: Array<{ articleId: string; title: string }>;
  activeSession?: {
    sessionId: string;
    expiresAt: string;
    articleId: string;
    classBookCycleId: string;
  } | null;
};

export type StartResult = {
  sessionId: string;
  answerSdp: string;
  expiresAt: string;
  reservedSeconds: number;
  remainingSeconds: number;
};

export type ReviewWord = {
  vocabulary?: string;
  word?: string;
  text?: string;
  definition?: { th?: string };
  translation?: string;
};

export type ArticleReview = {
  title?: string;
  passage?: string;
  summary?: string | { th?: string[] };
  translated_summary?: { th?: string[] };
  words?: ReviewWord[];
  sentences?: Array<string | { sentences?: string; sentence?: string; text?: string }>;
  shortAnswerQuestions?: Array<{ question?: string }>;
};

export type SessionSummary = {
  summaryTh?: string;
  strengths?: string[];
  improvements?: string[];
};

export type SessionResult = {
  summary?: unknown;
  scores?: unknown;
};

export type SessionEndReason = "USER_ENDED" | "CONNECTION_LOST" | "QUOTA_REACHED";

export type ReadingIntentAction = "accept" | "decline" | "close";

export type CoachVisualState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "celebrating"
  | "reassuring";

export const DEFAULT_CAPTION = "พร้อมเริ่มฝึกสนทนา";

export const DEFAULT_REVIEW_SUMMARY =
  "จำใจความได้ไม่หมดก็ไม่เป็นไร รีดี้จะช่วยค่อย ๆ ทวนระหว่างคุย";

export function getReviewSummary(article: ArticleReview | null): string {
  if (!article) return DEFAULT_REVIEW_SUMMARY;
  const translated = article.translated_summary?.th?.filter(Boolean).join(" ");
  const localized =
    typeof article.summary === "object"
      ? article.summary.th?.filter(Boolean).join(" ")
      : undefined;
  const summary =
    translated ||
    localized ||
    (typeof article.summary === "string" ? article.summary : "") ||
    article.passage ||
    "";
  return summary.trim() || DEFAULT_REVIEW_SUMMARY;
}

export function getReviewWords(
  article: ArticleReview | null,
  limit = 6,
): Array<{ text: string; meaning: string }> {
  const seen = new Set<string>();
  return (article?.words || [])
    .flatMap((word) => {
      const text = (word.vocabulary || word.word || word.text || "").trim();
      if (!text || seen.has(text.toLowerCase())) return [];
      seen.add(text.toLowerCase());
      return [{ text, meaning: (word.definition?.th || word.translation || "").trim() }];
    })
    .slice(0, limit);
}

export function pickAcrossArticle(items: string[], limit: number): string[] {
  if (items.length <= limit) return items;
  const indexes = Array.from({ length: limit }, (_, index) =>
    Math.round((index * (items.length - 1)) / (limit - 1)),
  );
  return indexes.map((index) => items[index]);
}

export function getReviewKeyPoints(article: ArticleReview | null): string[] {
  const sentenceItems = (article?.sentences || []).flatMap((sentence) => {
    const text = (
      typeof sentence === "string"
        ? sentence
        : sentence.sentences || sentence.sentence || sentence.text || ""
    ).trim();
    return text ? [text] : [];
  });
  const passageItems =
    (article?.passage || "")
      .match(/[^.!?。！？]+[.!?。！？]?/g)
      ?.map((sentence) => sentence.trim())
      .filter(Boolean) || [];
  const source = sentenceItems.length > 0 ? sentenceItems : passageItems;
  return pickAcrossArticle([...new Set(source)], 5);
}

export function getReviewQuestions(article: ArticleReview | null): string[] {
  return (article?.shortAnswerQuestions || [])
    .map((item) => item.question?.trim() || "")
    .filter(Boolean)
    .slice(0, 2);
}

export function getRepeatAfterPractice(
  keyPoints: string[],
  words: Array<{ text: string }>,
): string {
  return (
    keyPoints.find((sentence) => sentence.length <= 140) || words[0]?.text || ""
  );
}

export function normalizeArticleTitle(title?: string): string {
  return (title || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function isReviewMatchingArticle(
  reviewArticle: ArticleReview | null,
  eligibleArticle: { title?: string } | undefined,
): boolean {
  // Article IDs can collide across local/external catalogs. Never show a
  // recap from a different lesson just because the IDs happen to match.
  return (
    !reviewArticle?.title ||
    !eligibleArticle?.title ||
    normalizeArticleTitle(reviewArticle.title) ===
      normalizeArticleTitle(eligibleArticle.title)
  );
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

// A response.create `instructions` field replaces the session prompt (lesson
// context, persona, safety rules) for that response, so send guidance as a
// system item and let the response keep the server-configured prompt.
export function guidanceItem(text: string): string {
  return JSON.stringify({
    type: "conversation.item.create",
    item: {
      type: "message",
      role: "system",
      content: [{ type: "input_text", text }],
    },
  });
}

export function openingGreetingPrompt(readingAlreadyOpen: boolean): string {
  return readingAlreadyOpen
    ? "Start now. The learner already opened the full article on screen to read together. Introduce yourself warmly in Thai ending with ค่ะ (never ครับ/ค่ะ), give one simple memory cue, and ask one easy lesson question. You choose the teaching sequence; the learner only answers or reads aloud. Keep under 15 seconds."
    : "Start the practice now without waiting for the learner. Introduce yourself as Reedy in one warm, short Thai sentence ending with ค่ะ (never ครับ/ค่ะ). Give exactly one concise Thai memory cue about the lesson's central idea, without reading or revealing the whole passage, then ask one very easy personal-experience question in simple English that connects to the lesson. Keep the complete opening under 15 seconds and make it clear the learner may answer in Thai, English, or mix both.";
}

// The model follows one concrete instruction far better than a list of cases.
export function readingFollowUpGuidance(
  action: ReadingCue["action"] | null,
  success: boolean,
): string {
  if (!success) {
    return "The guide_reading display update failed. Briefly say the reading view is unavailable right now and continue verbally with one easy lesson question. Keep under 10 seconds.";
  }
  if (action === "offer") {
    return "The reading offer is now on screen. In one short Thai sentence, reassure the learner that forgetting is fine and ask whether they want to open the article and read it together with you. Then stop and WAIT for their answer. Do not give another clue or practice sentence.";
  }
  if (action === "open") {
    return "The article is open with the first quote highlighted. Read that exact highlighted quote slowly once, give one brief Thai hint, and invite the learner to read it aloud. Then WAIT. Do not ask them to choose a sentence.";
  }
  if (action === "focus" || action === "word") {
    return "The highlighted text is on screen. Read it slowly once, give one short Thai hint, invite the learner to repeat, then WAIT.";
  }
  return "The reading view is closed. Return to conversation with one easy lesson question. Keep under 10 seconds.";
}

export type GuideReadingTransition = {
  success: boolean;
  action: ReadingCue["action"];
  readingOpen: boolean;
  readingOffered?: boolean;
  closeReview?: boolean;
  highlightedQuote: string;
};

export function resolveGuideReadingCue(
  cue: ReadingCue,
  article: ArticleReview | null,
  currentReadingOpen: boolean,
): GuideReadingTransition {
  const passage = article?.passage || "";
  if (!passage.trim()) {
    return {
      success: false,
      action: cue.action,
      readingOpen: currentReadingOpen,
      highlightedQuote: "",
    };
  }

  if (cue.action === "offer") {
    return {
      success: true,
      action: cue.action,
      readingOpen: currentReadingOpen,
      readingOffered: true,
      highlightedQuote: "",
    };
  }

  if (cue.action === "open") {
    const requested = typeof cue.quote === "string" ? cue.quote.trim() : "";
    const highlightedQuote =
      requested && passage.includes(requested)
        ? requested
        : passageSegments(passage)[0].trim();
    return {
      success: true,
      action: cue.action,
      readingOpen: true,
      readingOffered: false,
      closeReview: true,
      highlightedQuote,
    };
  }

  if (
    (cue.action === "focus" || cue.action === "word") &&
    currentReadingOpen &&
    typeof cue.quote === "string" &&
    cue.quote.trim()
  ) {
    const quote = cue.quote.trim();
    const valid =
      cue.action === "word"
        ? getReviewWords(article, Infinity).some(
            (word) => word.text.toLowerCase() === quote.toLowerCase(),
          )
        : passage.includes(quote);
    if (valid) {
      return {
        success: true,
        action: cue.action,
        readingOpen: true,
        highlightedQuote: quote,
      };
    }
  }

  if (cue.action === "close") {
    return {
      success: true,
      action: cue.action,
      readingOpen: false,
      readingOffered: false,
      highlightedQuote: "",
    };
  }

  return {
    success: false,
    action: cue.action,
    readingOpen: currentReadingOpen,
    highlightedQuote: "",
  };
}

export function evaluateMicCheck(
  quietSamples: number[],
  speakingSamples: number[],
): string {
  const background =
    quietSamples.length > 0
      ? quietSamples.reduce((sum, value) => sum + value, 0) / quietSamples.length
      : 0;
  const peak = speakingSamples.length > 0 ? Math.max(...speakingSamples) : 0;
  if (background > 0.07) {
    return "เสียงรอบตัวอาจดังเกินไป ลองย้ายไปที่เงียบขึ้นหรือใช้หูฟัง แล้วตรวจใหม่";
  }
  if (peak < 0.02 || peak - background < 0.015) {
    return "เสียงพูดอาจเบา ลองขยับไมค์ให้ใกล้ขึ้นและพูดด้วยเสียงปกติ แล้วตรวจใหม่";
  }
  return "ไมค์รับเสียงได้ชัด พร้อมเริ่มฝึกกับรีดี้";
}

export function deriveCoachVisualState(input: {
  error: string | null;
  hasResult: boolean;
  starting: boolean;
  coachSpeaking: boolean;
  muted: boolean;
  learnerSpeaking: boolean;
  connected: boolean;
  caption: string;
}): CoachVisualState {
  if (input.error) return "reassuring";
  if (input.hasResult) return "celebrating";
  if (input.starting) return "connecting";
  if (input.coachSpeaking) return "speaking";
  if (input.muted) return "muted";
  if (input.learnerSpeaking && input.connected) return "listening";
  if (input.caption.includes("กำลังคิด") && input.connected) return "thinking";
  if (input.connected) return "listening";
  return "idle";
}

export function deriveCoachStatusLabel(input: {
  muted: boolean;
  starting: boolean;
  coachSpeaking: boolean;
  caption: string;
  connected: boolean;
}): string {
  if (input.muted) return "พักฟังก่อนนะ";
  if (input.starting) return "กำลังเข้าห้องฝึก…";
  if (input.coachSpeaking) return "รีดี้กำลังพูด";
  if (input.caption.includes("กำลังคิด")) return "ขอคิดแป๊บนึงนะ";
  if (input.connected) return "รีดี้กำลังฟังคุณ";
  return "รีดี้พร้อมฝึกกับคุณ";
}
