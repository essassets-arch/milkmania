import { mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const assetsDir = path.join(repoRoot, 'packages', 'shared', 'assets');
const outDir = path.join(assetsDir, 'brand');
const DEFAULT_SOURCE_IMAGE = existsSync(path.join(outDir, 'organic-hills-source.jpg'))
  ? path.join(outDir, 'organic-hills-source.jpg')
  : existsSync(path.join(outDir, 'organic-hills-logo.jpg'))
    ? path.join(outDir, 'organic-hills-logo.jpg')
    : path.join(assetsDir, 'organic-hills-logo.jpg');

const sourcePath = process.env.BRAND_LOGO_SOURCE || DEFAULT_SOURCE_IMAGE;

async function main() {
  if (!existsSync(sourcePath)) {
    throw new Error(`Brand logo source image not found at: ${sourcePath}`);
  }

  await mkdir(outDir, { recursive: true });

  const sourceCopyPath = path.join(outDir, 'organic-hills-source.jpg');
  if (path.resolve(sourcePath) !== path.resolve(sourceCopyPath)) {
    await copyFile(sourcePath, sourceCopyPath);
  }

  const whiteBg = { r: 255, g: 255, b: 255, alpha: 1 };

  // 1. Full logo with outer hairline border trimmed (758x1024 -> 742x1008)
  const fullBuffer = await sharp(sourcePath)
    .extract({ left: 8, top: 8, width: 742, height: 1008 })
    .toBuffer();

  await sharp(fullBuffer).png({ compressionLevel: 9 }).toFile(path.join(outDir, 'organic-hills-full.png'));
  await sharp(fullBuffer).webp({ quality: 92 }).toFile(path.join(outDir, 'organic-hills-full.webp'));

  // 2. Central square emblem (Tree + Gaay Mata + organic HILLS TM) padded on #FFFFFF
  const emblemBase = await sharp(sourcePath)
    .extract({ left: 88, top: 318, width: 582, height: 472 })
    .extend({
      top: 115,
      bottom: 115,
      left: 60,
      right: 60,
      background: whiteBg,
    })
    .toBuffer();

  await sharp(emblemBase)
    .resize(1024, 1024, { fit: 'contain', background: whiteBg })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, 'organic-hills-emblem-square-1024.png'));

  await sharp(emblemBase)
    .resize(512, 512, { fit: 'contain', background: whiteBg })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, 'organic-hills-emblem-square-512.png'));

  // 3. Banner (motto + emblem) padded cleanly to 800x600 for login/splash headers
  await sharp(sourcePath)
    .extract({ left: 80, top: 225, width: 600, height: 570 })
    .extend({
      top: 15,
      bottom: 15,
      left: 100,
      right: 100,
      background: whiteBg,
    })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, 'organic-hills-banner.png'));

  // 4. Rolling hills horizon footer motif (738x184)
  await sharp(sourcePath)
    .extract({ left: 10, top: 830, width: 738, height: 184 })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, 'organic-hills-horizon.png'));

  console.log(`Generated Organic HILLS brand assets in ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
