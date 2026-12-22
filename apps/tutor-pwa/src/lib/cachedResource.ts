"use client";

/**
 * Tutor PWA stale-while-revalidate resource cache backed by `@tutor-advantage/api-client`.
 *
 * - One isolated store per app so components using the same `${tutorId}:<resource>` key
 *   share data, errors, and in-flight requests.
 * - Cached data renders immediately on revisit and revalidates in the background when older
 *   than `staleTime`.
 * - A 401 means the httpOnly `tutor_session` cookie is gone or expired: the error is stored
 *   on the entry and the unauthorized handler runs once (default: clear cache + redirect "/").
 * - Server-safety: `fetchResource` and `mutateResource` are strict no-ops when `window` is
 *   undefined.
 * - Account safety: AppShell clears the cache on logout / tutor switch, and keys MUST start
 *   with `${tutorId}:`.
 */

import {
  DEFAULT_STALE_TIME_MS,
  HttpError,
  createResourceCache,
  fetchJson,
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
  HttpError,
  fetchJson,
  type CachedResource,
  type CachedResourceOptions,
  type ClearResourceCacheOptions,
  type MutateOptions,
  type ResourceState,
  type ResourceUpdater,
};

const defaultUnauthorizedHandler: UnauthorizedHandler = () => {
  cache.clearResourceCache(undefined, { revalidate: false });
  if (typeof window !== "undefined" && window.location.pathname !== "/") {
    window.location.assign("/");
  }
};

const cache = createResourceCache({
  onUnauthorized: defaultUnauthorizedHandler,
});

/**
 * Replace what happens when a fetcher fails with 401 (tests, or a page that
 * wants to show a "session expired" sheet instead). Pass null to restore the
 * default (clear cache + redirect to "/"). The handler runs at most once until
 * {@link resetUnauthorizedState} or a later successful fetch.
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
