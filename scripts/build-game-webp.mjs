#!/usr/bin/env node
// Re-encodes the images of the live lesson games to WebP, next to their PNG
// sources, in both apps (student-liff and tutor-pwa carry the same art).
//
//   node scripts/build-game-webp.mjs
//
// The games load the .webp files. Keep the PNGs as the editable source and
// re-run this script after changing one. Sizes are about what a phone at DPR 3
// or a 1080p tutor screen actually draws, so going lower starts to look soft.
//
// For the Lesson Arcade art refresh, place replacement sources under
// apps/student-liff/public/games/v2 using their game-relative PNG paths:
//
//   node scripts/build-game-webp.mjs --versioned
//
// This writes versioned WebPs and matching URL manifests to both apps.
// Assets without a replacement keep their legacy URLs, including covers.
//
// Before resizing a sheet, check how its game scales it. Frame sizes come from
// the loaded image, but Dragon Flight clamps its player, boss and army scale
// against the frame width, so those three keep their source width.
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPS = ["apps/student-liff", "apps/tutor-pwa"];
const ART_VERSION = "v2";
const SOURCE_ROOT = path.join(ROOT, APPS[0], "public/games");
const VERSIONED_ONLY = process.argv.includes("--versioned");

const SPRITE = { quality: 80, alphaQuality: 90 };
const BACKDROP = { quality: 72, alphaQuality: 85 };
const POTION_CUSTOMERS = { width: 810, quality: 74, alphaQuality: 82 };
const POTION_MARKET_CUSTOMERS = { width: 720, quality: 72, alphaQuality: 75 };

// path under public/games -> { width (max, omitted keeps the source width), ...encoding }
const MANIFEST = {
  "vocabulary/dragon-flight/gates-3x3-sheet-facing-up.png": { width: 810, ...SPRITE },
  "vocabulary/dragon-flight/boss-3x3-sheet-facing-up.png": SPRITE,
  "vocabulary/dragon-flight/dragon-army-3x3-sheet-facing-up.png": SPRITE,
  "vocabulary/dragon-flight/player-3x3-sheet-facing-down.png": SPRITE,
  "vocabulary/dragon-flight/parallax-top-tiling.png": BACKDROP,
  "vocabulary/dragon-flight/parallax-middle-tiling.png": BACKDROP,
  "vocabulary/dragon-flight/parallax-bottom-tiling.png": BACKDROP,
  "vocabulary/dragon-flight/loading-screen-background.png": { quality: 60 },

  "vocabulary/wizard-vs-zombie/player_3x3_pose_sheet.png": { width: 810, ...SPRITE },
  "vocabulary/wizard-vs-zombie/zombie_3x3_pose_sheet.png": { width: 620, ...SPRITE },
  "vocabulary/wizard-vs-zombie/orb_3x3_pose_sheet.png": SPRITE,
  "vocabulary/wizard-vs-zombie/tile-ruins.png": BACKDROP,

  "vocabulary/enchanted-library/player_3x3_pose_sheet.png": SPRITE,
  "vocabulary/enchanted-library/spirit_3x3_pose_sheet.png": SPRITE,
  "vocabulary/enchanted-library/book_3x1_sheet.png": { width: 670, ...SPRITE },
  "vocabulary/enchanted-library/library_background.png": BACKDROP,

  "vocabulary/rune-match/monsters/goblin_3x4_pose_sheet.png": SPRITE,
  "vocabulary/rune-match/runes/rune_base_3x2_pose_sheet.png": { width: 600, ...SPRITE },
  "vocabulary/rune-match/ui/background-tiled.png": BACKDROP,

  "sentence/castle-defense/player_3x3_pose_sheet.png": { width: 810, ...SPRITE },
  "sentence/castle-defense/goblin_3x3_pose_sheet.png": SPRITE,
  "sentence/castle-defense/orc_3x3_pose_sheet.png": SPRITE,
  "sentence/castle-defense/troll_3x3_pose_sheet.png": SPRITE,
  "sentence/castle-defense/tower-base.png": { width: 256, ...SPRITE },
  "sentence/castle-defense/tower-built.png": { width: 300, ...SPRITE },
  "sentence/castle-defense/player-castle.png": { width: 360, ...SPRITE },
  "sentence/castle-defense/grass_A.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/grass_B.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/grass_C.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/grass_D.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/road_EW.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/road_NS.png": { width: 256, ...BACKDROP },
  "sentence/castle-defense/road_corner.png": { width: 256, ...BACKDROP },

  "sentence/potion-rush/shop-wall.png": BACKDROP,
  "sentence/potion-rush/shop-floor.png": BACKDROP,
  "sentence/potion-rush/shop-counter.png": BACKDROP,
  "sentence/potion-rush/character-sheet-adjusted.png": SPRITE,
  "sentence/potion-rush/character-sheet-2-adjusted.png": SPRITE,
  "sentence/potion-rush/cauldron-blue.png": SPRITE,
  "sentence/potion-rush/cauldron-green.png": SPRITE,
  "sentence/potion-rush/cauldron-yellow.png": SPRITE,
  "sentence/potion-rush/herb.png": SPRITE,
  "sentence/potion-rush/mineral.png": SPRITE,
  "sentence/potion-rush/mushroom.png": SPRITE,
  "sentence/potion-rush/potion.png": SPRITE,
};

// These assets are built only by the versioned pipeline. Some replace
// original PNG URLs and others are new scene art with no legacy source.
const OPTIONAL_VERSIONED = {
  "vocabulary/dragon-flight/player-3x3-sheet-facing-camera.png": { ...SPRITE, legacyExtension: ".png" },
  "vocabulary/dragon-flight/projectile-fireball.png": { ...SPRITE, legacyExtension: ".png" },
  "vocabulary/dragon-flight/projectile-boss.png": { ...SPRITE, legacyExtension: ".png" },
  "sentence/potion-rush/shop-interior-portrait.png": { ...BACKDROP, width: 620, quality: 69 },
  "sentence/potion-rush/shop-interior-wide.png": { ...BACKDROP, width: 1080, quality: 69 },
  "sentence/potion-rush/brewing-station.png": { width: 300, quality: 74, alphaQuality: 85 },
  "sentence/potion-rush/discard-hopper.png": { width: 210, quality: 74, alphaQuality: 85 },
  "sentence/potion-rush/market-customers-a.png": POTION_MARKET_CUSTOMERS,
  "sentence/potion-rush/market-customers-b.png": POTION_MARKET_CUSTOMERS,
};

// Customer sprites use three columns and draw at 200 scene pixels per frame.
// An 810px atlas leaves 270px per column and keeps both new sheets in budget.
const VERSIONED_PRESETS = {
  "sentence/potion-rush/character-sheet-adjusted.png": POTION_CUSTOMERS,
  "sentence/potion-rush/character-sheet-2-adjusted.png": POTION_CUSTOMERS,
};

const DRAGON_CANVAS_SIZES = {
  "vocabulary/dragon-flight/player-3x3-sheet-facing-down.png": [493, 506],
  "vocabulary/dragon-flight/boss-3x3-sheet-facing-up.png": [495, 504],
  "vocabulary/dragon-flight/dragon-army-3x3-sheet-facing-up.png": [509, 490],
};

if (!VERSIONED_ONLY) {
  // Covers of the game lists and vote boards. Drawn at most about 450 px wide,
  // or faint behind a screen.
  const cover = { width: 800, quality: 72 };
  for (const name of readdirSync(path.join(SOURCE_ROOT, "cover"))) {
    if (name.endsWith(".png")) MANIFEST[`cover/${name}`] = cover;
  }
}

const entries = VERSIONED_ONLY
  ? { ...MANIFEST, ...VERSIONED_PRESETS, ...OPTIONAL_VERSIONED }
  : MANIFEST;
const sourceDir = VERSIONED_ONLY ? path.join(SOURCE_ROOT, ART_VERSION) : SOURCE_ROOT;
if (VERSIONED_ONLY && existsSync(sourceDir)) {
  for (const name of readdirSync(sourceDir, { recursive: true })) {
    const file = name.split(path.sep).join("/");
    if (file.endsWith(".png") && !Object.hasOwn(entries, file)) {
      throw new Error(`No Lesson Arcade encoding preset for ${file}`);
    }
  }
}

const urlManifest = {};
let before = 0;
let after = 0;
let count = 0;
for (const [file, { width, legacyExtension = ".webp", ...encoding }] of Object.entries(entries)) {
  const source = path.join(sourceDir, file);
  if (!existsSync(source)) {
    if (VERSIONED_ONLY) continue;
    throw new Error(`Missing source image: ${source}`);
  }

  const image = sharp(source);
  const canvasSize = VERSIONED_ONLY ? DRAGON_CANVAS_SIZES[file] : undefined;
  if (canvasSize) {
    const metadata = await image.metadata();
    if (metadata.width !== canvasSize[0] || metadata.height !== canvasSize[1]) {
      throw new Error(`${file} must keep its ${canvasSize.join("×")} sprite canvas`);
    }
  }
  if (width) image.resize({ width, withoutEnlargement: true });
  const data = await image.webp({ effort: 6, ...encoding }).toBuffer();
  before += statSync(source).size;
  after += data.length;
  count++;

  const webp = file.replace(/\.png$/, ".webp");
  const relativeOutput = VERSIONED_ONLY ? `${ART_VERSION}/${webp}` : webp;
  for (const app of APPS) {
    const output = path.join(ROOT, app, "public/games", relativeOutput);
    if (VERSIONED_ONLY) await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, data);
  }
  if (VERSIONED_ONLY) urlManifest[`/games/${file.replace(/\.png$/, legacyExtension)}`] = `/games/${relativeOutput}`;
}

if (VERSIONED_ONLY) {
  const manifest = `${JSON.stringify(urlManifest, null, 2)}\n`;
  for (const app of APPS) {
    await writeFile(path.join(ROOT, app, "src/lib/games/lessonGameArtManifest.json"), manifest);
  }
}

console.log(`${count} images: ${(before / 1e6).toFixed(2)} MB of PNG became ${(after / 1e6).toFixed(2)} MB of WebP, in each app`);
