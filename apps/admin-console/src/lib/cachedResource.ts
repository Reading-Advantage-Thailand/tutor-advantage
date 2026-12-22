"use client";

/**
 * Admin Console stale-while-revalidate resource cache backed by `@tutor-advantage/api-client`.
 *
 * - Keys MUST start with the signed-in admin's user id (`useAdminSession().userId`),
 *   e.g. `${userId}:settlements:list:${query}`.
 * - A 401 clears the cache and admin cookies via `/api/auth/logout`, then redirects to
 *   `/login` (preserving `?next=...`).
 * - Server-safety: `fetchResource` and `mutateResource` are strict no-ops when `window` is
 *   undefined.
 * - Keeps a lightweight `HttpError` base class compatible with `ApiError` in `@/lib/api`.
 */

import {
  DEFAULT_STALE_TIME_MS,
  createResourceCache,
  type CachedResource,
  type CachedResourceOptions,
  type ClearResourceCacheOptions,
  type MutateOptions,
  type ResourceState,
  type ResourceUpdater,
  type UnauthorizedHandler,
} from "@tutor-advantage/api-client";

export {
  DEFAULT_STALE_TIME_MS,
  type CachedResource,
  type CachedResourceOptions,
  type ClearResourceCacheOptions,
  type MutateOptions,
  type ResourceState,
  type ResourceUpdater,
};

/** Error thrown by {@link fetchJson} for non-2xx responses (`status` drives 401 handling). */
export class HttpError extends Error {
  constructor(
    public status: number,
    message?: string,
    public body?: unknown,
  ) {
    super(message ?? `HTTP ${status}`);
    this.name = "HttpError";
  }
}

/**
 * GET (or other method) a same-origin JSON route handler and throw an
 * {@link HttpError} on non-2xx. Use it inside `useCachedResource` fetchers.
 * Never call backend services directly from the browser; go through
 * `src/app/api/**` routes that read the httpOnly session cookie.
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

const defaultUnauthorizedHandler: UnauthorizedHandler = () => {
  cache.clearResourceCache(undefined, { revalidate: false });
  if (typeof window === "undefined" || window.location.pathname === "/login") return;
  const next = window.location.pathname + window.location.search;
  void fetch("/api/auth/logout", { method: "POST" })
    .catch(() => undefined)
    .finally(() => {
      window.location.assign(next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login");
    });
};

const cache = createResourceCache({
  onUnauthorized: defaultUnauthorizedHandler,
});

/**
 * Replace what happens when a fetcher fails with 401 (tests, or a page that
 * wants to show a "session expired" sheet instead). Pass null to restore the
 * default (clear cache + logout + redirect to "/login"). The handler runs at
 * most once until {@link resetUnauthorizedState} or a later successful fetch.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  cache.setUnauthorizedHandler(handler ?? defaultUnauthorizedHandler);
}

export const {
  resetUnauthorizedState,
  getResourceState,
  peekResource,
  subscribeResource,
  fetchResource,
  prefetchResource,
  mutateResource,
  invalidateResource,
  clearResourceCache,
  useCachedResource,
} = cache;
