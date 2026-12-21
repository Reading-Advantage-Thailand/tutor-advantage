"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { studentApi } from "@/lib/api";
import {
  REEDY_PREVIEW_EVENT,
  REEDY_READING_PREVIEW_EVENT,
  REEDY_READING_PREVIEWS,
} from "@/lib/reedy-preview";
import { passageSegments, type ReadingCue } from "../GuidedReading";
import {
  DEFAULT_CAPTION,
  getReviewWords,
  guidanceItem,
  readingFollowUpGuidance,
  resolveGuideReadingCue,
  type ArticleReview,
  type ReadingIntentAction,
} from "../_lib/voicePractice";

export type GuidedReadingController = {
  articleReview: ArticleReview | null;
  setArticleReview: (article: ArticleReview | null) => void;
  reviewExpanded: boolean;
  setReviewExpanded: (value: boolean | ((prev: boolean) => boolean)) => void;
  fullPassageExpanded: boolean;
  setFullPassageExpanded: (value: boolean | ((prev: boolean) => boolean)) => void;
  readingOpen: boolean;
  readingOffered: boolean;
  readingQuote: string;
  readingPreview: "speaking" | "listening" | null;
  sendingReadingIntent: boolean;
  isReadingOpen: () => boolean;
  fetchArticleReview: (articleId: string) => Promise<ArticleReview | null>;
  onSessionStart: () => void;
  onMediaCleanup: () => void;
  handleRealtimeEvent: (
    data: Record<string, unknown>,
    channel: RTCDataChannel | null,
    isEnding: boolean,
  ) => boolean;
  sendReadingIntent: (
    sessionId: string | null,
    action: ReadingIntentAction,
  ) => Promise<void>;
};

/**
 * State machine for `guide_reading` data-channel tool calls, learner reading
 * intents (`accept` / `decline` / `close`), article fetch, and dev-mode preview.
 */
export function useGuidedReading(options: {
  onCaption: (text: string) => void;
  hasActiveSession: () => boolean;
}): GuidedReadingController {
  const { onCaption, hasActiveSession } = options;

  const [articleReview, setArticleReview] = useState<ArticleReview | null>(null);
  const [reviewExpanded, setReviewExpanded] = useState(false);
  const [fullPassageExpanded, setFullPassageExpanded] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const [readingOffered, setReadingOffered] = useState(false);
  const [readingQuote, setReadingQuote] = useState("");
  const [readingPreview, setReadingPreview] = useState<
    "speaking" | "listening" | null
  >(null);
  const [sendingReadingIntent, setSendingReadingIntent] = useState(false);

  const previewStepRef = useRef(0);
  const readingOpenRef = useRef(false);
  const readingArticleRef = useRef<ArticleReview | null>(null);
  const handledToolsRef = useRef(new Set<string>());
  const responseBusyRef = useRef(false);

  readingArticleRef.current = articleReview;

  const fetchArticleReview = useCallback(
    async (articleId: string): Promise<ArticleReview | null> => {
      if (!articleId) return null;
      const review = (await studentApi
        .getStudentArticle(articleId)
        .catch(() => null)) as { article?: ArticleReview } | null;
      return review?.article || null;
    },
    [],
  );

  const isReadingOpen = useCallback(() => readingOpenRef.current, []);

  const onSessionStart = useCallback(() => {
    setReadingPreview(null);
    window.dispatchEvent(new CustomEvent(REEDY_PREVIEW_EVENT, { detail: null }));
    handledToolsRef.current.clear();
  }, []);

  const onMediaCleanup = useCallback(() => {
    responseBusyRef.current = false;
    setReadingOffered(false);
  }, []);

  const handleRealtimeEvent = useCallback(
    (
      data: Record<string, unknown>,
      channel: RTCDataChannel | null,
      isEnding: boolean,
    ): boolean => {
      const type = String(data.type || "");
      if (type === "response.created") {
        responseBusyRef.current = true;
        return true;
      }
      if (type !== "response.done") return false;

      responseBusyRef.current = false;
      if (isEnding) return true;

      const response = data.response as
        | {
            status?: string;
            output?: Array<{
              type?: string;
              name?: string;
              call_id?: string;
              arguments?: string;
            }>;
          }
        | undefined;

      let handled = false;
      let handledAction: ReadingCue["action"] | null = null;
      let handledSuccess = false;

      for (const item of response?.output || []) {
        if (
          item.type !== "function_call" ||
          item.name !== "guide_reading" ||
          !item.call_id ||
          handledToolsRef.current.has(item.call_id)
        ) {
          continue;
        }
        handledToolsRef.current.add(item.call_id);
        let success = false;
        let highlightedQuote = "";

        if (response?.status === "completed") {
          try {
            const cue = JSON.parse(item.arguments || "{}") as ReadingCue;
            handledAction = cue.action;
            const transition = resolveGuideReadingCue(
              cue,
              readingArticleRef.current,
              readingOpenRef.current,
            );
            success = transition.success;
            highlightedQuote = transition.highlightedQuote;

            if (transition.success) {
              readingOpenRef.current = transition.readingOpen;
              setReadingOpen(transition.readingOpen);
              if (transition.readingOffered !== undefined) {
                setReadingOffered(transition.readingOffered);
              }
              if (transition.closeReview) {
                setReviewExpanded(false);
              }
              if (
                transition.action === "open" ||
                transition.action === "focus" ||
                transition.action === "word" ||
                transition.action === "close"
              ) {
                setReadingQuote(transition.highlightedQuote);
              }
            }
          } catch {
            // Never render malformed or invented teaching content.
          }
        }

        channel?.send(
          JSON.stringify({
            type: "conversation.item.create",
            item: {
              type: "function_call_output",
              call_id: item.call_id,
              output: JSON.stringify({
                success,
                readingOpen: readingOpenRef.current,
                highlightedQuote,
              }),
            },
          }),
        );
        handled = true;
        handledSuccess = success;
      }

      if (
        handled &&
        response?.status === "completed" &&
        channel?.readyState === "open"
      ) {
        responseBusyRef.current = true;
        channel.send(
          guidanceItem(readingFollowUpGuidance(handledAction, handledSuccess)),
        );
        channel.send(
          JSON.stringify({
            type: "response.create",
            response: { output_modalities: ["audio"], tool_choice: "none" },
          }),
        );
      }

      return true;
    },
    [],
  );

  const sendReadingIntent = useCallback(
    async (sessionId: string | null, action: ReadingIntentAction) => {
      if (!sessionId || sendingReadingIntent) return;
      if (responseBusyRef.current) {
        toast.info("รอให้รีดี้พูดจบก่อนนะ");
        return;
      }
      setSendingReadingIntent(true);
      responseBusyRef.current = true;
      try {
        await studentApi.sendVoiceReadingIntent(sessionId, action);
        onCaption("รีดี้กำลังตอบ…");
      } catch {
        responseBusyRef.current = false;
        toast.error("ส่งคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง");
      } finally {
        setSendingReadingIntent(false);
      }
    },
    [onCaption, sendingReadingIntent],
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const preview = (event: Event) => {
      const action: unknown = (event as CustomEvent).detail;
      if (!REEDY_READING_PREVIEWS.some(([value]) => value === action)) return;
      if (hasActiveSession()) {
        toast.info("จบการสนทนาก่อนทดสอบหน้าจอจำลองนะครับ");
        return;
      }
      if (action === "reset") {
        setReadingPreview(null);
        setReadingOpen(false);
        readingOpenRef.current = false;
        setReadingOffered(false);
        setReadingQuote("");
        onCaption(DEFAULT_CAPTION);
        previewStepRef.current = 0;
        window.dispatchEvent(
          new CustomEvent(REEDY_PREVIEW_EVENT, { detail: null }),
        );
        return;
      }
      const article = readingArticleRef.current;
      if (!article?.passage?.trim()) {
        toast.info("ยังไม่มีบทความสำหรับทดสอบ");
        return;
      }
      window.dispatchEvent(
        new CustomEvent(REEDY_PREVIEW_EVENT, { detail: null }),
      );
      setReviewExpanded(false);
      setReadingPreview(action === "listen" ? "listening" : "speaking");
      setReadingOffered(action === "offer");
      setReadingOpen(action !== "offer");
      readingOpenRef.current = action !== "offer";

      if (action === "offer") {
        onCaption("จำไม่ได้ไม่เป็นไร เปิดบทความอ่านด้วยกันไหม?");
        return;
      }
      const sentences = passageSegments(article.passage)
        .map((text) => text.trim())
        .filter(Boolean);
      if (action === "word") {
        const words = getReviewWords(article, Infinity);
        if (!words.length) {
          toast.info("บทนี้ไม่มีข้อมูลคำศัพท์");
          return;
        }
        const word = words[previewStepRef.current++ % words.length];
        setReadingQuote(word.text);
        onCaption(`ลองอ่านคำว่า ${word.text} ด้วยกันนะ`);
      } else if (action === "listen") {
        onCaption("ตาคุณแล้ว ลองอ่านตรงที่รีดี้ชี้ได้เลย");
      } else {
        if (action === "open") previewStepRef.current = 0;
        else previewStepRef.current++;
        const sentence = sentences[previewStepRef.current % sentences.length];
        setReadingQuote(sentence);
        onCaption("อ่านประโยคที่รีดี้ชี้ไปด้วยกันนะ");
      }
    };
    window.addEventListener(REEDY_READING_PREVIEW_EVENT, preview);
    return () =>
      window.removeEventListener(REEDY_READING_PREVIEW_EVENT, preview);
  }, [hasActiveSession, onCaption]);

  return {
    articleReview,
    setArticleReview,
    reviewExpanded,
    setReviewExpanded,
    fullPassageExpanded,
    setFullPassageExpanded,
    readingOpen,
    readingOffered,
    readingQuote,
    readingPreview,
    sendingReadingIntent,
    isReadingOpen,
    fetchArticleReview,
    onSessionStart,
    onMediaCleanup,
    handleRealtimeEvent,
    sendReadingIntent,
  };
}
