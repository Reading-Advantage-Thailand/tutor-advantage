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

test.describe("tutor-pwa E2E smoke", () => {
  test("/dev/ui-kit renders responsive light & dark design token surfaces with zero overflow", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackPageErrors(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/ui-kit", { waitUntil: "domcontentloaded" });

    await expect(page.getByRole("heading", { name: "UI kit", exact: true })).toBeVisible();

    const tokenCheck = await page.evaluate(() => {
      const lightPanel = document.querySelector<HTMLElement>('[data-theme-panel="light"]');
      const darkPanel = document.querySelector<HTMLElement>('[data-theme-panel="dark"]');
      const readTokens = (el: HTMLElement | null) => {
        if (!el) return null;
        const st = getComputedStyle(el);
        return {
          surfaceBg: st.getPropertyValue("--surface-bg").trim(),
          textPrimary: st.getPropertyValue("--text-primary").trim(),
          brandSolid: st.getPropertyValue("--brand-solid").trim(),
          onBrand: st.getPropertyValue("--on-brand").trim(),
        };
      };
      return {
        light: readTokens(lightPanel),
        dark: readTokens(darkPanel),
        overflow1440: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(tokenCheck.light).not.toBeNull();
    expect(tokenCheck.dark).not.toBeNull();
    expect(tokenCheck.light!.surfaceBg).not.toBe("");
    expect(tokenCheck.light!.textPrimary).not.toBe("");
    expect(tokenCheck.light!.surfaceBg).not.toBe(tokenCheck.light!.textPrimary);
    expect(tokenCheck.dark!.surfaceBg).not.toBe("");
    expect(tokenCheck.dark!.textPrimary).not.toBe("");
    expect(tokenCheck.dark!.surfaceBg).not.toBe(tokenCheck.dark!.textPrimary);
    expect(tokenCheck.light!.surfaceBg).not.toBe(tokenCheck.dark!.surfaceBg);
    expect(tokenCheck.overflow1440).toBeLessThanOrEqual(0);

    // Mobile 390x844 responsive check
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("heading", { name: "UI kit", exact: true })).toBeVisible();
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow390).toBeLessThanOrEqual(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("/dev/teaching-game-preview?game=rune-forge-chamber renders classroom projector demo cleanly at 1440x900", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackPageErrors(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/teaching-game-preview?game=rune-forge-chamber", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByText("Presenter mock · rune-forge-chamber · teacher")).toBeVisible();
    const stage = page.getByTestId("presenter-game-stage");
    const chamber = page.getByTestId("rune-forge-chamber-v3");
    await expect(stage).toBeVisible();
    await expect(chamber).toBeVisible();

    // Verify classroom projector layout has positive dimensions and zero horizontal overflow
    const box = await chamber.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(400);
    expect(box!.height).toBeGreaterThan(300);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // Teacher demo rune button responds cleanly for whichever seeded sentence is shuffled first
    await expect(chamber).toContainText(/มังกรบินข้ามป่า|เราเริ่มการเดินทางที่ยาวไกล/);
    const promptText = await chamber.textContent();
    const sentenceWords = promptText?.includes("มังกรบินข้ามป่า")
      ? ["The", "dragon", "flew", "over", "the", "forest"]
      : ["We", "started", "a", "long", "journey"];

    const tray = page.getByLabel("วงแหวนรูนคำให้เลือก");
    await expect(tray).toBeVisible();
    await tray.getByRole("button", { name: sentenceWords[0], exact: true }).first().click();
    await expect(page.getByTestId("forge-word-progress")).toHaveText(`1/${sentenceWords.length}`);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
