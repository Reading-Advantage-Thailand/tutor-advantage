"use client";

/**
 * Shared stale-while-revalidate resource store and React hook unifying
 * student-liff, tutor-pwa, and admin-console cachedResource implementations.
 *
 * - Zero @line/liff or Next.js router dependencies: apps inject auth retry or
 *   unauthorized redirect behavior via configureResourceCache() or
 *   setUnauthorizedHandler().
 * - Server-safety invariant: fetchResource and mutateResource are strict no-ops
 *   when `typeof window === "undefined"`, preventing cross-account SSR leakage.
 * - Account-safety key convention: `${userId}:<resource>[:<params>]`.
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { isUnauthorizedError } from "./errors.js";

/** Default freshness window before a cached entry is revalidated on mount/focus. */
export const DEFAULT_STALE_TIME_MS = 30_000;

/** Upper bound on cached keys; least-recently-updated unobserved entries are evicted. */
const DEFAULT_MAX_ENTRIES = 150;

/** Immutable snapshot of one cache entry. */
export interface ResourceState<T> {
  data: T | undefined;
  error: unknown;
  /** Epoch ms of the last successful fetch/mutate; 0 = never, or invalidated. */
  updatedAt: number;
  /** A request for this key is in flight. */
  isValidating: boolean;
}

export interface CachedResourceOptions {
  /** When false the hook never fetches (still returns cached data for non-null key). Default true. */
  enabled?: boolean;
  /** Milliseconds cached data counts as fresh (no revalidation on mount/focus). Default 30 000. */
  staleTime?: number;
  /** Revalidate stale data when the tab becomes visible again. Default true. */
  revalidateOnFocus?: boolean;
  /** While a new key has no data yet, keep returning the previous key's data. Default false. */
  keepPreviousData?: boolean;
}

export interface MutateOptions {
  /** Refetch from the server after applying the local change. Default false. */
  revalidate?: boolean;
}

export type ResourceUpdater<T> = T | ((current: T | undefined) => T);

export interface CachedResource<T> {
  data: T | undefined;
  error: unknown;
  /** True only while there is no data to show yet. False when idle/disabled or on error. */
  isLoading: boolean;
  /** A request is in flight (initial load, background revalidation or refetch). */
  isValidating: boolean;
  /** `data` belongs to the previous key (keepPreviousData). */
  isPreviousData: boolean;
  /** Fetch now (deduped with an in-flight request). Never rejects: resolves undefined on error. */
  refetch: () => Promise<T | undefined>;
  /** Replace the cached data locally (optimistic update), optionally revalidating. */
  mutate: (next: ResourceUpdater<T>, options?: MutateOptions) => void;
}

export interface ClearResourceCacheOptions {
  /** Refetch entries that are still on screen. Default true; pass false right before leaving (logout). */
  revalidate?: boolean;
}

export type KeyMatcher = string | ((key: string) => boolean);
export type UnauthorizedHandler = (error: unknown) => void;
/** Returns true if a session was recovered and the fetcher should be retried once. */
export type SessionRetryHandler = (error: unknown) => Promise<boolean>;

export interface ResourceStoreConfig {
  /** Upper bound on cached keys before evicting oldest unobserved entries. Default 150. */
  maxEntries?: number;
  /** Optional 401 session-recovery hook (e.g. student-liff waitForSession). */
  sessionRetry?: SessionRetryHandler | null;
  /** Optional 401 notification hook (runs at most once until reset or success). */
  onUnauthorized?: UnauthorizedHandler | null;
}

type Listener = () => void;

interface KeyRecord {
  state: ResourceState<unknown>;
  generation: number;
  inflight: Promise<unknown> | null;
  listeners: Set<Listener>;
  revalidators: Set<() => void>;
}

const EMPTY_STATE: ResourceState<never> = Object.freeze({
  data: undefined,
  error: undefined,
  updatedAt: 0,
  isValidating: false,
});

function matches(matcher: KeyMatcher | undefined, key: string): boolean {
  if (matcher === undefined) return true;
  return typeof matcher === "function" ? matcher(key) : key.startsWith(matcher);
}

/** Structural equality for JSON-like API data so unchanged refetches keep the same reference. */
function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const protoA = Object.getPrototypeOf(a);
  if (protoA !== Object.prototype && protoA !== null) return false;
  if (Object.getPrototypeOf(b) !== protoA) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!isDeepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

function isFresh(state: ResourceState<unknown>, staleTime: number): boolean {
  return state.updatedAt > 0 && Date.now() - state.updatedAt < staleTime;
}

export interface ResourceStore {
  configure(config: Partial<ResourceStoreConfig>): void;
  setUnauthorizedHandler(handler: UnauthorizedHandler | null): void;
  resetUnauthorizedState(): void;
  getResourceState<T>(key: string): ResourceState<T>;
  peekResource<T>(key: string): T | undefined;
  subscribeResource(key: string, listener: Listener): () => void;
  fetchResource<T>(key: string, fetcher: () => Promise<T>): Promise<T | undefined>;
  prefetchResource<T>(key: string, fetcher: () => Promise<T>, staleTime?: number): Promise<T | undefined>;
  mutateResource<T>(key: string, next: ResourceUpdater<T>): void;
  invalidateResource(keyOrPrefix: KeyMatcher): void;
  clearResourceCache(prefix?: KeyMatcher, options?: ClearResourceCacheOptions): void;
  registerRevalidator(key: string, revalidate: () => void): () => void;
}

export function createResourceStore(initialConfig: ResourceStoreConfig = {}): ResourceStore {
  const records = new Map<string, KeyRecord>();
  let maxEntries = initialConfig.maxEntries ?? DEFAULT_MAX_ENTRIES;
  let sessionRetry: SessionRetryHandler | null = initialConfig.sessionRetry ?? null;
  let unauthorizedHandler: UnauthorizedHandler | null = initialConfig.onUnauthorized ?? null;
  let unauthorizedNotified = false;

  function getRecord(key: string): KeyRecord {
    let record = records.get(key);
    if (!record) {
      record = {
        state: EMPTY_STATE,
        generation: 0,
        inflight: null,
        listeners: new Set(),
        revalidators: new Set(),
      };
      records.set(key, record);
    }
    return record;
  }

  function setState(key: string, record: KeyRecord, next: ResourceState<unknown>) {
    if (records.get(key) !== record) return;
    record.state = next;
    record.listeners.forEach((listener) => listener());
  }

  function pruneRecord(key: string, record: KeyRecord) {
    if (
      record.listeners.size === 0 &&
      record.revalidators.size === 0 &&
      record.inflight === null &&
      record.state === EMPTY_STATE &&
      records.get(key) === record
    ) {
      records.delete(key);
    }
  }

  function evictIfNeeded() {
    if (records.size <= maxEntries) return;
    const evictable = Array.from(records.entries())
      .filter(
        ([, record]) =>
          record.listeners.size === 0 && record.revalidators.size === 0 && record.inflight === null,
      )
      .sort(([, a], [, b]) => a.state.updatedAt - b.state.updatedAt);
    for (const [key] of evictable) {
      if (records.size <= maxEntries) break;
      records.delete(key);
    }
  }

  function notifyUnauthorized(error: unknown) {
    if (!unauthorizedHandler || unauthorizedNotified) return;
    unauthorizedNotified = true;
    const handler = unauthorizedHandler;
    // Let the failing request settle first so the entry stores the error.
    setTimeout(() => handler(error), 0);
  }

  async function runWithSessionHandling<T>(fetcher: () => Promise<T>): Promise<T> {
    try {
      const value = await fetcher();
      unauthorizedNotified = false;
      return value;
    } catch (error) {
      if (!isUnauthorizedError(error)) throw error;
      if (sessionRetry) {
        const recovered = await sessionRetry(error);
        if (recovered) {
          const value = await fetcher();
          unauthorizedNotified = false;
          return value;
        }
      }
      notifyUnauthorized(error);
      throw error;
    }
  }

  function getResourceState<T>(key: string): ResourceState<T> {
    return (records.get(key)?.state ?? EMPTY_STATE) as ResourceState<T>;
  }

  function peekResource<T>(key: string): T | undefined {
    return getResourceState<T>(key).data;
  }

  function subscribeResource(key: string, listener: Listener): () => void {
    const record = getRecord(key);
    record.listeners.add(listener);
    return () => {
      record.listeners.delete(listener);
      pruneRecord(key, record);
    };
  }

  function registerRevalidator(key: string, revalidate: () => void): () => void {
    const record = getRecord(key);
    record.revalidators.add(revalidate);
    return () => {
      record.revalidators.delete(revalidate);
      pruneRecord(key, record);
    };
  }

  function revalidateMounted(record: KeyRecord) {
    const first = record.revalidators.values().next();
    if (!first.done) first.value();
  }

  function fetchResource<T>(key: string, fetcher: () => Promise<T>): Promise<T | undefined> {
    if (typeof window === "undefined") return Promise.resolve(undefined);

    const record = getRecord(key);
    if (record.inflight) {
      return (record.inflight as Promise<T>).then(
        (value) => value,
        () => undefined,
      );
    }

    const generation = record.generation;
    setState(key, record, { ...record.state, isValidating: true });

    const request = runWithSessionHandling(fetcher);
    record.inflight = request;

    const settle = (apply: () => void) => {
      if (record.inflight === request) record.inflight = null;
      if (record.generation !== generation || records.get(key) !== record) {
        pruneRecord(key, record);
        return;
      }
      apply();
      evictIfNeeded();
    };

    return request.then(
      (value) => {
        settle(() => {
          const previous = record.state.data;
          const data = previous !== undefined && isDeepEqual(previous, value) ? previous : value;
          setState(key, record, { data, error: undefined, updatedAt: Date.now(), isValidating: false });
        });
        return value;
      },
      (error: unknown) => {
        settle(() => {
          setState(key, record, { ...record.state, error, isValidating: false });
        });
        return undefined;
      },
    );
  }

  function prefetchResource<T>(
    key: string,
    fetcher: () => Promise<T>,
    staleTime: number = DEFAULT_STALE_TIME_MS,
  ): Promise<T | undefined> {
    const state = getResourceState<T>(key);
    if (state.updatedAt > 0 && Date.now() - state.updatedAt < staleTime) {
      return Promise.resolve(state.data);
    }
    return fetchResource(key, fetcher);
  }

  function mutateResource<T>(key: string, next: ResourceUpdater<T>): void {
    if (typeof window === "undefined") return;
    const record = getRecord(key);
    const current = record.state.data as T | undefined;
    const data = typeof next === "function" ? (next as (current: T | undefined) => T)(current) : next;
    record.generation += 1;
    record.inflight = null;
    setState(key, record, { data, error: undefined, updatedAt: Date.now(), isValidating: false });
  }

  function invalidateResource(keyOrPrefix: KeyMatcher): void {
    const affected: KeyRecord[] = [];
    records.forEach((record, key) => {
      if (!matches(keyOrPrefix, key)) return;
      record.generation += 1;
      record.inflight = null;
      affected.push(record);
      setState(key, record, { ...record.state, updatedAt: 0, isValidating: false });
    });
    affected.forEach(revalidateMounted);
  }

  function clearResourceCache(
    prefix?: KeyMatcher,
    { revalidate = true }: ClearResourceCacheOptions = {},
  ): void {
    const affected: KeyRecord[] = [];
    Array.from(records.entries()).forEach(([key, record]) => {
      if (!matches(prefix, key)) return;
      record.generation += 1;
      record.inflight = null;
      setState(key, record, EMPTY_STATE);
      if (record.listeners.size === 0 && record.revalidators.size === 0) {
        records.delete(key);
      } else {
        affected.push(record);
      }
    });
    if (revalidate) affected.forEach(revalidateMounted);
  }

  return {
    configure(config: Partial<ResourceStoreConfig>) {
      if (config.maxEntries !== undefined) maxEntries = config.maxEntries;
      if ("sessionRetry" in config) sessionRetry = config.sessionRetry ?? null;
      if ("onUnauthorized" in config) {
        unauthorizedHandler = config.onUnauthorized ?? null;
        unauthorizedNotified = false;
      }
    },
    setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
      unauthorizedHandler = handler;
      unauthorizedNotified = false;
    },
    resetUnauthorizedState() {
      unauthorizedNotified = false;
    },
    getResourceState,
    peekResource,
    subscribeResource,
    fetchResource,
    prefetchResource,
    mutateResource,
    invalidateResource,
    clearResourceCache,
    registerRevalidator,
  };
}

const defaultStore = createResourceStore();

export const configureResourceCache = defaultStore.configure;
export const setUnauthorizedHandler = defaultStore.setUnauthorizedHandler;
export const resetUnauthorizedState = defaultStore.resetUnauthorizedState;
export const getResourceState = defaultStore.getResourceState;
export const peekResource = defaultStore.peekResource;
export const subscribeResource = defaultStore.subscribeResource;
export const fetchResource = defaultStore.fetchResource;
export const prefetchResource = defaultStore.prefetchResource;
export const mutateResource = defaultStore.mutateResource;
export const invalidateResource = defaultStore.invalidateResource;
export const clearResourceCache = defaultStore.clearResourceCache;

const noopUnsubscribe = () => {};
const getEmptySnapshot = () => EMPTY_STATE;

/**
 * Stale-while-revalidate React hook backed by the shared default store
 * (or an explicit custom store for isolated tests).
 */
export function useCachedResource<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: CachedResourceOptions & { store?: ResourceStore } = {},
): CachedResource<T> {
  const {
    enabled = true,
    staleTime = DEFAULT_STALE_TIME_MS,
    revalidateOnFocus = true,
    keepPreviousData = false,
    store = defaultStore,
  } = options;
  const active = key !== null && enabled;

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const subscribe = useCallback(
    (onChange: Listener) => (key === null ? noopUnsubscribe : store.subscribeResource(key, onChange)),
    [key, store],
  );
  const getSnapshot = useCallback(
    () => (key === null ? EMPTY_STATE : store.getResourceState<T>(key)),
    [key, store],
  );
  const state = useSyncExternalStore(subscribe, getSnapshot, getEmptySnapshot) as ResourceState<T>;

  useEffect(() => {
    if (!active || key === null) return;
    const revalidate = () => {
      void store.fetchResource(key, () => fetcherRef.current());
    };
    const unregister = store.registerRevalidator(key, revalidate);
    if (!isFresh(store.getResourceState(key), staleTime)) revalidate();
    return unregister;
  }, [active, key, staleTime, store]);

  useEffect(() => {
    if (!active || key === null || !revalidateOnFocus) return;
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (!isFresh(store.getResourceState(key), staleTime)) {
        void store.fetchResource(key, () => fetcherRef.current());
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [active, key, revalidateOnFocus, staleTime, store]);

  const previousRef = useRef<{ key: string; data: T } | null>(null);
  useEffect(() => {
    if (key !== null && state.data !== undefined) {
      previousRef.current = { key, data: state.data };
    }
  }, [key, state.data]);

  const previous = previousRef.current;
  const isPreviousData =
    keepPreviousData &&
    key !== null &&
    state.data === undefined &&
    previous !== null &&
    previous.key !== key;
  const data = isPreviousData && previous ? previous.data : state.data;

  const refetch = useCallback(
    () => (key === null ? Promise.resolve(undefined) : store.fetchResource(key, () => fetcherRef.current())),
    [key, store],
  );

  const mutate = useCallback(
    (next: ResourceUpdater<T>, mutateOptions?: MutateOptions) => {
      if (key === null) return;
      store.mutateResource(key, next);
      if (mutateOptions?.revalidate) void store.fetchResource(key, () => fetcherRef.current());
    },
    [key, store],
  );

  const isLoading = active && data === undefined && state.error === undefined;

  return useMemo(
    () => ({
      data,
      error: state.error,
      isLoading,
      isValidating: state.isValidating,
      isPreviousData,
      refetch,
      mutate,
    }),
    [data, state.error, isLoading, state.isValidating, isPreviousData, refetch, mutate],
  );
}

export interface ResourceCache {
  store: ResourceStore;
  configure: ResourceStore["configure"];
  setUnauthorizedHandler: ResourceStore["setUnauthorizedHandler"];
  resetUnauthorizedState: ResourceStore["resetUnauthorizedState"];
  getResourceState: ResourceStore["getResourceState"];
  peekResource: ResourceStore["peekResource"];
  subscribeResource: ResourceStore["subscribeResource"];
  fetchResource: ResourceStore["fetchResource"];
  prefetchResource: ResourceStore["prefetchResource"];
  mutateResource: ResourceStore["mutateResource"];
  invalidateResource: ResourceStore["invalidateResource"];
  clearResourceCache: ResourceStore["clearResourceCache"];
  useCachedResource<T>(
    key: string | null,
    fetcher: () => Promise<T>,
    options?: CachedResourceOptions,
  ): CachedResource<T>;
}

/**
 * Create an isolated SWR resource store paired with a bound `useCachedResource` hook.
 * Each web app creates one module-level instance so stores and 401/session handlers
 * never leak across apps or test suites.
 */
export function createResourceCache(initialConfig: ResourceStoreConfig = {}): ResourceCache {
  const store = createResourceStore(initialConfig);

  function useBoundCachedResource<T>(
    key: string | null,
    fetcher: () => Promise<T>,
    options?: CachedResourceOptions,
  ): CachedResource<T> {
    return useCachedResource(key, fetcher, { ...options, store });
  }

  return {
    store,
    configure: store.configure,
    setUnauthorizedHandler: store.setUnauthorizedHandler,
    resetUnauthorizedState: store.resetUnauthorizedState,
    getResourceState: store.getResourceState,
    peekResource: store.peekResource,
    subscribeResource: store.subscribeResource,
    fetchResource: store.fetchResource,
    prefetchResource: store.prefetchResource,
    mutateResource: store.mutateResource,
    invalidateResource: store.invalidateResource,
    clearResourceCache: store.clearResourceCache,
    useCachedResource: useBoundCachedResource,
  };
}
