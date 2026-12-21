/**
 * Automated WCAG 2.1 AA Contrast, CVD Safety & Token Hygiene Verifier
 *
 * Parses the GENERATED CSS files in `packages/design-tokens/dist/*.css` so what
 * ships is what gets audited. Pure Node 22+ ESM (zero runtime dependencies).
 *
 * Checks:
 *  - Text pairs >= 4.5:1 across all 4 apps x Light & Dark
 *  - Non-text UI / stroke / boundary pairs >= 3.0:1 (incl. alpha compositing)
 *  - Answer tile CIEDE2000 separation (normal, deutan, protan, tritan, Machado 2009)
 *  - Zero frozen legacy ramps in app CSS (quarantined in legacy-games-compat.css)
 *  - Zero `backdrop-filter` in any generated CSS
 *  - Explicit documented allowlist for LINE Login `#06C755` white label
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "..", "dist");

const APPS = ["student", "storytime", "tutor", "admin"];

const FROZEN_LEGACY_TOKENS = [
  "--neutral-50", "--neutral-100", "--neutral-200", "--neutral-300", "--neutral-400",
  "--neutral-500", "--neutral-600", "--neutral-700", "--neutral-800", "--neutral-900",
  "--accent-amber", "--accent-amber-light", "--accent-red", "--accent-red-light",
  "--accent-blue", "--accent-blue-light", "--accent-purple", "--accent-purple-light",
  "--accent-emerald", "--accent-emerald-light",
];

const EXCEPTIONS = new Map([
  ["--on-line|--line-green", "Official LINE Login button brand rule (#ffffff on #06C755)"],
  ["--on-line|--line-green-hover", "Official LINE Login button hover state (+10% black)"],
  ["--on-line|--line-green-pressed", "Official LINE Login button pressed state (+30% black)"],
]);

// ─── CSS Block Parser ─────────────────────────────────────────────────────────

function parseCustomProps(cssText, selectorPattern) {
  const props = {};
  const regex = new RegExp(`${selectorPattern}\\s*\\{([^}]*)\\}`, "g");
  let match;
  while ((match = regex.exec(cssText)) !== null) {
    const body = match[1];
    for (const line of body.split(";")) {
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      const key = line.slice(0, colon).trim();
      const val = line.slice(colon + 1).trim();
      if (key.startsWith("--")) {
        props[key] = val;
      }
    }
  }
  return props;
}

function loadAppThemes(app) {
  const cssPath = path.join(distDir, `${app}.css`);
  if (!fs.existsSync(cssPath)) {
    throw new Error(`Missing built stylesheet: ${cssPath}. Run build first.`);
  }
  const css = fs.readFileSync(cssPath, "utf8");

  // Hygiene gates
  for (const legacy of FROZEN_LEGACY_TOKENS) {
    if (css.includes(`${legacy}:`)) {
      throw new Error(`Hygiene failure: frozen legacy token ${legacy} leaked into ${app}.css`);
    }
  }
  if (/backdrop-filter/i.test(css)) {
    throw new Error(`Hygiene failure: forbidden backdrop-filter found in ${app}.css`);
  }

  const light = parseCustomProps(css, ":root,\\s*\\.theme-light");
  const darkOverrides = parseCustomProps(css, "(?<!theme-light,\\s*)\\.dark");
  // Resolve aliases like `:root, .theme-light, .dark` separately via exact match
  const dark = { ...light, ...darkOverrides };
  return { light, dark };
}

// ─── Color Parsing & Compositing ──────────────────────────────────────────────

function parseColor(raw) {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    return null;
  }
  const rgbaMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(s);
  if (rgbaMatch) {
    return {
      r: Number(rgbaMatch[1]),
      g: Number(rgbaMatch[2]),
      b: Number(rgbaMatch[3]),
      a: rgbaMatch[4] === undefined ? 1 : Number(rgbaMatch[4]),
    };
  }
  return null;
}

function composite(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance(c) {
  return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
}

function contrastRatio(c1, c2) {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ─── CVD Simulation (Machado 2009 severity 1.0) & CIEDE2000 ───────────────────

const CVD_MATRICES = {
  normal: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  deuteranope: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protanope: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  tritanope: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function linearToLab(r, g, b) {
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function simulateLab(c, mode) {
  const m = CVD_MATRICES[mode];
  const lr = srgbToLinear(c.r);
  const lg = srgbToLinear(c.g);
  const lb = srgbToLinear(c.b);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const sr = clamp(m[0][0] * lr + m[0][1] * lg + m[0][2] * lb);
  const sg = clamp(m[1][0] * lr + m[1][1] * lg + m[1][2] * lb);
  const sb = clamp(m[2][0] * lr + m[2][1] * lg + m[2][2] * lb);
  return linearToLab(sr, sg, sb);
}

function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const deg = 180 / Math.PI;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (ap, b) => (ap === 0 && b === 0 ? 0 : (Math.atan2(b, ap) * deg + 360) % 360);
  const h1p = hue(a1p, b1);
  const h2p = hue(a2p, b2);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
    else dhp = h2p - h1p + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lpbar = (L1 + L2) / 2;
  const Cpbar = (C1p + C2p) / 2;
  let hpbar = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpbar = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hpbar = (h1p + h2p + 360) / 2;
    else hpbar = (h1p + h2p - 360) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hpbar - 30) * rad) +
    0.24 * Math.cos(2 * hpbar * rad) +
    0.32 * Math.cos((3 * hpbar + 6) * rad) -
    0.2 * Math.cos((4 * hpbar - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hpbar - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpbar ** 7 / (Cpbar ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpbar - 50) ** 2) / Math.sqrt(20 + (Lpbar - 50) ** 2);
  const Sc = 1 + 0.045 * Cpbar;
  const Sh = 1 + 0.015 * Cpbar * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 +
      (dCp / Sc) ** 2 +
      (dHp / Sh) ** 2 +
      Rt * (dCp / Sc) * (dHp / Sh),
  );
}

// ─── Verification Runner ──────────────────────────────────────────────────────

let totalChecks = 0;
let totalExceptions = 0;
const failures = [];

function checkPair(app, theme, fgKey, bgKey, tokens, minRatio, kind = "text", backdropKey = null) {
  const fgRaw = tokens[fgKey];
  const bgRaw = tokens[bgKey];
  if (!fgRaw || !bgRaw) {
    failures.push(`${app}.${theme} [${kind}] MISSING token: ${fgKey} (${fgRaw}) / ${bgKey} (${bgRaw})`);
    return;
  }
  let fg = parseColor(fgRaw);
  let bg = parseColor(bgRaw);
  if (!fg || !bg) {
    failures.push(`${app}.${theme} [${kind}] UNPARSEABLE color: ${fgKey}=${fgRaw} / ${bgKey}=${bgRaw}`);
    return;
  }
  if (bg.a < 1 && backdropKey) {
    const backdrop = parseColor(tokens[backdropKey]);
    bg = composite(bg, backdrop);
  }
  if (fg.a < 1) {
    fg = composite(fg, bg);
  }
  const ratio = contrastRatio(fg, bg);
  totalChecks += 1;
  const exceptionKey = `${fgKey}|${bgKey}`;
  if (ratio < minRatio) {
    if (EXCEPTIONS.has(exceptionKey)) {
      totalExceptions += 1;
      console.log(`  EXCEPTION ${app}.${theme} ${fgKey} on ${bgKey}: ${ratio.toFixed(2)}:1 (${EXCEPTIONS.get(exceptionKey)})`);
    } else {
      failures.push(
        `${app}.${theme} [${kind}] ${fgKey} (${fgRaw}) on ${bgKey} (${bgRaw})${backdropKey ? ` over ${backdropKey}` : ""} = ${ratio.toFixed(2)}:1 < ${minRatio}:1`,
      );
    }
  }
}

for (const app of APPS) {
  const themes = loadAppThemes(app);
  for (const theme of ["light", "dark"]) {
    const t = themes[theme];

    // 1. Core text on surfaces (>= 4.5:1)
    const surfaces = ["--surface-bg", "--surface-card", "--surface-muted", "--surface-elevated"];
    if (app === "tutor" || app === "admin") {
      surfaces.push("--surface-sidebar", "--row-hover", "--row-selected");
    }
    for (const fg of ["--text-primary", "--text-secondary", "--text-tertiary"]) {
      for (const bg of surfaces) {
        checkPair(app, theme, fg, bg, t, 4.5);
      }
    }

    // 2. Brand text & fills
    for (const bg of ["--surface-bg", "--surface-card", "--surface-muted", "--brand-soft"]) {
      checkPair(app, theme, "--brand-fg", bg, t, 4.5);
    }
    checkPair(app, theme, "--brand-soft-fg", "--brand-soft", t, 4.5);
    checkPair(app, theme, "--text-primary", "--brand-soft", t, 4.5);
    checkPair(app, theme, "--on-brand", "--brand-solid", t, 4.5);
    checkPair(app, theme, "--on-brand", "--brand-solid-pressed", t, 4.5);

    // 3. Accent & neutral
    checkPair(app, theme, "--on-accent", "--accent-solid", t, 4.5);
    checkPair(app, theme, "--accent-fg", "--surface-card", t, 4.5);
    checkPair(app, theme, "--accent-fg", "--surface-bg", t, 4.5);
    checkPair(app, theme, "--accent-soft-fg", "--accent-soft", t, 4.5);
    checkPair(app, theme, "--neutral-fg", "--neutral-bg", t, 4.5);

    // 4. Hero surface
    for (const fg of ["--hero-fg", "--hero-fg-muted"]) {
      for (const bg of ["--hero-bg-base", "--hero-blob-a", "--hero-blob-b"]) {
        checkPair(app, theme, fg, bg, t, 4.5);
      }
    }
    checkPair(app, theme, "--hero-fg", "--hero-chip", t, 4.5, "text", "--hero-bg-base");

    // 5. Semantic tones
    for (const tone of ["success", "warning", "danger", "info"]) {
      checkPair(app, theme, `--${tone}-fg`, `--${tone}-bg`, t, 4.5);
      checkPair(app, theme, `--${tone}-fg`, "--surface-card", t, 4.5);
      if (tone !== "info") {
        checkPair(app, theme, `--on-${tone}`, `--${tone}-solid`, t, 4.5);
      }
    }

    // 6. All 9 tile pairs
    for (const tile of ["brand", "amber", "blue", "purple", "pink", "red", "teal", "orange", "neutral"]) {
      checkPair(app, theme, `--icon-${tile}`, `--tile-${tile}`, t, 4.5);
    }

    // 7. Logo, medals, highlight
    checkPair(app, theme, "--logo-fg", "--logo-bg", t, 4.5);
    for (const medal of ["gold", "silver", "bronze"]) {
      checkPair(app, theme, "--on-medal", `--medal-${medal}`, t, 4.5);
    }
    checkPair(app, theme, "--highlight-text", "--highlight-bg", t, 4.5);

    // 8. LINE Login button explicit brand exception
    checkPair(app, theme, "--on-line", "--line-green", t, 4.5);
    checkPair(app, theme, "--on-line", "--line-green-hover", t, 4.5);
    checkPair(app, theme, "--on-line", "--line-green-pressed", t, 4.5);

    // 9. Adventure Path (student + storytime)
    if (app === "student" || app === "storytime") {
      for (const state of ["locked", "done", "current", "live", "reward"]) {
        checkPair(app, theme, `--node-${state}-fg`, `--node-${state}-bg`, t, 4.5);
      }
      checkPair(app, theme, "--path-stroke", "--surface-bg", t, 3.0, "ui");
      checkPair(app, theme, "--path-done", "--surface-bg", t, 3.0, "ui");
    }

    // 10. Storytime harmonized chrome
    if (app === "storytime") {
      checkPair(app, theme, "--st-plaque-fg", "--st-plaque-bg", t, 4.5);
      checkPair(app, theme, "--st-level-pill-fg", "--st-level-pill-bg", t, 4.5);
      checkPair(app, theme, "--st-section-pill-fg", "--st-section-pill-bg", t, 4.5);
      checkPair(app, theme, "--st-lyric-active-fg", "--st-lyric-active-bg", t, 4.5);
      checkPair(app, theme, "--st-gesture-fg", "--st-gesture-bg", t, 4.5);
      checkPair(app, theme, "--st-done-fg", "--st-done-bg", t, 4.5);
    }

    // 11. Tutor dark ink wallet hero
    if (app === "tutor") {
      checkPair(app, theme, "--ink-fg", "--ink-bg", t, 4.5);
      checkPair(app, theme, "--ink-fg-muted", "--ink-bg", t, 4.5);
      checkPair(app, theme, "--ink-accent-fg", "--ink-bg", t, 4.5);
      checkPair(app, theme, "--ink-fg", "--ink-chip", t, 4.5, "text", "--ink-bg");
      checkPair(app, theme, "--focus-ring-ink", "--ink-bg", t, 3.0, "ui");
      checkPair(app, theme, "--accent-solid", "--ink-track", t, 3.0, "ui", "--ink-bg");
    }

    // 12. Answer tiles A-D (student + tutor)
    if (app === "student" || app === "tutor") {
      for (const k of ["a", "b", "c", "d"]) {
        checkPair(app, theme, `--on-answer-${k}`, `--answer-${k}`, t, 4.5);
      }
      if (theme === "light") {
        checkPair(app, theme, "--answer-a", "--surface-bg", t, 3.0, "ui");
        checkPair(app, theme, "--answer-b", "--surface-bg", t, 3.0, "ui");
        checkPair(app, theme, "--answer-c-edge", "--surface-bg", t, 3.0, "ui");
        checkPair(app, theme, "--answer-d", "--surface-bg", t, 3.0, "ui");
      } else {
        // Dark mode: A/B/D tiles carry a translucent white rim over their fill
        for (const k of ["a", "b", "d"]) {
          const rim = composite(parseColor(t["--answer-rim"]), parseColor(t[`--answer-${k}`]));
          const bg = parseColor(t["--surface-bg"]);
          const ratio = contrastRatio(rim, bg);
          totalChecks += 1;
          if (ratio < 3.0) {
            failures.push(`${app}.${theme} [ui] composited --answer-rim over --answer-${k} on --surface-bg = ${ratio.toFixed(2)}:1 < 3:1`);
          }
        }
        checkPair(app, theme, "--answer-c-edge", "--surface-bg", t, 3.0, "ui");
      }
    }

    // 13. Non-text UI boundaries (>= 3.0:1)
    for (const bg of ["--surface-bg", "--surface-card", "--surface-muted"]) {
      checkPair(app, theme, "--field-border", bg, t, 3.0, "ui");
    }
    for (const bg of ["--surface-bg", "--surface-card", "--surface-muted", "--brand-soft"]) {
      checkPair(app, theme, "--focus-ring", bg, t, 3.0, "ui");
    }
    checkPair(app, theme, "--brand-vivid", "--track", t, 3.0, "ui");
    checkPair(app, theme, "--brand-vivid", "--surface-card", t, 3.0, "ui");
    checkPair(app, theme, "--brand-solid", "--surface-card", t, 3.0, "ui");
    checkPair(app, theme, "--brand-solid", "--surface-bg", t, 3.0, "ui");
    checkPair(app, theme, "--danger-solid", "--surface-card", t, 3.0, "ui");
    for (let i = 1; i <= 5; i += 1) {
      checkPair(app, theme, `--chart-${i}`, "--surface-card", t, 3.0, "ui");
    }
    if (theme === "light") {
      checkPair(app, theme, "--accent-edge", "--surface-card", t, 3.0, "ui");
      checkPair(app, theme, "--accent-edge", "--surface-bg", t, 3.0, "ui");
    } else {
      // On dark mode, sunshine fill itself bounds clearly against surface.
      checkPair(app, theme, "--accent-solid", "--surface-card", t, 3.0, "ui");
      checkPair(app, theme, "--accent-solid", "--surface-bg", t, 3.0, "ui");
    }
  }
}

// 14. Global CVD separation check on Student Answer Tiles A-D + semantic distinction
const studentLight = loadAppThemes("student").light;
const tileKeys = ["--answer-a", "--answer-b", "--answer-c", "--answer-d"];
const cvdThresholds = [
  ["normal", 24.0],
  ["deuteranope", 12.0],
  ["protanope", 15.0],
  ["tritanope", 20.0],
];
for (const [mode, minDelta] of cvdThresholds) {
  let smallest = Infinity;
  let pairLabel = "";
  for (let i = 0; i < tileKeys.length; i += 1) {
    for (let j = i + 1; j < tileKeys.length; j += 1) {
      const d = deltaE2000(
        simulateLab(parseColor(studentLight[tileKeys[i]]), mode),
        simulateLab(parseColor(studentLight[tileKeys[j]]), mode),
      );
      totalChecks += 1;
      if (d < smallest) {
        smallest = d;
        pairLabel = `${tileKeys[i]} vs ${tileKeys[j]}`;
      }
    }
  }
  if (smallest < minDelta) {
    failures.push(`CVD [${mode}] smallest answer pair ${pairLabel} deltaE2000 = ${smallest.toFixed(1)} < ${minDelta}`);
  } else {
    console.log(`  CVD [${mode}] min deltaE2000 = ${smallest.toFixed(1)} (${pairLabel}) >= ${minDelta} PASS`);
  }
}

// answer-a vs danger-solid & answer-d vs success-solid
const aVsDangerNorm = deltaE2000(
  simulateLab(parseColor(studentLight["--answer-a"]), "normal"),
  simulateLab(parseColor(studentLight["--danger-solid"]), "normal"),
);
const aVsDangerDeut = deltaE2000(
  simulateLab(parseColor(studentLight["--answer-a"]), "deuteranope"),
  simulateLab(parseColor(studentLight["--danger-solid"]), "deuteranope"),
);
const dVsSuccessNorm = deltaE2000(
  simulateLab(parseColor(studentLight["--answer-d"]), "normal"),
  simulateLab(parseColor(studentLight["--success-solid"]), "normal"),
);
totalChecks += 3;
if (aVsDangerNorm < 15.0) failures.push(`CVD [normal] --answer-a vs --danger-solid = ${aVsDangerNorm.toFixed(1)} < 15.0`);
if (aVsDangerDeut < 11.0) failures.push(`CVD [deutan] --answer-a vs --danger-solid = ${aVsDangerDeut.toFixed(1)} < 11.0`);
if (dVsSuccessNorm < 40.0) failures.push(`CVD [normal] --answer-d vs --success-solid = ${dVsSuccessNorm.toFixed(1)} < 40.0`);

// Verify base.css & legacy-games-compat.css have zero backdrop-filter
for (const file of ["base.css", "legacy-games-compat.css"]) {
  const css = fs.readFileSync(path.join(distDir, file), "utf8");
  if (/backdrop-filter/i.test(css)) {
    failures.push(`Hygiene failure: backdrop-filter found in ${file}`);
  }
}

console.log(
  `\nChecked ${totalChecks} pairs across 4 apps x Light & Dark (${totalExceptions} documented LINE brand exceptions, ${failures.length} failures).`,
);

if (failures.length > 0) {
  console.error("\nFAILING PAIRS:");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("ALL CONTRAST & CVD CHECKS PASSED!");
