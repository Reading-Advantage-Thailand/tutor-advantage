"use client";

/**
 * Student LIFF stale-while-revalidate resource cache backed by `@tutor-advantage/api-client`.
 *
 * - One isolated store per app so components using the same `${profile.userId}:<resource>`
 *   key share data, errors, and in-flight requests.
 * - Cached data renders immediately on revisit and revalidates in the background when older
 *   than `staleTime`.
 * - A 401 waits for the student session (LiffProvider's exchange) and retries once.
 * - Server-safety: `fetchResource` and `mutateResource` are strict no-ops when `window` is
 *   undefined.
 * - Account safety: LiffProvider clears the cache on logout and whenever a new session is
 *   created, and keys start with `${profile.userId}:`.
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
} from "@tutor-advantage/api-client";
import { isSessionConfirmed, resetSessionProbe, waitForSession } from "./cookieUtils";

export {
  DEFAULT_STALE_TIME_MS,
  type CachedResource,
  type CachedResourceOptions,
  type ClearResourceCacheOptions,
  type MutateOptions,
  type ResourceState,
  type ResourceUpdater,
};

const cache = createResourceCache({
  sessionRetry: async () => {
    // The confirmed-session memo was wrong (or the exchange is still running):
    // ask the server again. Concurrent 401s share one probe.
    if (isSessionConfirmed()) resetSessionProbe();
    return waitForSession(8, 400);
  },
});

export const {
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
