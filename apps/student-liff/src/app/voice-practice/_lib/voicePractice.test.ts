import { describe, expect, it } from "vitest";
import {
  DEFAULT_REVIEW_SUMMARY,
  deriveCoachStatusLabel,
  deriveCoachVisualState,
  evaluateMicCheck,
  formatTime,
  getRepeatAfterPractice,
  getReviewKeyPoints,
  getReviewQuestions,
  getReviewSummary,
  getReviewWords,
  guidanceItem,
  isReviewMatchingArticle,
  normalizeArticleTitle,
  openingGreetingPrompt,
  pickAcrossArticle,
  readingFollowUpGuidance,
  resolveGuideReadingCue,
} from "./voicePractice";

describe("voicePractice pure helpers", () => {
  it("formats countdown seconds safely without negatives", () => {
    expect(formatTime(125.9)).toBe("2:05");
    expect(formatTime(60)).toBe("1:00");
    expect(formatTime(-5)).toBe("0:00");
  });

  it("normalizes article titles and detects catalog collisions", () => {
    expect(normalizeArticleTitle("  The   Fox  ")).toBe("the fox");
    expect(
      isReviewMatchingArticle({ title: "The Fox" }, { title: "the  fox" }),
    ).toBe(true);
    expect(
      isReviewMatchingArticle({ title: "Other Book" }, { title: "The Fox" }),
    ).toBe(false);
    expect(isReviewMatchingArticle(null, { title: "The Fox" })).toBe(true);
  });

  it("extracts deduplicated review words, summary, key points, and questions", () => {
    const article = {
      translated_summary: { th: ["เรื่องเกี่ยวกับสุนัขจิ้งจอก", "และหนังสือ"] },
      passage: "One. Two. Three. Four. Five. Six. Seven.",
      words: [
        { vocabulary: "Fox", definition: { th: "สุนัขจิ้งจอก" } },
        { word: "fox", translation: "duplicate" },
        { text: "Book", translation: "หนังสือ" },
      ],
      shortAnswerQuestions: [
        { question: "Who reads?" },
        { question: "Why?" },
        { question: "Ignored third?" },
      ],
    };
    expect(getReviewSummary(null)).toBe(DEFAULT_REVIEW_SUMMARY);
    expect(getReviewSummary(article)).toBe("เรื่องเกี่ยวกับสุนัขจิ้งจอก และหนังสือ");
    expect(getReviewWords(article)).toEqual([
      { text: "Fox", meaning: "สุนัขจิ้งจอก" },
      { text: "Book", meaning: "หนังสือ" },
    ]);
    expect(pickAcrossArticle(["a", "b", "c", "d", "e", "f", "g"], 5)).toEqual([
      "a",
      "c",
      "d",
      "f",
      "g",
    ]);
    expect(getReviewKeyPoints(article)).toHaveLength(5);
    expect(getReviewQuestions(article)).toEqual(["Who reads?", "Why?"]);
    expect(getRepeatAfterPractice(["x".repeat(150), "Short line."], [])).toBe(
      "Short line.",
    );
  });

  it("builds valid OpenAI Realtime guidance items and prompts", () => {
    const parsed = JSON.parse(guidanceItem("Hello")) as {
      type: string;
      item: { role: string; content: Array<{ text: string }> };
    };
    expect(parsed.type).toBe("conversation.item.create");
    expect(parsed.item.role).toBe("system");
    expect(parsed.item.content[0].text).toBe("Hello");
    expect(openingGreetingPrompt(true)).toContain("already opened");
    expect(openingGreetingPrompt(false)).toContain("without waiting");
    expect(readingFollowUpGuidance("offer", false)).toContain("failed");
    expect(readingFollowUpGuidance("open", true)).toContain("first quote");
    expect(readingFollowUpGuidance("close", true)).toContain("closed");
  });

  it("resolves guide_reading state transitions safely without inventing text", () => {
    const article = {
      passage: "Books open doors. Reading grows curiosity.",
      words: [{ word: "curiosity", translation: "ความอยากรู้" }],
    };

    expect(resolveGuideReadingCue({ action: "offer" }, null, false)).toEqual({
      success: false,
      action: "offer",
      readingOpen: false,
      highlightedQuote: "",
    });
    expect(resolveGuideReadingCue({ action: "offer" }, article, false)).toEqual({
      success: true,
      action: "offer",
      readingOpen: false,
      readingOffered: true,
      highlightedQuote: "",
    });
    expect(
      resolveGuideReadingCue(
        { action: "open", quote: "invented quote" },
        article,
        false,
      ),
    ).toEqual({
      success: true,
      action: "open",
      readingOpen: true,
      readingOffered: false,
      closeReview: true,
      highlightedQuote: "Books open doors.",
    });
    expect(
      resolveGuideReadingCue({ action: "word", quote: "CURIOSITY" }, article, true),
    ).toEqual({
      success: true,
      action: "word",
      readingOpen: true,
      highlightedQuote: "CURIOSITY",
    });
    expect(
      resolveGuideReadingCue({ action: "focus", quote: "missing" }, article, true)
        .success,
    ).toBe(false);
    expect(resolveGuideReadingCue({ action: "close" }, article, true)).toEqual({
      success: true,
      action: "close",
      readingOpen: false,
      readingOffered: false,
      highlightedQuote: "",
    });
  });

  it("evaluates microphone RMS samples accurately", () => {
    expect(evaluateMicCheck([0.08, 0.09], [0.2])).toContain("ดังเกินไป");
    expect(evaluateMicCheck([0.01], [0.015])).toContain("เบา");
    expect(evaluateMicCheck([0.01], [0.08])).toContain("พร้อมเริ่มฝึก");
  });

  it("derives Reedy visual state and Thai status label", () => {
    expect(
      deriveCoachVisualState({
        error: "boom",
        hasResult: true,
        starting: false,
        coachSpeaking: false,
        muted: false,
        learnerSpeaking: false,
        connected: false,
        caption: "",
      }),
    ).toBe("reassuring");
    expect(
      deriveCoachVisualState({
        error: null,
        hasResult: false,
        starting: false,
        coachSpeaking: false,
        muted: false,
        learnerSpeaking: false,
        connected: true,
        caption: "AI กำลังคิด…",
      }),
    ).toBe("thinking");
    expect(
      deriveCoachStatusLabel({
        muted: false,
        starting: false,
        coachSpeaking: false,
        caption: "AI กำลังคิด…",
        connected: true,
      }),
    ).toBe("ขอคิดแป๊บนึงนะ");
    expect(
      deriveCoachStatusLabel({
        muted: true,
        starting: false,
        coachSpeaking: true,
        caption: "",
        connected: true,
      }),
    ).toBe("พักฟังก่อนนะ");
  });
});
