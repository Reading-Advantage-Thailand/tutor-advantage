"use client";

import { Suspense, useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { AppBar, Screen, StatusScreen, useBackNavigation } from "@/components/mobile";
import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import styles from "./voice-practice.module.css";
import { VoicePracticeSkeleton } from "./_components/VoicePracticeSkeleton";
import { VoicePracticeHeader } from "./_components/VoicePracticeHeader";
import { ReedyStage } from "./_components/ReedyStage";
import { GuidedReadingOverlay } from "./_components/GuidedReadingOverlay";
import { VoiceSessionSummary } from "./_components/VoiceSessionSummary";
import { VoiceMicCheckAndAlerts } from "./_components/VoiceMicCheckAndAlerts";
import { VoiceSessionControls } from "./_components/VoiceSessionControls";
import { VoiceCaptionAndTips } from "./_components/VoiceCaptionAndTips";
import { MemoryRefreshSheet } from "./_components/MemoryRefreshSheet";
import { useMicCheck } from "./_hooks/useMicCheck";
import { useGuidedReading } from "./_hooks/useGuidedReading";
import { useVoiceWebRtcSession } from "./_hooks/useVoiceWebRtcSession";
import {
  DEFAULT_CAPTION,
  deriveCoachStatusLabel,
  deriveCoachVisualState,
  getRepeatAfterPractice,
  getReviewKeyPoints,
  getReviewQuestions,
  getReviewSummary,
  getReviewWords,
  type SessionSummary,
} from "./_lib/voicePractice";

function VoicePracticeContent() {
  const params = useSearchParams();
  // Back returns to where the learner came from (or /progress on a deep link) instead of pushing /progress.
  const goBack = useBackNavigation("/progress");
  const cycleId = params.get("cycleId") || "";
  const articleId = params.get("articleId") || "";

  const [caption, setCaption] = useState(DEFAULT_CAPTION);
  const connectedRef = useRef(false);
  const sessionBusyRef = useRef(false);
  const hasActiveSession = useCallback(() => sessionBusyRef.current, []);
  const isConnected = useCallback(() => connectedRef.current, []);

  const mic = useMicCheck(isConnected);
  const reading = useGuidedReading({ onCaption: setCaption, hasActiveSession });
  const voice = useVoiceWebRtcSession({ cycleId, articleId, caption, setCaption, mic, reading });

  connectedRef.current = voice.connected;
  sessionBusyRef.current = voice.hasActiveSession() || voice.starting || voice.connected;

  if (voice.loading) return <VoicePracticeSkeleton />;
  if (voice.error && !voice.entitlement) {
    return (
      <Screen>
        <AppBar title={t("interactivePlay.voicePracticeTitle")} back fallbackHref="/progress" />
        <StatusScreen
          icon={AlertCircle}
          tone="amber"
          title={voice.error}
          primaryAction={
            <Link href="/progress" className={cn(buttonVariants({ variant: "brand", size: "cta" }), "w-full")}>
              {t("interactivePlay.voicePracticeBackProgress")}
            </Link>
          }
        />
      </Screen>
    );
  }

  const selectedArticle = voice.entitlement?.eligibleArticles.find((article) => article.articleId === articleId);
  const canStart = Boolean(
    selectedArticle &&
      voice.entitlement?.enabled &&
      voice.entitlement.remainingSeconds > 0 &&
      !voice.entitlement.activeSession,
  );
  const summary = voice.result?.summary as SessionSummary | undefined;
  const scores = voice.result?.scores as Record<string, number | null> | undefined;
  const reviewSummary = getReviewSummary(reading.articleReview);
  const reviewWords = getReviewWords(reading.articleReview);
  const reviewKeyPoints = getReviewKeyPoints(reading.articleReview);
  const reviewQuestions = getReviewQuestions(reading.articleReview);
  const repeatAfterPractice = getRepeatAfterPractice(reviewKeyPoints, reviewWords);
  const displayTitle = selectedArticle?.title || reading.articleReview?.title || "ฝึกพูดภาษาอังกฤษ";
  const coachState = deriveCoachVisualState({
    error: voice.error,
    hasResult: Boolean(voice.result),
    starting: voice.starting,
    coachSpeaking: voice.coachSpeaking,
    muted: voice.muted,
    learnerSpeaking: voice.learnerSpeaking,
    connected: voice.connected,
    caption: voice.caption,
  });
  const coachStatus = deriveCoachStatusLabel({
    muted: voice.muted,
    starting: voice.starting,
    coachSpeaking: voice.coachSpeaking,
    caption: voice.caption,
    connected: voice.connected,
  });

  return (
    <main className={styles.page}>
      <audio ref={voice.audioRef} autoPlay playsInline className="hidden" />
      <VoicePracticeHeader
        onBack={goBack}
        remainingSeconds={voice.connected ? voice.remaining : voice.entitlement?.remainingSeconds || 0}
      />

      <section className={`${styles.content} ${reading.readingOpen ? styles.readingMode : ""}`}>
        <ReedyStage
          title={displayTitle}
          state={reading.readingPreview || coachState}
          volume={mic.volume}
          connected={voice.connected}
          statusLabel={coachStatus}
        />

        <GuidedReadingOverlay
          title={displayTitle}
          articleReview={reading.articleReview}
          readingPreview={reading.readingPreview}
          readingOpen={reading.readingOpen}
          readingOffered={reading.readingOffered}
          readingQuote={reading.readingQuote}
          coachSpeaking={voice.coachSpeaking}
          connected={voice.connected}
          sendingReadingIntent={reading.sendingReadingIntent}
          onSendIntent={(action) => void reading.sendReadingIntent(voice.getActiveSessionId(), action)}
        />

        <VoiceSessionSummary summary={summary} scores={scores} repeatAfterPractice={repeatAfterPractice} />

        <VoiceMicCheckAndAlerts
          connected={voice.connected}
          starting={voice.starting}
          hasActiveSession={Boolean(voice.entitlement?.activeSession)}
          recovering={voice.recovering}
          error={voice.error}
          micCheck={mic.micCheck}
          checkingMic={mic.checkingMic}
          canStart={canStart}
          onResolveInterrupted={(continuePracticing) => void voice.resolveInterruptedSession(continuePracticing)}
          onCheckMic={() => void mic.checkMicrophone()}
          onRetryStart={() => void voice.startSession()}
        />

        <VoiceSessionControls
          connected={voice.connected}
          canStart={canStart}
          starting={voice.starting}
          ending={voice.ending}
          muted={voice.muted}
          enabled={Boolean(voice.entitlement?.enabled)}
          hasActiveSession={Boolean(voice.entitlement?.activeSession)}
          onStart={() => void voice.startSession()}
          onToggleMute={voice.toggleMute}
          onEnd={() => void voice.endSession()}
        />

        <VoiceCaptionAndTips caption={voice.caption} connected={voice.connected} error={voice.error} />

        <MemoryRefreshSheet
          connected={voice.connected}
          readingOpen={reading.readingOpen}
          reviewExpanded={reading.reviewExpanded}
          onReviewExpandedChange={reading.setReviewExpanded}
          fullPassageExpanded={reading.fullPassageExpanded}
          onToggleFullPassage={() => reading.setFullPassageExpanded((value) => !value)}
          reviewSummary={reviewSummary}
          reviewKeyPoints={reviewKeyPoints}
          reviewWords={reviewWords}
          reviewQuestions={reviewQuestions}
          articleReview={reading.articleReview}
        />
      </section>
    </main>
  );
}

export default function VoicePracticePage() {
  return (
    <Suspense fallback={<VoicePracticeSkeleton />}>
      <VoicePracticeContent />
    </Suspense>
  );
}
