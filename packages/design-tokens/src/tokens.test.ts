import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANSWER_TILE_KEYS,
  ANSWER_TILE_SHAPES,
  BRAND_CONTRAST_EXCEPTIONS,
  DERIVED_ALIASES,
  FROZEN_LEGACY_TOKEN_NAMES,
  VOLUMES,
  getVolumeTokens,
} from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, "..");

describe("@tutor-advantage/design-tokens", () => {
  it("exports all 4 volume dials with complete light and dark maps", () => {
    expect(Object.keys(VOLUMES).sort()).toEqual(["admin", "storytime", "student", "tutor"]);
    for (const volume of ["student", "storytime", "tutor", "admin"] as const) {
      const light = getVolumeTokens(volume, "light");
      const dark = getVolumeTokens(volume, "dark");
      expect(light["--surface-bg"]).toBeTruthy();
      expect(dark["--surface-bg"]).toBeTruthy();
      expect(light["--on-brand"]).toBe("#ffffff");
      expect(dark["--on-brand"]).toBe("#062a21");
      expect(light["--brand-solid"]).toBe("#007352");
      expect(dark["--brand-solid"]).toBe("#3ccf98");
    }
  });

  it("quarantines frozen legacy tokens out of all 4 volume definitions", () => {
    for (const volume of ["student", "storytime", "tutor", "admin"] as const) {
      const light = getVolumeTokens(volume, "light");
      const dark = getVolumeTokens(volume, "dark");
      for (const legacy of FROZEN_LEGACY_TOKEN_NAMES) {
        expect(light[legacy]).toBeUndefined();
        expect(dark[legacy]).toBeUndefined();
      }
    }
  });

  it("enforces Storytime harmonized Reedy Universe rules (48px floor, Kodchasan + Noto Looped)", () => {
    const st = VOLUMES.storytime;
    expect(st.layout["--touch-min"]).toBe("48px");
    expect(st.fontDisplay).toContain("--font-kodchasan");
    expect(st.fontBody).toContain("--font-noto-thai-looped");
    expect(st.light.tokens["--st-plaque-bg"]).toBe("#ffffff");
    expect(st.light.tokens["--st-done-bg"]).toBe("#ffc72c");
    expect(st.dark.tokens["--st-plaque-bg"]).toBe("#1b2b29");
  });

  it("locks Thai line-height floors across all volumes", () => {
    expect(Number(VOLUMES.admin.thaiLineHeights["--text-sm--line-height"])).toBeGreaterThanOrEqual(1.6);
    for (const vol of Object.values(VOLUMES)) {
      expect(Number(vol.thaiLineHeights["--text-base--line-height"])).toBeGreaterThanOrEqual(1.6);
      expect(Number(vol.thaiLineHeights["--text-4xl--line-height"])).toBeGreaterThanOrEqual(1.3);
    }
  });

  it("defines shared A-D answer tile shapes and explicit LINE brand exceptions", () => {
    expect(ANSWER_TILE_KEYS).toEqual(["a", "b", "c", "d"]);
    expect(ANSWER_TILE_SHAPES).toEqual({
      a: "triangle",
      b: "diamond",
      c: "circle",
      d: "square",
    });
    expect(BRAND_CONTRAST_EXCEPTIONS.length).toBeGreaterThanOrEqual(1);
    expect(BRAND_CONTRAST_EXCEPTIONS[0].tokenBg).toBe("--line-green");
  });

  it("does not contain backdrop-filter in build-css.mjs output templates", () => {
    const buildSrc = fs.readFileSync(path.join(pkgRoot, "src/build-css.mjs"), "utf8");
    expect(buildSrc).not.toMatch(/backdrop-filter:\s*blur/i);
  });

  it("configures Quicksand reading font (--font-reading / --font-article) for learning volumes", () => {
    expect(DERIVED_ALIASES["--font-latin"]).toBe("var(--font-reading)");
    const buildSrc = fs.readFileSync(path.join(pkgRoot, "src/build-css.mjs"), "utf8");
    expect(buildSrc).toContain("--font-article: var(--font-reading);");
    expect(buildSrc).toContain("--font-reading: ${def.fontReading};");

    for (const volume of ["student", "storytime", "tutor"] as const) {
      expect(VOLUMES[volume].fontReading).toContain("--font-quicksand");
      const cssPath = path.join(pkgRoot, `dist/${volume}.css`);
      if (fs.existsSync(cssPath)) {
        expect(fs.readFileSync(cssPath, "utf8")).toContain("--font-reading: var(--font-quicksand)");
      }
    }
    const baseCssPath = path.join(pkgRoot, "dist/base.css");
    if (fs.existsSync(baseCssPath)) {
      expect(fs.readFileSync(baseCssPath, "utf8")).toContain("--font-article: var(--font-reading);");
    }
  });
});
