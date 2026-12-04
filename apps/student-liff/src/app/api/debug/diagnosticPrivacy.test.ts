import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { POST as recordFailure } from "./client-error/route";
import { POST as recordPolicy } from "./csp-report/route";

it("records useful route and directive data without login URL parameters or private media signatures", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const page = "https://student.example/classes?code=login-fixture#access_token=token-fixture";
  const request = (record: object) => new NextRequest("https://student.example/api/debug/report", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(record),
  });
  await recordFailure(request({ stage: "liff_init_error", status: 401, url: page,
    stack: "stack with " + page, message: "Bearer session-fixture", errorPayload: { idToken: "secret-fixture" },
    origin: "https://secret-fixture.example", kind: "auth", isInLine: true }));
  await recordPolicy(request({ "csp-report": { "document-uri": page, "effective-directive": "img-src",
    "blocked-uri": "https://storage.example/book.jpg?signature=media-fixture" } }));
  expect(log.mock.calls[0][1]).toMatchObject({ stage: "liff_init_error", level: "error", section: "classes", status: 401, kind: "auth", isInLine: true });
  expect(log.mock.calls[1][1]).toEqual({ directive: "img-src", blockedOrigin: "https://storage.example" });
  expect(JSON.stringify(log.mock.calls)).not.toContain("fixture");
  expect(JSON.stringify(log.mock.calls)).not.toContain("Bearer");
});
