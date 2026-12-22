/**
 * Typed fetch client factory shared across Tutor Advantage frontends.
 * Supports request ID propagation, AbortSignal composition with timeouts,
 * deterministic error classification, and injectable lifecycle hooks
 * (zero @line/liff or Next.js router dependencies).
 */

import { ApiClientError, HttpError, isUnauthorizedError } from "./errors.js";
import type { StudentLearningHomeParams } from "./types/learningHome.js";

export const DEFAULT_TIMEOUT_MS = 30_000;

export interface ApiRequestContext {
  url: string;
  method: string;
  requestId: string;
}

export interface ApiRequestOptions extends Omit<RequestInit, "headers"> {
  headers?: HeadersInit;
  /** Override client default timeout in milliseconds. Pass 0 to disable timeout. */
  timeoutMs?: number;
  /** Parse response as text or return raw Response when needed. Default "json". */
  parseAs?: "json" | "text" | "void";
}

export interface ApiClientConfig {
  /** Base URL string or resolver (useful when SSR vs browser use different origins). */
  baseUrl: string | (() => string);
  /** Default headers merged before per-request headers. */
  headers?: HeadersInit | (() => HeadersInit);
  /** Fetch credentials policy. Defaults to "same-origin" in browser, undefined on server. */
  credentials?: RequestCredentials;
  /** Fetch cache policy. Defaults to "no-store" so account data is never stale across switches. */
  cache?: RequestCache;
  /** Default timeout in milliseconds (0 disables). Defaults to 30_000. */
  timeoutMs?: number;
  /** Injectable fetch implementation (defaults to globalThis.fetch). */
  fetchImpl?: typeof fetch;
  /** Custom X-Request-Id generator. */
  generateRequestId?: () => string;
  /** Invoked on HTTP 401 responses before rethrowing ApiClientError. */
  onUnauthorized?: (error: ApiClientError, context: ApiRequestContext) => void;
  /** Invoked on any non-2xx HTTP response or thrown error before rethrowing. */
  onError?: (error: unknown, context: ApiRequestContext) => void;
  /** Invoked specifically on network/timeout errors (non-HTTP). */
  onNetworkError?: (error: unknown, context: ApiRequestContext) => void;
}

export interface ApiClient {
  request<T>(endpoint: string, options?: ApiRequestOptions): Promise<T>;
  get<T>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T>;
  post<T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T>;
  put<T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T>;
  patch<T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T>;
  delete<T>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T>;
}

let fallbackRequestSeq = 0;

function defaultRequestId(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  if (typeof randomUUID === "function") {
    return randomUUID.call(globalThis.crypto);
  }
  fallbackRequestSeq += 1;
  return `req-${Date.now().toString(36)}-${fallbackRequestSeq.toString(36)}`;
}

function resolveBaseUrl(baseUrl: string | (() => string)): string {
  const raw = typeof baseUrl === "function" ? baseUrl() : baseUrl;
  return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

function mergeHeaders(
  defaults: HeadersInit | (() => HeadersInit) | undefined,
  overrides: HeadersInit | undefined,
  hasJsonBody: boolean,
): Headers {
  const headers = new Headers();
  if (hasJsonBody) {
    headers.set("Content-Type", "application/json");
  }
  if (defaults) {
    const resolved = typeof defaults === "function" ? defaults() : defaults;
    new Headers(resolved).forEach((value, key) => headers.set(key, value));
  }
  if (overrides) {
    new Headers(overrides).forEach((value, key) => headers.set(key, value));
  }
  return headers;
}

function serializeBody(body: unknown): { payload: BodyInit | undefined; isJson: boolean } {
  if (body === undefined) return { payload: undefined, isJson: false };
  if (
    typeof body === "string" ||
    body instanceof FormData ||
    body instanceof URLSearchParams ||
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body)
  ) {
    return { payload: body as BodyInit, isJson: false };
  }
  return { payload: JSON.stringify(body), isJson: true };
}

function combineSignals(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): { signal: AbortSignal | undefined; didTimeout: () => boolean; cleanup: () => void } {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  if (timeoutMs <= 0 && !callerSignal) {
    return { signal: undefined, didTimeout: () => false, cleanup: () => {} };
  }
  if (timeoutMs <= 0) {
    return { signal: callerSignal ?? undefined, didTimeout: () => false, cleanup: () => {} };
  }

  const controller = new AbortController();
  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      onCallerAbort();
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  const cleanup = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  };

  return { signal: controller.signal, didTimeout: () => timedOut, cleanup };
}

async function parseErrorBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json().catch(() => undefined);
  }
  const text = await response.text().catch(() => "");
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

export function buildQueryString(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

/** Shared path builders for V2 learning-service endpoints. */
export const learningEndpoints = {
  studentLearningHome(params?: StudentLearningHomeParams): string {
    if (!params) return "/student/learning-home";
    return `/student/learning-home${buildQueryString({
      classId: params.classId,
      cycleId: params.cycleId,
      historyFrom: params.historyFrom,
      historyTo: params.historyTo,
    })}`;
  },
  tutorCockpit(): string {
    return "/tutor/cockpit";
  },
} as const;

export function createApiClient(config: ApiClientConfig): ApiClient {
  const defaultTimeout = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const idGen = config.generateRequestId ?? defaultRequestId;

  async function request<T>(endpoint: string, options: ApiRequestOptions = {}): Promise<T> {
    const fetchFn = config.fetchImpl ?? globalThis.fetch;
    const isBrowser = typeof window !== "undefined";
    const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = `${resolveBaseUrl(config.baseUrl)}${normalizedEndpoint}`;
    const method = (options.method ?? "GET").toUpperCase();
    const {
      timeoutMs = defaultTimeout,
      parseAs = "json",
      headers: requestHeaders,
      signal: callerSignal,
      ...rest
    } = options;

    const hasJsonContent =
      typeof options.body === "string" &&
      !new Headers(requestHeaders).has("Content-Type") &&
      (options.body.startsWith("{") || options.body.startsWith("["));
    const headers = mergeHeaders(config.headers, requestHeaders, hasJsonContent);
    const requestId = headers.get("X-Request-Id") ?? idGen();
    headers.set("X-Request-Id", requestId);

    const context: ApiRequestContext = { url, method, requestId };
    const { signal, didTimeout, cleanup } = combineSignals(callerSignal, timeoutMs);

    try {
      const response = await fetchFn(url, {
        ...rest,
        method,
        headers,
        signal,
        cache: rest.cache ?? config.cache ?? "no-store",
        credentials: rest.credentials ?? config.credentials ?? (isBrowser ? "same-origin" : undefined),
      });

      if (!response.ok) {
        const errorData = await parseErrorBody(response);
        const responseRequestId = response.headers.get("X-Request-Id") ?? requestId;
        const apiError = new ApiClientError({
          status: response.status,
          data: errorData,
          requestId: responseRequestId,
        });
        if (isUnauthorizedError(apiError)) {
          config.onUnauthorized?.(apiError, context);
        }
        config.onError?.(apiError, context);
        throw apiError;
      }

      if (parseAs === "void" || response.status === 204 || response.status === 205) {
        return undefined as T;
      }
      if (parseAs === "text") {
        return (await response.text()) as T;
      }
      const text = await response.text();
      if (!text) {
        return undefined as T;
      }
      return JSON.parse(text) as T;
    } catch (error) {
      if (error instanceof ApiClientError) {
        throw error;
      }

      if (didTimeout()) {
        const timeoutError = new ApiClientError({
          status: 408,
          code: "REQUEST_TIMEOUT",
          message: `Request timed out after ${timeoutMs}ms`,
          requestId,
          category: "timeout",
        });
        config.onNetworkError?.(timeoutError, context);
        config.onError?.(timeoutError, context);
        throw timeoutError;
      }

      // Preserve caller-initiated cancellations untouched.
      if (callerSignal?.aborted) {
        throw error;
      }

      config.onNetworkError?.(error, context);
      config.onError?.(error, context);
      throw error;
    } finally {
      cleanup();
    }
  }

  function withBody<T>(
    method: "POST" | "PUT" | "PATCH",
    endpoint: string,
    body?: unknown,
    options: Omit<ApiRequestOptions, "method" | "body"> = {},
  ): Promise<T> {
    const { payload, isJson } = serializeBody(body);
    const headers = new Headers(options.headers);
    if (isJson && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return request<T>(endpoint, {
      ...options,
      method,
      body: payload,
      headers,
    });
  }

  return {
    request,
    get: <T>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(endpoint, { ...options, method: "GET" }),
    post: <T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
      withBody<T>("POST", endpoint, body, options),
    put: <T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
      withBody<T>("PUT", endpoint, body, options),
    patch: <T>(endpoint: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
      withBody<T>("PATCH", endpoint, body, options),
    delete: <T>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(endpoint, { ...options, method: "DELETE" }),
  };
}

/**
 * Fetch a same-origin JSON endpoint with `cache: "no-store"` and throw an
 * {@link HttpError} on non-2xx responses (`status` drives 401 handling).
 */
export async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, { cache: "no-store", ...init });
  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    throw new HttpError(response.status, `HTTP ${response.status} ${input}`, body);
  }
  return (await response.json()) as T;
}
