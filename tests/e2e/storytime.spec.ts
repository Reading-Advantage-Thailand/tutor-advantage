import { expect, test } from "@playwright/test";

test.describe("storytime E2E smoke & security headers", () => {
  test("GET /api/health returns 200 ok JSON with no-store Cache-Control", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"] ?? "").toContain("no-store");

    const body = (await response.json()) as { status: string; service: string };
    expect(body).toEqual({ status: "ok", service: "storytime" });
  });

  test("unauthenticated /:locale/tutor/... routes reject access cleanly with strict security headers", async ({
    request,
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    for (const tutorPath of ["/th/tutor/st/2/1", "/en/tutor/teacher/2/1"]) {
      const response = await request.get(tutorPath);
      expect(response.status(), `status for ${tutorPath}`).toBe(404);

      const headers = response.headers();
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["referrer-policy"]).toBe("no-referrer");

      const cacheControl = headers["cache-control"] ?? "";
      expect(cacheControl).toContain("private");
      expect(cacheControl).toContain("no-store");

      const csp = headers["content-security-policy"] ?? "";
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("base-uri 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("form-action 'none'");
    }

    // Browser navigation to unauthenticated tutor route also enforces 404 + headers cleanly
    const navResponse = await page.goto("/th/tutor/st/2/1", { waitUntil: "domcontentloaded" });
    expect(navResponse).not.toBeNull();
    expect(navResponse!.status()).toBe(404);
    expect(navResponse!.headers()["x-frame-options"]).toBe("DENY");
    expect(navResponse!.headers()["content-security-policy"] ?? "").toContain("frame-ancestors 'none'");
    expect(pageErrors).toEqual([]);
  });

  test("POST /api/tutor/launch rejects untrusted origins with 403 and no grant cookie", async ({
    request,
  }) => {
    const response = await request.post("/api/tutor/launch", {
      headers: {
        origin: "https://untrusted.example.invalid",
        "content-type": "application/x-www-form-urlencoded",
      },
      data: "code=invalid-launch-code",
    });

    expect(response.status()).toBe(403);
    const headers = response.headers();
    expect(headers["cache-control"] ?? "").toContain("private");
    expect(headers["cache-control"] ?? "").toContain("no-store");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["set-cookie"]).toBeUndefined();
  });
});
