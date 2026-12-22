/**
 * Typed HTTP / network error model and deterministic error classification
 * shared across all Tutor Advantage frontends. Zero framework or LIFF deps.
 */

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    requestId?: string;
    details?: Record<string, unknown>;
  };
}

export type ErrorCategory =
  | "offline"
  | "timeout"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "server"
  | "unknown";

export interface ApiClientErrorInit {
  status: number;
  message?: string;
  code?: string;
  requestId?: string;
  details?: Record<string, unknown>;
  data?: unknown;
  category?: ErrorCategory;
}

function parseEnvelope(data: unknown): ApiErrorEnvelope["error"] | undefined {
  if (!data || typeof data !== "object") return undefined;
  const raw = (data as ApiErrorEnvelope).error;
  return raw && typeof raw === "object" ? raw : undefined;
}

function categoryForStatus(status: number): ErrorCategory {
  if (status === 0) return "offline";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status === 409) return "conflict";
  if (status === 400 || status === 422) return "validation";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server";
  return "unknown";
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly details?: Record<string, unknown>;
  readonly data?: unknown;
  readonly category: ErrorCategory;

  constructor(init: ApiClientErrorInit) {
    const envelope = parseEnvelope(init.data);
    const message =
      init.message ||
      (typeof envelope?.message === "string" && envelope.message.trim()
        ? envelope.message
        : `API Error ${init.status}`);
    super(message);
    this.name = "ApiClientError";
    this.status = init.status;
    this.code = init.code ?? (typeof envelope?.code === "string" ? envelope.code : undefined);
    this.requestId =
      init.requestId ?? (typeof envelope?.requestId === "string" ? envelope.requestId : undefined);
    this.details = init.details ?? envelope?.details;
    this.data = init.data;
    this.category = init.category ?? categoryForStatus(init.status);
  }
}

/** Convenience subclass matching tutor-pwa / admin-console HttpError ergonomics. */
export class HttpError extends ApiClientError {
  readonly body?: unknown;

  constructor(status: number, message?: string, body?: unknown, requestId?: string) {
    super({ status, message: message ?? `HTTP ${status}`, data: body, requestId });
    this.name = "HttpError";
    this.body = body;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

/** Duck-typed HTTP 401 check so errors from any client wrapper work with cachedResource. */
export function isUnauthorizedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { status?: unknown }).status === 401
  );
}

/** Extract a request ID from an ApiClientError or an error envelope if available. */
export function getErrorRequestId(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const direct = (error as { requestId?: unknown }).requestId;
  if (typeof direct === "string" && direct.trim()) return direct;
  const envelope = parseEnvelope((error as { data?: unknown; body?: unknown }).data ?? (error as { body?: unknown }).body);
  return typeof envelope?.requestId === "string" && envelope.requestId.trim()
    ? envelope.requestId
    : undefined;
}

function isOnlineDefault(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.onLine !== "boolean") {
    return true;
  }
  return navigator.onLine;
}

/**
 * Deterministically maps thrown errors into UI-friendly recovery categories
 * shared across student-liff, storytime, tutor-pwa, and admin-console.
 */
export function classifyError(error: unknown, isOnline: boolean = isOnlineDefault()): ErrorCategory {
  if (!isOnline) return "offline";

  if (error instanceof ApiClientError) {
    return error.category;
  }

  if (error && typeof error === "object") {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number" && Number.isFinite(status)) {
      return categoryForStatus(status);
    }

    const name = (error as { name?: unknown }).name;
    const code = (error as { code?: unknown }).code;
    if (name === "AbortError" || name === "TimeoutError" || code === "ABORT_ERR" || code === "REQUEST_TIMEOUT") {
      return "timeout";
    }
    if (code === "ECONNABORTED" || code === "ETIMEDOUT") {
      return "timeout";
    }
    if (name === "TypeError") {
      return "offline";
    }

    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      if (/timeout|timed out|aborted/i.test(message)) return "timeout";
      if (/failed to fetch|network ?error|network request failed|load failed/i.test(message)) {
        return "offline";
      }
    }
  }

  return "unknown";
}
