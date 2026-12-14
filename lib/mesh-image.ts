/**
 * Draws a wallpaper's colour mesh into a tiny PNG, for an <Image> to stretch.
 *
 * Nothing in a mesh is sharp, so a few dozen pixels scaled up look the same as a
 * full-size drawing. That matters: react-native-svg rasterizes on the UI thread at
 * full resolution, for every view that shows it, which made screens slow to open.
 * An image this size is decoded once and then costs the GPU one textured quad.
 */
import type { ColorPool } from '@/lib/wallpaper-presets';

export interface MeshImage {
  uri: string;
  /** Average colour, to show until the image has been decoded. */
  average: string;
}

export interface MeshOptions {
  base: string;
  /** Topmost first. */
  pools: ColorPool[];
  width: number;
  height: number;
  /** CSS `saturate()` amount. */
  saturation?: number;
  /** A flat colour over the result. */
  tint?: { color: string; opacity: number };
}

const toRgb = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const clamp = (v: number) => Math.min(255, Math.max(0, v));

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const uint32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type: string, data: number[]): number[] {
  const body = [...type].map((c) => c.charCodeAt(0)).concat(data);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return uint32(data.length).concat(body, uint32((crc ^ 0xffffffff) >>> 0));
}

/** An RGB PNG from [rows] (each scanline led by a 0 filter byte), stored uncompressed. */
function encodePng(width: number, height: number, rows: number[]): string {
  // One stored deflate block holds at most 65535 bytes, far above what a mesh needs.
  if (rows.length > 0xffff) throw new Error('Mesh image too large');
  let a = 1;
  let b = 0;
  for (const byte of rows) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const size = rows.length;
  const zlib = [0x78, 0x01, 1, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255].concat(
    rows,
    uint32(((b << 16) | a) >>> 0)
  );
  const png = [137, 80, 78, 71, 13, 10, 26, 10].concat(
    chunk('IHDR', [...uint32(width), ...uint32(height), 8, 2, 0, 0, 0]),
    chunk('IDAT', zlib),
    chunk('IEND', [])
  );
  let binary = '';
  for (const byte of png) binary += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(binary)}`;
}

function draw({ base, pools, width, height, saturation = 1, tint }: MeshOptions): MeshImage {
  const baseRgb = toRgb(base);
  // Drawn bottom to top.
  const layers = pools.map((pool) => ({ ...pool, rgb: toRgb(pool.color) })).reverse();
  const tintRgb = tint && toRgb(tint.color);
  const rows: number[] = [];
  const sums = [0, 0, 0];

  for (let y = 0; y < height; y++) {
    rows.push(0);
    for (let x = 0; x < width; x++) {
      const px = ((x + 0.5) / width) * 100;
      const py = ((y + 0.5) / height) * 100;
      let [r, g, b] = baseRgb;
      for (const { cx, cy, rx, ry, fade, opacity, rgb } of layers) {
        const distance = Math.hypot((px - cx) / rx, (py - cy) / ry);
        const alpha = opacity * Math.max(0, 1 - distance / fade);
        r += (rgb[0] - r) * alpha;
        g += (rgb[1] - g) * alpha;
        b += (rgb[2] - b) * alpha;
      }
      const luma = 0.213 * r + 0.715 * g + 0.072 * b;
      [r, g, b].forEach((value, i) => {
        let v = clamp(luma + (value - luma) * saturation);
        if (tint && tintRgb) v += (tintRgb[i] - v) * tint.opacity;
        const byte = Math.round(v);
        rows.push(byte);
        sums[i] += byte;
      });
    }
  }

  const average = sums
    .map((sum) =>
      Math.round(sum / (width * height))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
  return { uri: encodePng(width, height, rows), average: `#${average}` };
}

const MAX_CACHED = 40;
const cache = new Map<string, MeshImage>();

/** The mesh as an image. Drawn once per distinct set of options, then reused. */
export function meshImage(options: MeshOptions): MeshImage {
  const key = JSON.stringify(options);
  let image = cache.get(key);
  if (!image) {
    image = draw(options);
    if (cache.size >= MAX_CACHED) cache.clear();
    cache.set(key, image);
  }
  return image;
}
