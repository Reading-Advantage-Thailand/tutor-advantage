import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Pass a manifest mapping each game to the absolute paths of its scene and
// 2-by-2 transparent sprite atlas. Keep production URLs stable within v3.
const manifestPath = process.argv[2];
if (!manifestPath) throw new Error("Usage: node scripts/build-lesson-arcade-art.mjs <imagegen-sources.json>");
const sources = JSON.parse((await readFile(manifestPath, "utf8")).replace(/^\uFEFF/, ""));
const root = fileURLToPath(new URL("..", import.meta.url));
const apps = ["student-liff", "tutor-pwa"];
const sprites = {
  "dragon-flight": ["actor", "companion", "secondary", "object"],
  "wizard-vs-zombie": ["actor", "secondary", "object", "effect"],
  "enchanted-library": ["actor", "secondary", "object", "effect"],
  "rune-match": ["actor", "secondary", "effect", "object"],
  "castle-defense": ["actor", "secondary", "object", "effect"],
  "potion-rush": ["actor", "secondary", "companion", "object"],
};

for (const [game, names] of Object.entries(sprites)) {
  const { scene, actors, frames: crops } = sources[game];
  const { width, height, hasAlpha } = await sharp(actors).metadata();
  if (!hasAlpha) throw new Error(`${game} sprites need transparent PNG input`);

  const frameWidth = Math.floor(width / 2);
  const frameHeight = Math.floor(height / 2);
  const frames = await Promise.all(names.map(async (name, index) => {
    const png = await sharp(actors).extract(crops?.[index] ?? {
      left: (index % 2) * frameWidth,
      top: Math.floor(index / 2) * frameHeight,
      width: frameWidth,
      height: frameHeight,
    }).png().toBuffer();
    const sprite = await sharp(png)
      .trim({ background: "#00000000", threshold: 12 })
      .resize({ width: 320, height: 320, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 95 }).toBuffer();
    return [name, sprite];
  }));
  const hero = await sharp(frames[0][1]).resize({ width: 240, height: 260, fit: "inside" }).png().toBuffer();
  const { width: heroWidth, height: heroHeight } = await sharp(hero).metadata();
  const coverBackground = await sharp(scene).resize(720, 420, { position: "centre" }).toBuffer();
  const images = [
    ["portrait", await sharp(scene).resize(720, 1080, { position: "centre" }).webp({ quality: 76 }).toBuffer()],
    ["wide", await sharp(scene).resize(1360, 800, { position: "centre" }).webp({ quality: 78 }).toBuffer()],
    ["cover", await sharp(coverBackground).composite([{
      input: hero,
      left: Math.round(535 - heroWidth / 2),
      top: 385 - heroHeight,
    }]).webp({ quality: 81 }).toBuffer()],
    ...frames,
  ];
  await Promise.all(apps.map(async (app) => {
    const output = path.join(root, "apps", app, "public", "games", "v3", game);
    await mkdir(output, { recursive: true });
    await Promise.all(images.map(([name, image]) => writeFile(path.join(output, `${name}.webp`), image)));
  }));
  console.log(`${game}: ${images.map(([name, image]) => `${name} ${Math.round(image.length / 1024)}KiB`).join(", ")}`);
}
