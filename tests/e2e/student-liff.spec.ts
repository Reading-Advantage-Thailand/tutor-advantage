import { expect, test, type Page } from "@playwright/test";

function trackPageErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  return { consoleErrors, pageErrors };
}

async function stubDevLiffState(page: Page) {
  // Prevent LiffProvider's localhost dev-state probe from hitting live backend microservices.
  await page.route("**/api/dev/state", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: null }),
    });
  });
}

test.describe("student-liff E2E smoke", () => {
  test("/dev/ui-kit enforces Thai typography, zero Google Fonts leaks, zero backdrop-filter, and zero mobile overflow", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackPageErrors(page);
    await stubDevLiffState(page);
    const googleFontRequests: string[] = [];

    page.on("request", (req) => {
      const url = req.url();
      if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(url)) {
        googleFontRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dev/ui-kit", { waitUntil: "domcontentloaded" });

    await expect(page.getByRole("heading", { name: "ธีมสว่าง" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "ธีมมืด" })).toBeVisible();

    const audit = await page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body);
      const fontSynthesis = bodyStyle.fontSynthesis;

      const tBodies = Array.from(document.querySelectorAll("p.t-body"));
      const bodyLineHeightRatios = tBodies.map((el) => {
        const st = getComputedStyle(el);
        const fs = parseFloat(st.fontSize);
        const lh = parseFloat(st.lineHeight);
        return { text: el.textContent?.slice(0, 32) ?? "", fs, lh, ratio: fs > 0 ? lh / fs : 0 };
      });

      const sub12pxTexts: Array<{ tag: string; fs: number; text: string }> = [];
      const backdropFilterOffenders: Array<{ tag: string; value: string }> = [];

      const elements = Array.from(document.querySelectorAll("*"));
      for (const el of elements) {
        if (el.closest("svg") || el.classList.contains("sr-only")) continue;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden") continue;

        const bf = st.backdropFilter || st.getPropertyValue("-webkit-backdrop-filter");
        if (bf && bf !== "none") {
          backdropFilterOffenders.push({ tag: el.tagName, value: bf });
        }

        // Check direct non-whitespace text nodes on visible elements
        const hasDirectText = Array.from(el.childNodes).some(
          (node) => node.nodeType === Node.TEXT_NODE && (node.textContent?.trim().length ?? 0) > 0,
        );
        if (!hasDirectText) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        const fs = parseFloat(st.fontSize);
        if (Number.isFinite(fs) && fs < 11.9) {
          sub12pxTexts.push({
            tag: el.tagName,
            fs,
            text: (el.textContent ?? "").trim().slice(0, 30),
          });
        }
      }

      const googleFontDomLinks = Array.from(
        document.querySelectorAll('link[href*="fonts.googleapis.com"], link[href*="fonts.gstatic.com"]'),
      ).map((el) => el.getAttribute("href") ?? "");

      const overflow390 = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return {
        fontSynthesis,
        tBodyCount: tBodies.length,
        bodyLineHeightRatios,
        sub12pxTexts,
        backdropFilterOffenders,
        googleFontDomLinks,
        overflow390,
      };
    });

    expect(audit.fontSynthesis).toBe("none");
    expect(audit.tBodyCount).toBeGreaterThan(0);
    for (const item of audit.bodyLineHeightRatios) {
      expect(item.ratio, `t-body line-height ratio for "${item.text}"`).toBeGreaterThanOrEqual(1.6);
    }
    expect(audit.sub12pxTexts).toEqual([]);
    expect(audit.backdropFilterOffenders).toEqual([]);
    expect(audit.googleFontDomLinks).toEqual([]);
    expect(googleFontRequests).toEqual([]);
    expect(audit.overflow390).toBeLessThanOrEqual(0);

    // Compact LINE WebView 320x568 zero horizontal overflow
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.getByRole("heading", { name: "ธีมสว่าง" })).toBeVisible();
    const overflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow320).toBeLessThanOrEqual(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/dev/arcade-preview?game=rune-forge-chamber supports wrong-tap feedback, relic forge quench, and 3D -> 2D switch", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackPageErrors(page);
    await stubDevLiffState(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dev/arcade-preview?game=rune-forge-chamber", { waitUntil: "domcontentloaded" });

    const chamber = page.getByTestId("rune-forge-chamber-v3");
    await expect(chamber).toBeVisible();
    await expect(chamber).toContainText(/มังกรบินข้ามป่า|เราเริ่มการเดินทางที่ยาวไกล/);

    const promptText = await chamber.textContent();
    const sentenceWords = promptText?.includes("มังกรบินข้ามป่า")
      ? ["The", "dragon", "flew", "over", "the", "forest"]
      : ["We", "started", "a", "long", "journey"];
    const totalWords = sentenceWords.length;

    await expect(page.getByTestId("forge-word-progress")).toHaveText(`0/${totalWords}`);
    await expect(page.getByTestId("forge-relics-count")).toContainText("ศาสตรา 0");

    const tray = page.getByLabel("วงแหวนรูนคำให้เลือก");
    await expect(tray).toBeVisible();

    // Non-punitive wrong tap (second word instead of first) keeps progress intact
    await tray.getByRole("button", { name: sentenceWords[1], exact: true }).first().click();
    await expect(
      page.getByRole("status").filter({ hasText: "ไฟเตาหลอมอ่อนลงนิดหน่อย" }),
    ).toBeVisible();
    await expect(page.getByTestId("forge-word-progress")).toHaveText(`0/${totalWords}`);

    // Forge the active sentence word by word
    for (let i = 0; i < totalWords; i += 1) {
      await tray.getByRole("button", { name: sentenceWords[i], exact: true }).first().click();
      if (i < totalWords - 1) {
        await expect(page.getByTestId("forge-word-progress")).toHaveText(`${i + 1}/${totalWords}`);
      }
    }

    // Quench relic forged & counter incremented
    await expect(page.getByTestId("forge-quench-banner")).toBeVisible();
    await expect(page.getByTestId("forge-relics-count")).toContainText("ศาสตรา 1");

    // Switch graphics preference to 2D via accessible GraphicsMenu
    const graphicsBtn = page.getByRole("button", { name: "ตั้งค่ากราฟิก" });
    await graphicsBtn.click();
    const graphicsSelect = page.getByRole("combobox", { name: /กราฟิก/ });
    await expect(graphicsSelect).toBeVisible();
    await graphicsSelect.selectOption("2d");

    // Re-open menu to verify preference persisted as 2d
    await graphicsBtn.click();
    await expect(page.getByRole("combobox", { name: /กราฟิก/ })).toHaveValue("2d");
    await page.keyboard.press("Escape");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
