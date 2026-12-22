import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, HttpError } from "./errors.js";
import { buildQueryString, createApiClient, fetchJson, learningEndpoints } from "./fetch.js";

describe("createApiClient", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("propagates X-Request-Id, JSON headers, no-store cache, and parses responses", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Request-Id": "srv-req-1" },
      }),
    );

    const client = createApiClient({
      baseUrl: "http://example.test/v1/",
      fetchImpl,
      generateRequestId: () => "gen-req-1",
      headers: () => ({ Authorization: "Bearer tok" }),
    });

    const res = await client.post<{ ok: boolean }>("/classes", { title: "Demo" });
    expect(res).toEqual({ ok: true });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("http://example.test/v1/classes");
    expect(init?.method).toBe("POST");
    expect(init?.cache).toBe("no-store");
    expect(init?.body).toBe(JSON.stringify({ title: "Demo" }));
    const headers = new Headers(init?.headers);
    expect(headers.get("X-Request-Id")).toBe("gen-req-1");
    expect(headers.get("Authorization")).toBe("Bearer tok");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("preserves caller X-Request-Id and handles 204 No Content", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 204 }),
    );
    const client = createApiClient({ baseUrl: "/api/learning", fetchImpl });

    const result = await client.delete<void>("/classes/1", {
      headers: { "X-Request-Id": "custom-id" },
    });
    expect(result).toBeUndefined();
    expect(new Headers(fetchImpl.mock.calls[0]![1]?.headers).get("X-Request-Id")).toBe("custom-id");
  });

  it("triggers onUnauthorized and captures server X-Request-Id on HTTP 401", async () => {
    const onUnauthorized = vi.fn();
    const onError = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }),
        {
          status: 401,
          headers: { "Content-Type": "application/json", "X-Request-Id": "srv-401" },
        },
      ),
    );
    const client = createApiClient({
      baseUrl: "/api/learning",
      fetchImpl,
      onUnauthorized,
      onError,
    });

    await expect(client.get(learningEndpoints.tutorCockpit())).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
      requestId: "srv-401",
      category: "unauthorized",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("aborts with timeout ApiClientError (408) when timeoutMs elapses", async () => {
    vi.useFakeTimers();
    const onNetworkError = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const client = createApiClient({
      baseUrl: "/api/learning",
      fetchImpl,
      timeoutMs: 100,
      onNetworkError,
    });

    const promise = client.get("/student/learning-home");
    const caught = promise.catch((err) => err);
    await vi.advanceTimersByTimeAsync(120);
    const err = await caught;

    expect(err).toBeInstanceOf(ApiClientError);
    expect((err as ApiClientError).status).toBe(408);
    expect((err as ApiClientError).category).toBe("timeout");
    expect(onNetworkError).toHaveBeenCalledTimes(1);
  });

  it("rethrows caller-initiated abort without marking it as network error", async () => {
    const onNetworkError = vi.fn();
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("User cancelled", "AbortError"));
        });
      });
    });
    const client = createApiClient({ baseUrl: "/api/learning", fetchImpl, onNetworkError });

    const promise = client.get("/student/learning-home", { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(onNetworkError).not.toHaveBeenCalled();
  });

  it("builds clean query strings and learning endpoints", () => {
    expect(buildQueryString({ a: "1", b: undefined, c: null, d: "", e: 2 })).toBe("?a=1&e=2");
    expect(learningEndpoints.studentLearningHome()).toBe("/student/learning-home");
    expect(
      learningEndpoints.studentLearningHome({
        classId: "class-1",
        cycleId: "cycle-2",
        historyFrom: "2026-12-01T00:00:00.000Z",
      }),
    ).toBe("/student/learning-home?classId=class-1&cycleId=cycle-2&historyFrom=2026-12-01T00%3A00%3A00.000Z");
    expect(learningEndpoints.tutorCockpit()).toBe("/tutor/cockpit");
  });
});

describe("fetchJson", () => {
  it("returns parsed JSON with cache no-store and throws HttpError with status and body on failure", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: 1 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "x" }), { status: 401 }))
      .mockResolvedValueOnce(new Response("plain text error", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await expect(fetchJson("/api/a")).resolves.toEqual({ ok: 1 });
      expect(fetchMock).toHaveBeenCalledWith("/api/a", { cache: "no-store" });

      const err401 = await fetchJson("/api/b").catch((e: unknown) => e);
      expect(err401).toBeInstanceOf(HttpError);
      expect((err401 as HttpError).status).toBe(401);
      expect((err401 as HttpError).body).toEqual({ error: "x" });

      const err502 = await fetchJson("/api/c").catch((e: unknown) => e);
      expect(err502).toBeInstanceOf(HttpError);
      expect((err502 as HttpError).status).toBe(502);
      expect((err502 as HttpError).body).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
