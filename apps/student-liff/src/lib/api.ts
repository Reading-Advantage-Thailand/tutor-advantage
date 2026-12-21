import liff from "@line/liff";
import { clientDiagnostic } from "./clientDiagnostic";

const LEARNING_API_BASE = '/api/learning';
const IDENTITY_API_BASE = '/api/identity';
const FINANCE_API_BASE = '/api/finance';

type ApiErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
  };
};

export class StudentApiError extends Error {
  status: number;
  code?: string;
  data: unknown;

  constructor(status: number, data: unknown) {
    const envelope = data as ApiErrorEnvelope;
    super(envelope?.error?.message || `API Error ${status}`);
    this.name = "StudentApiError";
    this.status = status;
    this.code = envelope?.error?.code;
    this.data = data;
  }
}

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}, apiBase: string = LEARNING_API_BASE) {
  const isServer = typeof window === 'undefined';

  let defaultBaseUrl = 'http://localhost:3002/v1';
  if (apiBase === IDENTITY_API_BASE) defaultBaseUrl = 'http://localhost:3001/v1';
  if (apiBase === FINANCE_API_BASE) defaultBaseUrl = 'http://localhost:3003/v1';

  const baseUrl = isServer ? defaultBaseUrl : apiBase;
  const url = `${baseUrl}${endpoint}`;

  try {
    if (!isServer) {
      liff.getIDToken();
    }
  } catch {
    // Ignore initialization race conditions
  }

  try {
    const response = await fetch(url, {
      ...options,
      // These endpoints return account-specific data. Avoid reusing a previous
      // student's response after a session change or login switch.
      cache: options.cache ?? 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      credentials: isServer ? undefined : 'same-origin',
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      if (!isServer && response.status >= 500) {
        // Keep expected provider/service failures in the app UI. console.error makes
        // Next.js dev mode cover the whole mobile screen with its issues overlay.
        console.warn(`[studentApi] Error ${response.status}:`, errorData);
      }
      throw new StudentApiError(response.status, errorData);
    }

    return await response.json();
  } catch (err: unknown) {
    if (err instanceof StudentApiError) {
      throw err;
    }

    if (!isServer) {
      const report = clientDiagnostic({ stage: "fetchWithAuth", url: window.location.pathname, kind: "network",
        service: apiBase === IDENTITY_API_BASE ? "identity" : apiBase === FINANCE_API_BASE ? "finance" : "learning",
        isInLine: navigator.userAgent.toLowerCase().includes(" line/") });
      console.error("[studentApi] Fetch failed", report);
      try {
        fetch("/api/debug/client-error", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        })?.catch(() => {});
      } catch { /* debug report is best-effort */ }
    }
    throw err;
  }
}

export const studentApi = {
  getCurrentUser: () => fetchWithAuth('/users/me', {}, IDENTITY_API_BASE),
  updateProfile: (dateOfBirth: string) => fetchWithAuth('/users/me/profile', {
    method: 'PATCH',
    body: JSON.stringify({ dateOfBirth }),
  }, IDENTITY_API_BASE),

  // Learning
  getDashboard: (params?: { historyFrom?: string; historyTo?: string }) => {
    const qp = new URLSearchParams();
    if (params?.historyFrom) qp.append("historyFrom", params.historyFrom);
    if (params?.historyTo) qp.append("historyTo", params.historyTo);
    const qs = qp.toString();
    return fetchWithAuth(`/dashboard/summary${qs ? `?${qs}` : ""}`);
  },
  getStudentProgress: (classId?: string, cycleId?: string) => {
    const params = new URLSearchParams();
    if (classId) params.set("classId", classId);
    if (cycleId) params.set("cycleId", cycleId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return fetchWithAuth(`/student/progress${qs}`);
  },
  getStudentArticle: (articleId: string) => fetchWithAuth(`/student/articles/${articleId}`),
  getStudyHub: (articleId: string, params?: { classId?: string; cycleId?: string }) => {
    const qp = new URLSearchParams();
    if (params?.classId) qp.set("classId", params.classId);
    if (params?.cycleId) qp.set("cycleId", params.cycleId);
    const qs = qp.toString();
    return fetchWithAuth(`/student/study/${encodeURIComponent(articleId || "current")}${qs ? `?${qs}` : ""}`);
  },
  saveStudyReview: (
    articleId: string,
    updates: Array<{ termKey: string; kind?: "VOCAB" | "SENTENCE"; remembered: boolean }>,
  ) =>
    fetchWithAuth(`/student/study/${encodeURIComponent(articleId)}/review`, {
      method: "POST",
      body: JSON.stringify({ updates }),
    }),
  saveSoloArcadeResult: (
    articleId: string,
    payload: {
      gameId: string;
      category?: "vocabulary" | "sentence";
      score: number;
      correct: number;
      total: number;
      durationMs: number;
      missed?: Array<{ term: string; meaning?: string }>;
    },
  ) =>
    fetchWithAuth(`/student/study/${encodeURIComponent(articleId)}/arcade`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getVoiceEntitlement: (cycleId: string) => fetchWithAuth(`/book-cycles/${encodeURIComponent(cycleId)}/voice-entitlement`),
  getVoiceSessions: (cycleId: string) => fetchWithAuth(`/book-cycles/${encodeURIComponent(cycleId)}/voice-sessions`),
  createVoiceSession: (cycleId: string, payload: { articleId: string; sdp: string }) => fetchWithAuth(`/book-cycles/${encodeURIComponent(cycleId)}/voice-sessions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  connectVoiceSession: (sessionId: string) => fetchWithAuth(`/voice-sessions/${encodeURIComponent(sessionId)}/connected`, {
    method: 'POST',
    body: JSON.stringify({}),
  }),
  endVoiceSession: (sessionId: string, reason: "USER_ENDED" | "CONNECTION_LOST" | "QUOTA_REACHED" | "INTERRUPTED_RECOVERY" = "USER_ENDED") => fetchWithAuth(`/voice-sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  }),
  endVoiceSessionKeepalive: (sessionId: string) => fetchWithAuth(`/voice-sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body: JSON.stringify({ reason: "PAGE_CLOSED" }),
    keepalive: true,
  }),
  sendVoiceReadingIntent: (sessionId: string, action: "accept" | "decline" | "close") => fetchWithAuth(`/voice-sessions/${encodeURIComponent(sessionId)}/reading-intent`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  }),
  generateShareLink: (classId?: string) => fetchWithAuth('/student/share-link', {
    method: 'POST',
    body: JSON.stringify(classId ? { classId } : {}),
  }),
  getEnrolledClasses: () => fetchWithAuth('/classes'),
  getAvailableClasses: (params?: { q?: string; cefr?: string }) => {
    const qp = new URLSearchParams();
    if (params?.q) qp.append("q", params.q);
    if (params?.cefr) qp.append("cefr", params.cefr);
    const qs = qp.toString();
    return fetchWithAuth(`/classes/available${qs ? `?${qs}` : ""}`);
  },
  getClassDetails: (classId: string) => fetchWithAuth(`/classes/${classId}`),
  getClassArticles: (classId: string, cycleId?: string) => {
    const qs = cycleId ? `?cycleId=${encodeURIComponent(cycleId)}` : "";
    return fetchWithAuth(`/classes/${classId}/articles${qs}`);
  },
  prepareClassBookCycleAccess: (classId: string, cycleId: string) => fetchWithAuth(`/classes/${classId}/book-cycles/${cycleId}/access`, {
    method: 'POST',
  }),
  getClassReview: (classId: string) => fetchWithAuth(`/classes/${classId}/review`),
  getClassAttendance: (classId: string) => fetchWithAuth(`/classes/${encodeURIComponent(classId)}/attendance`),
  submitClassReview: (classId: string, payload: { rating: number; comment?: string }) => fetchWithAuth(`/classes/${classId}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  enrollClass: (classId: string, referralToken?: string | null) => fetchWithAuth('/enroll/direct', {
    method: 'POST',
    body: JSON.stringify(referralToken ? { classId, referralToken } : { classId }),
  }),
  enrollByReferral: (referralToken: string) => fetchWithAuth(`/enroll/${referralToken}`, {
    method: 'POST',
  }),
  getReferralDetails: (referralToken: string) => fetchWithAuth(`/enroll/${referralToken}/details`),

  // Lesson History
  getLessonHistory: () => fetchWithAuth('/lessons/history'),
  getLessonSessionDetails: (sessionId: string) => fetchWithAuth(`/lessons/history/${sessionId}`),

  // Consent
  checkGuardianConsent: () => fetchWithAuth('/guardian/consent', {}, IDENTITY_API_BASE),
  submitGuardianConsent: (guardianName: string, relation: string) => fetchWithAuth('/guardian/consent', {
    method: 'POST',
    body: JSON.stringify({ guardianName, guardianContact: relation, consentGiven: true }),
  }, IDENTITY_API_BASE),

  // Finance
  getPaymentHistory: () => fetchWithAuth('/payments/history', {}, FINANCE_API_BASE),
  getPaymentConfig: () => fetchWithAuth('/payments/config', {}, FINANCE_API_BASE),
  getPaymentStatus: (paymentIntentId: string) => fetchWithAuth(`/payments/${paymentIntentId}/status`, {}, FINANCE_API_BASE),
  getPaymentQrCode: (paymentIntentId: string) => fetchWithAuth(`/payments/${paymentIntentId}/qr-code`, {}, FINANCE_API_BASE),
  createPaymentIntent: (payload: {
    enrollmentId: string;
    enrollmentPackageId?: string;
    amountSatang: number;
    method: 'promptpay' | 'card';
    omiseToken?: string;
    returnUri?: string;
  }) => fetchWithAuth('/payments/intent', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, FINANCE_API_BASE),
  confirmMockPayment: (paymentIntentId: string) => fetchWithAuth('/payments/confirm-mock', {
    method: 'POST',
    body: JSON.stringify({ paymentIntentId }),
  }, FINANCE_API_BASE),
  previewDiscountCode: (payload: {
    code: string;
    classId: string;
    cycleId?: string;
  }) => fetchWithAuth('/discount-codes/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, FINANCE_API_BASE),
  redeemDiscountCode: (payload: {
    code: string;
    enrollmentId: string;
    enrollmentPackageId?: string;
  }) => fetchWithAuth('/discount-codes/redeem', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, FINANCE_API_BASE),

  // Settings
  getSettings: () => fetchWithAuth('/users/me/settings', {}, IDENTITY_API_BASE),
  updateSettings: (settings: object) => fetchWithAuth('/users/me/settings', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  }, IDENTITY_API_BASE),

  // Chat
  getConversations: () => fetchWithAuth('/chat/conversations'),
  getConversationMessages: (conversationId: string) => fetchWithAuth(`/chat/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: string, content: string) => fetchWithAuth(`/chat/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  }),
  initiateChat: (payload: { classId?: string, type: 'DIRECT' | 'GROUP', targetUserId?: string }) => fetchWithAuth('/chat/initiate', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  // Support tickets ("คำร้องของฉัน"), hosted by learning-service
  getSupportTickets: () => fetchWithAuth('/tickets'),
  getSupportTicket: (ticketId: string) => fetchWithAuth(`/tickets/${encodeURIComponent(ticketId)}`),
  createSupportTicket: (payload: {
    category: string;
    subject: string;
    body: string;
    classId?: string;
    paymentReference?: string;
    /** UUID, the same for every retry of one submit (server replays return the first ticket). */
    idempotencyKey: string;
  }) => fetchWithAuth('/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  replySupportTicket: (ticketId: string, payload: { body: string; clientMessageId: string }) => fetchWithAuth(`/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  resolveSupportTicket: (ticketId: string) => fetchWithAuth(`/tickets/${encodeURIComponent(ticketId)}/resolve`, {
    method: 'POST',
    body: JSON.stringify({}),
  }),
};
