import { expect, test, type Page } from "@playwright/test";
import {
  authenticateAdminContext,
  buildMockAdminOverview,
  buildMockAdminSearchResponse,
} from "./helpers/adminAuth";

function trackPageErrors(page: Page, ignoreUrlPattern?: RegExp) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const locationUrl = msg.location()?.url ?? "";
    if (ignoreUrlPattern && (ignoreUrlPattern.test(locationUrl) || ignoreUrlPattern.test(text))) {
      return;
    }
    consoleErrors.push(text);
  });

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  return { consoleErrors, pageErrors };
}

test.describe("admin-console E2E smoke", () => {
  test("renders 30-day Daily Payments Chart in Light & Dark modes with interactive readout and zero overflow", async ({
    context,
    page,
    baseURL,
  }) => {
    expect(baseURL).toBeTruthy();
    const { consoleErrors, pageErrors } = trackPageErrors(page);

    await authenticateAdminContext(context, baseURL!, "ADMIN");
    await page.route("**/api/proxy/v1/admin/overview*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminOverview()),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Overview heading & 30-day Daily Payments Chart render cleanly
    await expect(page.getByRole("heading", { name: "ยอดชำระสำเร็จรายวัน 30 วัน" })).toBeVisible();
    const slider = page.getByRole("slider", { name: /แผนภูมิแท่งยอดชำระสำเร็จรายวัน/ });
    const tooltip = page.getByTestId("daily-payments-tooltip");

    await expect(slider).toBeVisible();
    await expect(slider).toHaveAttribute("aria-valuenow", "30");
    await expect(tooltip).toContainText("5,400.00");

    // Interactive day readout: click Previous Day button
    await page.getByRole("button", { name: "ดูยอดชำระวันก่อนหน้า" }).click();
    await expect(slider).toHaveAttribute("aria-valuenow", "29");
    await expect(tooltip).toContainText("3,250.00");

    // Interactive day readout: keyboard ArrowLeft on slider
    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuenow", "28");
    await expect(tooltip).toContainText("1,500.00");

    // Light <-> Dark mode toggle works cleanly without breaking the chart
    const themeToggle = page.getByRole("button", { name: /สลับเป็นธีมมืด|สลับเป็นธีมสว่าง/ }).first();
    const initialDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    await themeToggle.click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
      .toBe(!initialDark);
    await expect(slider).toBeVisible();

    await themeToggle.click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
      .toBe(initialDark);

    // Zero horizontal overflow at desktop 1440x900
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBeLessThanOrEqual(0);

    // Zero horizontal overflow at mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("heading", { name: "ยอดชำระสำเร็จรายวัน 30 วัน" })).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBeLessThanOrEqual(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Cmd+K live global search displays all 5 entity categories for ADMIN", async ({
    context,
    page,
    baseURL,
  }) => {
    expect(baseURL).toBeTruthy();
    const { consoleErrors, pageErrors } = trackPageErrors(page);

    await authenticateAdminContext(context, baseURL!, "ADMIN");
    await page.route("**/api/proxy/v1/admin/overview*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminOverview()),
      });
    });
    await page.route("**/api/proxy/v1/admin/search*", async (route) => {
      const url = new URL(route.request().url());
      const q = url.searchParams.get("q") ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminSearchResponse(q, "ADMIN")),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "ภาพรวม" })).toBeVisible();

    await page.getByRole("button", { name: /เปิดหน้าต่างค้นหาด่วน/ }).click();
    const dialog = page.getByRole("dialog", { name: "ค้นหาด่วน" });
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByPlaceholder(
      "ค้นหาหน้า ทางลัด ผู้ใช้ คลาส คำร้อง รอบจ่าย หรือรหัสชำระเงิน…",
    );
    await expect(searchInput).toBeVisible();

    const searchResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/proxy/v1/admin/search") && res.status() === 200,
    );
    await searchInput.fill("e2e");
    await searchResponsePromise;

    // All 5 entity categories rendered for ADMIN
    await expect(dialog.getByText("รายการชำระเงิน", { exact: true })).toBeVisible();
    await expect(dialog.getByText("รอบจ่ายเงินครู", { exact: true })).toBeVisible();
    await expect(dialog.getByText("ผู้ใช้งาน", { exact: true })).toBeVisible();
    await expect(dialog.getByText("คลาสเรียน", { exact: true })).toBeVisible();
    await expect(dialog.getByText("คำร้องจากผู้ใช้", { exact: true })).toBeVisible();

    await expect(dialog.getByRole("option", { name: /chrg_test_e2e_9911/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /ครูสมชาย ทดสอบ/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /Primary Origins 2 · E2E Smoke/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /#4042/ })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Cmd+K double-gates FINANCE_CHECKER to finance-only categories", async ({
    context,
    page,
    baseURL,
  }) => {
    expect(baseURL).toBeTruthy();
    const { consoleErrors, pageErrors } = trackPageErrors(page);

    await authenticateAdminContext(context, baseURL!, "FINANCE_CHECKER");
    await page.route("**/api/proxy/v1/admin/overview*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminOverview()),
      });
    });
    await page.route("**/api/proxy/v1/admin/search*", async (route) => {
      const url = new URL(route.request().url());
      const q = url.searchParams.get("q") ?? "";
      // Mock intentionally includes admin-only entities to assert client double-gating strips them.
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminSearchResponse(q, "FINANCE_CHECKER")),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "ภาพรวม" })).toBeVisible();

    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "ค้นหาด่วน" });
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByPlaceholder("ค้นหาหน้า ทางลัด รอบจ่าย หรือรหัสชำระเงิน…");
    await expect(searchInput).toBeVisible();

    const searchResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/proxy/v1/admin/search") && res.status() === 200,
    );
    await searchInput.fill("e2e");
    await searchResponsePromise;

    // Finance-only hits visible
    await expect(dialog.getByText("รายการชำระเงิน", { exact: true })).toBeVisible();
    await expect(dialog.getByText("รอบจ่ายเงินครู", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /chrg_test_e2e_9911/ })).toBeVisible();

    // Admin-only hits strictly stripped
    await expect(dialog.getByRole("option", { name: /ครูสมชาย ทดสอบ/ })).toHaveCount(0);
    await expect(dialog.getByRole("option", { name: /Primary Origins 2 · E2E Smoke/ })).toHaveCount(0);
    await expect(dialog.getByRole("option", { name: /#4042/ })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Cmd+K stays resilient on 503 search outage with static navigation jumps intact", async ({
    context,
    page,
    baseURL,
  }) => {
    expect(baseURL).toBeTruthy();
    const { consoleErrors, pageErrors } = trackPageErrors(page, /\/api\/proxy\/v1\/admin\/search|status of 503/);

    await authenticateAdminContext(context, baseURL!, "ADMIN");
    await page.route("**/api/proxy/v1/admin/overview*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockAdminOverview()),
      });
    });
    await page.route("**/api/proxy/v1/admin/search*", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "SERVICE_UNREACHABLE", message: "Search backend temporarily offline" },
        }),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "ภาพรวม" })).toBeVisible();

    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "ค้นหาด่วน" });
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByRole("combobox");
    const errorResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/proxy/v1/admin/search") && res.status() === 503,
    );
    await searchInput.fill("settlement");
    await errorResponsePromise;

    await expect(
      dialog.getByRole("status").filter({
        hasText: "ค้นหาข้อมูลระบบไม่สำเร็จชั่วคราว — ยังสามารถเลือกเมนูและทางลัดด้านล่างได้",
      }),
    ).toBeVisible();
    await expect(dialog.getByRole("option", { name: /รอบจ่ายเงินครู/ })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
