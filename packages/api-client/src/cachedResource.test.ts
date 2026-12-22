// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  clearResourceCache,
  createResourceCache,
  createResourceStore,
  useCachedResource,
  type CachedResource,
  type CachedResourceOptions,
  type ResourceStore,
} from "./cachedResource.js";
import { ApiClientError } from "./errors.js";

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let container: HTMLDivElement;
let root: Root;

type HookProps<T> = {
  hookKey: string | null;
  fetcher: () => Promise<T>;
  options?: CachedResourceOptions & { store?: ResourceStore };
  results: CachedResource<T>[];
};

function HookProbe<T>({ hookKey, fetcher, options, results }: HookProps<T>) {
  results.push(useCachedResource(hookKey, fetcher, options));
  return null;
}

async function renderHook<T>(props: HookProps<T>, target: Root = root) {
  await act(async () => {
    target.render(React.createElement(HookProbe as (p: HookProps<T>) => null, props));
  });
}

const last = <T,>(results: CachedResource<T>[]) => results[results.length - 1]!;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  clearResourceCache(undefined, { revalidate: false });
  vi.useRealTimers();
});

describe("createResourceStore", () => {
  it("dedupes concurrent requests and keeps stable references for equal payloads", async () => {
    const store = createResourceStore();
    const request = deferred<{ items: number[] }>();
    const fetcher = vi.fn(() => request.promise);

    const p1 = store.fetchResource("u1:home", fetcher);
    const p2 = store.fetchResource("u1:home", fetcher);
    expect(store.getResourceState("u1:home").isValidating).toBe(true);
    request.resolve({ items: [1, 2] });
    await expect(Promise.all([p1, p2])).resolves.toEqual([{ items: [1, 2] }, { items: [1, 2] }]);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const first = store.peekResource("u1:home");
    await store.fetchResource("u1:home", async () => ({ items: [1, 2] }));
    expect(store.peekResource("u1:home")).toBe(first);
  });

  it("drops stale inflight results after invalidateResource or mutateResource", async () => {
    const store = createResourceStore();
    const stale = deferred<string>();
    const pending = store.fetchResource("u1:cockpit", () => stale.promise);

    store.invalidateResource("u1:cockpit");
    await store.fetchResource("u1:cockpit", async () => "fresh");
    stale.resolve("stale");
    await pending;
    expect(store.peekResource("u1:cockpit")).toBe("fresh");

    const slow = deferred<string>();
    const pending2 = store.fetchResource("u1:cockpit", () => slow.promise);
    store.mutateResource("u1:cockpit", "optimistic");
    slow.resolve("old-server");
    await pending2;
    expect(store.peekResource("u1:cockpit")).toBe("optimistic");
  });

  it("retries once via injected sessionRetry on 401 (student-liff pattern)", async () => {
    const sessionRetry = vi.fn(async () => true);
    const onUnauthorized = vi.fn();
    const store = createResourceStore({ sessionRetry, onUnauthorized });
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new ApiClientError({ status: 401 }))
      .mockResolvedValueOnce("recovered");

    await expect(store.fetchResource("u1:home", fetcher)).resolves.toBe("recovered");
    expect(sessionRetry).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("fires onUnauthorized once when 401 cannot be recovered (tutor/admin pattern)", async () => {
    vi.useFakeTimers();
    const onUnauthorized = vi.fn();
    const store = createResourceStore({ onUnauthorized });
    const unauth = new ApiClientError({ status: 401 });

    await store.fetchResource("u1:a", async () => { throw unauth; });
    await store.fetchResource("u1:b", async () => { throw unauth; });
    await vi.runAllTimersAsync();

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledWith(unauth);
    expect(store.getResourceState("u1:a").error).toBe(unauth);

    store.resetUnauthorizedState();
    await store.fetchResource("u1:c", async () => { throw unauth; });
    await vi.runAllTimersAsync();
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
  });

  it("keeps SSR strictly side-effect free when window is undefined", async () => {
    const store = createResourceStore();
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", { value: undefined, configurable: true });
    try {
      const fetcher = vi.fn(async () => "secret");
      await expect(store.fetchResource("u1:secret", fetcher)).resolves.toBeUndefined();
      store.mutateResource("u1:secret", "leak");
      expect(fetcher).not.toHaveBeenCalled();
      expect(store.peekResource("u1:secret")).toBeUndefined();
    } finally {
      Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true });
    }
  });
});

describe("useCachedResource", () => {
  it("serves cached data instantly on remount and revalidates after invalidation", async () => {
    const store = createResourceStore();
    let count = 0;
    const fetcher = vi.fn(async () => ++count);
    const results: CachedResource<number>[] = [];

    await renderHook({ hookKey: "u1:home", fetcher, options: { store }, results });
    expect(results[0]).toMatchObject({ data: undefined, isLoading: true });
    expect(last(results)).toMatchObject({ data: 1, isLoading: false, isValidating: false });

    await act(async () => store.invalidateResource("u1:"));
    expect(last(results).data).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("revalidates stale entries on visibilitychange when revalidateOnFocus is enabled", async () => {
    const store = createResourceStore();
    let count = 0;
    const fetcher = vi.fn(async () => ++count);
    const results: CachedResource<number>[] = [];

    await renderHook({
      hookKey: "u1:focus",
      fetcher,
      options: { store, staleTime: 10_000 },
      results,
    });
    expect(last(results).data).toBe(1);

    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 15_000);
    await act(async () => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(last(results).data).toBe(2);
  });
});

describe("createResourceCache", () => {
  it("isolates cache entries, handlers, and bound useCachedResource hooks per instance", async () => {
    vi.useFakeTimers();
    const onUnauthorizedA = vi.fn();
    const onUnauthorizedB = vi.fn();
    const cacheA = createResourceCache({ onUnauthorized: onUnauthorizedA });
    const cacheB = createResourceCache({ onUnauthorized: onUnauthorizedB });

    await cacheA.fetchResource("u1:profile", async () => "alice");
    expect(cacheA.peekResource("u1:profile")).toBe("alice");
    expect(cacheB.peekResource("u1:profile")).toBeUndefined();

    const unauth = new ApiClientError({ status: 401 });
    await cacheA.fetchResource("u1:fail", async () => { throw unauth; });
    await vi.runAllTimersAsync();
    expect(onUnauthorizedA).toHaveBeenCalledTimes(1);
    expect(onUnauthorizedB).not.toHaveBeenCalled();

    const resultsA: CachedResource<string>[] = [];
    const resultsB: CachedResource<string>[] = [];
    function BoundProbe({
      cache,
      hookKey,
      fetcher,
      results,
    }: {
      cache: ReturnType<typeof createResourceCache>;
      hookKey: string;
      fetcher: () => Promise<string>;
      results: CachedResource<string>[];
    }) {
      results.push(cache.useCachedResource(hookKey, fetcher));
      return null;
    }

    const otherContainer = document.createElement("div");
    const otherRoot = createRoot(otherContainer);
    await act(async () => {
      root.render(
        React.createElement(BoundProbe, {
          cache: cacheA,
          hookKey: "u1:profile",
          fetcher: async () => "should-not-overwrite-fresh",
          results: resultsA,
        }),
      );
      otherRoot.render(
        React.createElement(BoundProbe, {
          cache: cacheB,
          hookKey: "u1:profile",
          fetcher: async () => "bob",
          results: resultsB,
        }),
      );
    });
    expect(last(resultsA).data).toBe("alice");
    expect(last(resultsB).data).toBe("bob");
    await act(async () => otherRoot.unmount());
  });
});
