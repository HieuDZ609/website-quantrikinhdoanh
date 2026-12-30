import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const svg = readFileSync(resolve(publicDir, 'icon.svg'));

for (const size of [192, 512]) {
  await sharp(svg).resize(size, size).png().toFile(resolve(publicDir, `icon-${size}.png`));
}
await sharp(svg).resize(180, 180).png().toFile(resolve(publicDir, 'apple-touch-icon.png'));
console.log('Đã tạo icon-192.png, icon-512.png, apple-touch-icon.png');
