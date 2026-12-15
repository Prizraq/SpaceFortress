import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const assets = [
  ...[
    'MainBase.png',
    'SolarPower.png',
    'WaterPurification.png',
    'MineralExtractionFacility.png',
    'GasExtractor.png',
    'ResidentialHabitat.png',
    'Farm.png',
  ].map((filename) => ({
    source: new URL(`../SpaceFortressAssets/SpaceFortressAssets/${filename}`, import.meta.url),
    fallback: new URL(`../public/assets/buildings/${filename}`, import.meta.url),
    output: new URL(`../public/assets/buildings/${filename}`, import.meta.url),
  })),
  {
    source: new URL('../SpaceFortressAssets2/ScienseLaboratory.png', import.meta.url),
    fallback: new URL('../public/assets/buildings/ScienseLaboratory.png', import.meta.url),
    output: new URL('../public/assets/buildings/ScienseLaboratory.png', import.meta.url),
  },
  {
    source: new URL('../Buildings/shipyard.png', import.meta.url),
    output: new URL('../public/assets/buildings/shipyard.png', import.meta.url),
  },
  {
    source: new URL('../Buildings/Spaceport.png', import.meta.url),
    output: new URL('../public/assets/buildings/Spaceport.png', import.meta.url),
  },
  {
    source: new URL('../Spaceships/CargoSpaceship.png', import.meta.url),
    output: new URL('../public/assets/spaceships/CargoSpaceship.png', import.meta.url),
    dimensions: { width: 800, height: 600 },
  },
  {
    source: new URL('../Spaceships/Colony.png', import.meta.url),
    output: new URL('../public/assets/spaceships/Colony.png', import.meta.url),
    dimensions: { width: 800, height: 600 },
  },
];

for (const { source, fallback, output: outputUrl, dimensions = { width: 320, height: 240 } } of assets) {
  const input = existsSync(fileURLToPath(source)) ? source : fallback;
  if (!input || !existsSync(fileURLToPath(input)))
    throw new Error(`Missing image asset source: ${fileURLToPath(source)}`);
  if (input.href === outputUrl.href) continue;
  const sourcePath = fileURLToPath(input);
  const filename = basename(sourcePath);
  await mkdir(new URL('.', outputUrl), { recursive: true });
  const { data, info } = await sharp(sourcePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const visited = new Uint8Array(width * height);
  const background = new Uint32Array(width * height);
  let backgroundSize = 0;
  const enqueue = (pixel) => {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const offset = pixel * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const nearWhite =
      Math.min(red, green, blue) >= 238 &&
      Math.max(red, green, blue) - Math.min(red, green, blue) <= 18;
    if (data[offset + 3] === 0 || nearWhite) background[backgroundSize++] = pixel;
  };
  for (let column = 0; column < width; column++) {
    enqueue(column);
    enqueue((height - 1) * width + column);
  }
  for (let row = 0; row < height; row++) {
    enqueue(row * width);
    enqueue(row * width + width - 1);
  }
  for (let cursor = 0; cursor < backgroundSize; cursor++) {
    const pixel = background[cursor];
    data[pixel * 4 + 3] = 0;
    if (pixel % width > 0) enqueue(pixel - 1);
    if (pixel % width < width - 1) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel < width * (height - 1)) enqueue(pixel + width);
  }
  if (backgroundSize === 0 || backgroundSize === width * height) {
    throw new Error(`Invalid building background: ${filename}`);
  }
  const output = await sharp(data, { raw: { width, height, channels: 4 } })
    .trim({ background: '#00000000', threshold: 1 })
    .resize({ ...dimensions, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await sharp(output).toFile(fileURLToPath(outputUrl));
  console.log(
    `${filename}: ${width}x${height}, ${backgroundSize} background pixels removed, ${output.length} bytes`,
  );
}
