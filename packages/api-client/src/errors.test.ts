import { describe, expect, it } from "vitest";
import {
  ApiClientError,
  HttpError,
  classifyError,
  getErrorRequestId,
  isApiClientError,
  isUnauthorizedError,
} from "./errors.js";

describe("ApiClientError & classifyError", () => {
  it("parses message, code, requestId, and details from API error envelope", () => {
    const err = new ApiClientError({
      status: 409,
      data: {
        error: {
          code: "SEATS_FULL",
          message: "Class is full",
          requestId: "req-123",
          details: { remaining: 0 },
        },
      },
    });
    expect(isApiClientError(err)).toBe(true);
    expect(err.message).toBe("Class is full");
    expect(err.code).toBe("SEATS_FULL");
    expect(err.requestId).toBe("req-123");
    expect(err.details).toEqual({ remaining: 0 });
    expect(err.category).toBe("conflict");
    expect(getErrorRequestId(err)).toBe("req-123");
  });

  it("supports HttpError subclass compatibility", () => {
    const err = new HttpError(401, "Unauthorized", { error: { requestId: "req-401" } });
    expect(isApiClientError(err)).toBe(true);
    expect(isUnauthorizedError(err)).toBe(true);
    expect(err.category).toBe("unauthorized");
    expect(err.body).toEqual({ error: { requestId: "req-401" } });
    expect(getErrorRequestId(err)).toBe("req-401");

    const fallback = new HttpError(404);
    expect(fallback.message).toBe("HTTP 404");
    expect(fallback.body).toBeUndefined();
  });

  it.each([
    [0, "offline"],
    [400, "validation"],
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [408, "timeout"],
    [409, "conflict"],
    [422, "validation"],
    [429, "rate_limited"],
    [500, "server"],
    [503, "server"],
  ] as const)("classifies HTTP %i as %s", (status, expected) => {
    expect(classifyError(new ApiClientError({ status }), true)).toBe(expected);
  });

  it("classifies offline browser, timeout, and network TypeError deterministically", () => {
    expect(classifyError(new ApiClientError({ status: 500 }), false)).toBe("offline");
    expect(classifyError(Object.assign(new Error("aborted"), { name: "AbortError" }), true)).toBe("timeout");
    expect(classifyError(new TypeError("Failed to fetch"), true)).toBe("offline");
    expect(classifyError({ status: 404 }, true)).toBe("not_found");
    expect(classifyError(new Error("mystery"), true)).toBe("unknown");
  });

  it("extracts requestId from plain envelopes and returns undefined otherwise", () => {
    expect(getErrorRequestId({ data: { error: { requestId: "abc" } } })).toBe("abc");
    expect(getErrorRequestId({ body: { error: { requestId: "xyz" } } })).toBe("xyz");
    expect(getErrorRequestId(null)).toBeUndefined();
    expect(getErrorRequestId(new Error("plain"))).toBeUndefined();
  });
});
