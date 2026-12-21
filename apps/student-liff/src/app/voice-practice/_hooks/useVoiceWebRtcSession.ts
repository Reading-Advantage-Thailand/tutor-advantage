"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { studentApi } from "@/lib/api";
import {
  DEFAULT_CAPTION,
  formatTime,
  guidanceItem,
  isReviewMatchingArticle,
  openingGreetingPrompt,
  type ArticleReview,
  type Entitlement,
  type SessionEndReason,
  type SessionResult,
  type StartResult,
} from "../_lib/voicePractice";
import type { MicCheckControls } from "./useMicCheck";
import type { GuidedReadingController } from "./useGuidedReading";

async function waitForIceGathering(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const timeout = window.setTimeout(resolve, 3_000);
    const listener = () => {
      if (pc.iceGatheringState !== "complete") return;
      window.clearTimeout(timeout);
      pc.removeEventListener("icegatheringstatechange", listener);
      resolve();
    };
    pc.addEventListener("icegatheringstatechange", listener);
  });
}

export type VoiceWebRtcSession = {
  audioRef: RefObject<HTMLAudioElement | null>;
  entitlement: Entitlement | null;
  loading: boolean;
  starting: boolean;
  connected: boolean;
  ending: boolean;
  recovering: boolean;
  muted: boolean;
  remaining: number;
  caption: string;
  setCaption: (text: string) => void;
  coachSpeaking: boolean;
  learnerSpeaking: boolean;
  error: string | null;
  result: SessionResult | null;
  getActiveSessionId: () => string | null;
  hasActiveSession: () => boolean;
  startSession: () => Promise<void>;
  endSession: (reason?: SessionEndReason) => Promise<void>;
  resolveInterruptedSession: (continuePracticing: boolean) => Promise<void>;
  toggleMute: () => void;
};

/**
 * Owns the WebRTC peer connection, OpenAI Realtime data channel lifecycle,
 * SDP offer/answer handshake, quota countdown, disconnect grace timer,
 * unmount cleanup, and `pagehide` keepalive session termination.
 *
 * Privacy invariant: never persists raw voice audio or transcripts anywhere.
 */
export function useVoiceWebRtcSession(options: {
  cycleId: string;
  articleId: string;
  caption: string;
  setCaption: (text: string) => void;
  mic: Pick<MicCheckControls, "startVolumeMeter" | "stopVolumeMeter">;
  reading: Pick<
    GuidedReadingController,
    | "setArticleReview"
    | "fetchArticleReview"
    | "isReadingOpen"
    | "onSessionStart"
    | "onMediaCleanup"
    | "handleRealtimeEvent"
  >;
}): VoiceWebRtcSession {
  const { cycleId, articleId, caption, setCaption, mic, reading } = options;
  const { startVolumeMeter, stopVolumeMeter } = mic;
  const {
    setArticleReview,
    fetchArticleReview,
    isReadingOpen,
    onSessionStart,
    onMediaCleanup,
    handleRealtimeEvent,
  } = reading;

  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [ending, setEnding] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [muted, setMuted] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [coachSpeaking, setCoachSpeaking] = useState(false);
  const [learnerSpeaking, setLearnerSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SessionResult | null>(null);

  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sessionRef = useRef<StartResult | null>(null);
  const endingRef = useRef(false);
  const providerConnectedRef = useRef(false);
  const greetingSentRef = useRef(false);
  const disconnectTimerRef = useRef<number | null>(null);

  const getActiveSessionId = useCallback(
    () => sessionRef.current?.sessionId || null,
    [],
  );
  const hasActiveSession = useCallback(() => Boolean(sessionRef.current), []);

  const loadEntitlement = useCallback(async () => {
    if (!cycleId) {
      setError("ไม่พบข้อมูลสิทธิ์ของหนังสือ");
      setLoading(false);
      return;
    }
    try {
      const [data, reviewArticle] = await Promise.all([
        studentApi.getVoiceEntitlement(cycleId) as Promise<Entitlement>,
        fetchArticleReview(articleId) as Promise<ArticleReview | null>,
      ]);
      const eligibleArticle = data.eligibleArticles.find(
        (article) => article.articleId === articleId,
      );
      setEntitlement(data);
      setArticleReview(
        isReviewMatchingArticle(reviewArticle, eligibleArticle)
          ? reviewArticle
          : null,
      );
      setRemaining(data.remainingSeconds);
      return data;
    } catch {
      setError("โหลดสิทธิ์ฝึกสนทนาไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [articleId, cycleId, fetchArticleReview, setArticleReview]);

  useEffect(() => {
    void loadEntitlement();
  }, [loadEntitlement]);

  const sendOpeningGreeting = useCallback(() => {
    const channel = channelRef.current;
    if (
      !providerConnectedRef.current ||
      greetingSentRef.current ||
      channel?.readyState !== "open"
    ) {
      return;
    }
    greetingSentRef.current = true;
    setCaption("รีดี้กำลังทักทาย…");
    channel.send(guidanceItem(openingGreetingPrompt(isReadingOpen())));
    channel.send(
      JSON.stringify({
        type: "response.create",
        response: { output_modalities: ["audio"] },
      }),
    );
  }, [isReadingOpen, setCaption]);

  const cleanupMedia = useCallback(() => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    stopVolumeMeter();
    channelRef.current?.close();
    channelRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    providerConnectedRef.current = false;
    setConnected(false);
    onMediaCleanup();
    setCoachSpeaking(false);
    setLearnerSpeaking(false);
  }, [onMediaCleanup, stopVolumeMeter]);

  const endSession = useCallback(
    async (reason: SessionEndReason = "USER_ENDED") => {
      if (endingRef.current) return;
      endingRef.current = true;
      setEnding(true);
      const active = sessionRef.current;
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      if (active) {
        try {
          const ended = (await studentApi.endVoiceSession(
            active.sessionId,
            reason,
          )) as SessionResult;
          setResult({ summary: ended.summary, scores: ended.scores });
          setCaption(
            reason === "QUOTA_REACHED" ? "ครบเวลาฝึกของรอบนี้แล้ว" : "จบการฝึกแล้ว",
          );
          await loadEntitlement();
        } catch {
          setCaption("จบการเชื่อมต่อแล้ว ระบบจะปรับยอดเวลาให้อัตโนมัติ");
        }
      }
      cleanupMedia();
      sessionRef.current = null;
      setEnding(false);
    },
    [cleanupMedia, loadEntitlement, setCaption],
  );

  useEffect(() => {
    if (!connected || !sessionRef.current) return;
    const warningShown = new Set<number>();
    const timer = window.setInterval(() => {
      const seconds = Math.max(
        0,
        Math.ceil(
          (new Date(sessionRef.current?.expiresAt || 0).getTime() - Date.now()) /
            1000,
        ),
      );
      setRemaining(seconds);
      if ((seconds === 60 || seconds === 15) && !warningShown.has(seconds)) {
        warningShown.add(seconds);
        toast.warning(`เหลือเวลาฝึก ${seconds} วินาที`);
      }
      if (seconds <= 0) {
        window.clearInterval(timer);
        void endSession("QUOTA_REACHED");
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [connected, endSession]);

  useEffect(
    () => () => {
      cleanupMedia();
      const active = sessionRef.current;
      if (active && !endingRef.current) {
        void studentApi.endVoiceSession(active.sessionId);
      }
    },
    [cleanupMedia],
  );

  useEffect(() => {
    const closeOnPageExit = () => {
      const active = sessionRef.current;
      if (active && !endingRef.current) {
        void studentApi.endVoiceSessionKeepalive(active.sessionId);
      }
    };
    window.addEventListener("pagehide", closeOnPageExit);
    return () => window.removeEventListener("pagehide", closeOnPageExit);
  }, []);

  const onRealtimeEvent = useCallback(
    (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as Record<string, unknown>;
        if (handleRealtimeEvent(data, channelRef.current, endingRef.current)) {
          return;
        }
        const type = String(data.type || "");
        if (type === "input_audio_buffer.speech_started") {
          setLearnerSpeaking(true);
          setCoachSpeaking(false);
          setCaption("กำลังฟังคุณพูด…");
        }
        if (type === "input_audio_buffer.speech_stopped") {
          setLearnerSpeaking(false);
          setCaption("AI กำลังคิด…");
        }
        if (type === "output_audio_buffer.started") setCoachSpeaking(true);
        if (
          type === "output_audio_buffer.stopped" ||
          type === "output_audio_buffer.cleared"
        ) {
          setCoachSpeaking(false);
        }
        if (
          type === "conversation.item.input_audio_transcription.completed" &&
          typeof data.transcript === "string"
        ) {
          const text = data.transcript.trim();
          if (text) setCaption(text);
        }
        if (
          type === "response.output_audio_transcript.done" &&
          typeof data.transcript === "string"
        ) {
          const text = data.transcript.trim();
          if (text) setCaption(text);
        }
        if (type === "error") {
          setCaption("การสนทนาสะดุด กรุณาลองพูดอีกครั้ง");
        }
      } catch {
        // Ignore malformed provider events; media can continue independently.
      }
    },
    [handleRealtimeEvent, setCaption],
  );

  const startSession = useCallback(async () => {
    if (!cycleId || !articleId || starting || connected) return;
    setStarting(true);
    onSessionStart();
    setError(null);
    setResult(null);
    endingRef.current = false;
    providerConnectedRef.current = false;
    greetingSentRef.current = false;
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === "undefined"
      ) {
        throw new Error("เบราว์เซอร์นี้ไม่รองรับการสนทนาด้วยเสียง");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      streamRef.current = stream;
      startVolumeMeter(stream);

      const pc = new RTCPeerConnection();
      peerRef.current = pc;
      stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        if (!audioRef.current) return;
        audioRef.current.srcObject = event.streams[0];
        void audioRef.current.play().catch(() => undefined);
      };
      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState !== "disconnected" &&
          disconnectTimerRef.current !== null
        ) {
          window.clearTimeout(disconnectTimerRef.current);
          disconnectTimerRef.current = null;
        }
        if (
          pc.connectionState === "disconnected" &&
          disconnectTimerRef.current === null
        ) {
          setCaption("การเชื่อมต่อสะดุด กำลังรอเครือข่ายกลับมา…");
          disconnectTimerRef.current = window.setTimeout(() => {
            disconnectTimerRef.current = null;
            if (
              pc.connectionState === "disconnected" &&
              sessionRef.current &&
              !endingRef.current
            ) {
              void endSession("CONNECTION_LOST");
            }
          }, 8_000);
        }
        if (pc.connectionState === "connected") {
          const active = sessionRef.current;
          if (active) {
            void studentApi
              .connectVoiceSession(active.sessionId)
              .then((value) => {
                const connectedSession = value as { expiresAt: string };
                sessionRef.current = {
                  ...active,
                  expiresAt: connectedSession.expiresAt,
                };
                setRemaining(
                  Math.max(
                    0,
                    Math.ceil(
                      (new Date(connectedSession.expiresAt).getTime() -
                        Date.now()) /
                        1000,
                    ),
                  ),
                );
                providerConnectedRef.current = true;
                setConnected(true);
                sendOpeningGreeting();
              })
              .catch(() => void endSession("CONNECTION_LOST"));
          }
        }
        if (
          ["failed", "closed"].includes(pc.connectionState) &&
          sessionRef.current &&
          !endingRef.current
        ) {
          void endSession("CONNECTION_LOST");
        }
      };

      const channel = pc.createDataChannel("oai-events");
      channelRef.current = channel;
      channel.onmessage = onRealtimeEvent;
      channel.onopen = sendOpeningGreeting;

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc);
      const localSdp = pc.localDescription?.sdp;
      if (!localSdp) throw new Error("สร้างการเชื่อมต่อเสียงไม่สำเร็จ");

      const created = (await studentApi.createVoiceSession(cycleId, {
        articleId,
        sdp: localSdp,
      })) as StartResult;
      sessionRef.current = created;
      setRemaining(created.reservedSeconds);
      await pc.setRemoteDescription({ type: "answer", sdp: created.answerSdp });
    } catch (cause) {
      const active = sessionRef.current;
      cleanupMedia();
      if (active) {
        void studentApi.endVoiceSession(active.sessionId);
        sessionRef.current = null;
      }
      const domError = cause instanceof DOMException ? cause.name : "";
      setError(
        domError === "NotAllowedError"
          ? "ยังไม่ได้อนุญาตไมโครโฟน กรุณาเปิดสิทธิ์ไมโครโฟนของ LINE หรือเบราว์เซอร์แล้วลองใหม่"
          : cause instanceof Error
            ? cause.message
            : "เริ่มสนทนาไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setStarting(false);
    }
  }, [
    articleId,
    cleanupMedia,
    connected,
    cycleId,
    endSession,
    onRealtimeEvent,
    onSessionStart,
    sendOpeningGreeting,
    setCaption,
    startVolumeMeter,
    starting,
  ]);

  const resolveInterruptedSession = useCallback(
    async (continuePracticing: boolean) => {
      const interrupted = entitlement?.activeSession;
      if (!interrupted || recovering) return;
      setRecovering(true);
      setError(null);
      try {
        const ended = (await studentApi.endVoiceSession(
          interrupted.sessionId,
          "INTERRUPTED_RECOVERY",
        )) as { consumedSeconds: number; summary?: unknown; scores?: unknown };
        const refreshed = await loadEntitlement();
        if (!refreshed) {
          throw new Error("ตรวจสอบเวลาที่เหลือไม่สำเร็จ กรุณาลองอีกครั้ง");
        }
        if (continuePracticing) {
          if (
            interrupted.articleId !== articleId ||
            interrupted.classBookCycleId !== cycleId
          ) {
            window.location.assign(
              `/voice-practice?cycleId=${encodeURIComponent(interrupted.classBookCycleId)}&articleId=${encodeURIComponent(interrupted.articleId)}`,
            );
          } else if (refreshed.remainingSeconds <= 0) {
            setCaption("ครบเวลาฝึกแล้ว");
            setResult({ summary: ended.summary, scores: ended.scores });
          } else {
            await startSession();
          }
        } else {
          setResult({ summary: ended.summary, scores: ended.scores });
          setCaption(`จบรอบก่อนแล้ว ใช้เวลาฝึก ${formatTime(ended.consumedSeconds)}`);
        }
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "จัดการรอบที่ค้างไม่สำเร็จ กรุณาลองอีกครั้ง",
        );
      } finally {
        setRecovering(false);
      }
    },
    [
      articleId,
      cycleId,
      entitlement?.activeSession,
      loadEntitlement,
      recovering,
      setCaption,
      startSession,
    ],
  );

  const toggleMute = useCallback(() => {
    const track = streamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }, []);

  return {
    audioRef,
    entitlement,
    loading,
    starting,
    connected,
    ending,
    recovering,
    muted,
    remaining,
    caption: caption || DEFAULT_CAPTION,
    setCaption,
    coachSpeaking,
    learnerSpeaking,
    error,
    result,
    getActiveSessionId,
    hasActiveSession,
    startSession,
    endSession,
    resolveInterruptedSession,
    toggleMute,
  };
}
