/**
 * The user's own wallpaper for the glass interface, one per account. It is stored
 * ready to draw (small JPEGs as data URLs) under its own AsyncStorage key, apart
 * from the main store, which is rewritten on every change.
 */
import type { User } from '@/lib/store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as React from 'react';

export interface SavedWallpaper {
  /** Key colour, for the colour theme built from the image. */
  seed: string;
  /** The image itself, small: the thumbnail in Settings. */
  preview: string;
  /** The image as seen through the glass: blurred and more saturated. */
  backdrop: string;
}

// Not accountKey: images already saved on devices are stored under this exact key.
const storageKey = (user: User) =>
  `gradiate-wallpaper:${user.platform}|${user.link}|${user.username}`;

// Every screen draws the backdrop, so loaded wallpapers are kept in memory.
const loaded = new Map<string, SavedWallpaper>();
const cacheKey = (user: User, version: number) => `${storageKey(user)}@${version}`;

/** Saves [wallpaper] and returns its version, for `user.wallpaperVersion`. */
export async function saveWallpaper(user: User, wallpaper: SavedWallpaper): Promise<number> {
  await AsyncStorage.setItem(storageKey(user), JSON.stringify(wallpaper));
  const version = Date.now();
  loaded.set(cacheKey(user, version), wallpaper);
  return version;
}

export async function deleteWallpaper(user: User): Promise<void> {
  loaded.delete(cacheKey(user, user.wallpaperVersion ?? 0));
  await AsyncStorage.removeItem(storageKey(user));
}

/** The user's saved wallpaper, or null while loading or when there is none. */
export function useSavedWallpaper(user: User | null): SavedWallpaper | null {
  const version = user?.wallpaperVersion ?? 0;
  const storage = user && version ? storageKey(user) : '';
  const id = user && version ? cacheKey(user, version) : '';
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    if (!id || loaded.has(id)) return;
    let alive = true;
    AsyncStorage.getItem(storage)
      .then((raw) => {
        if (!raw) return;
        loaded.set(id, JSON.parse(raw));
        if (alive) refresh();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, storage]);

  return loaded.get(id) ?? null;
}

/**
 * Browser code defining `processWallpaper(src)`, which resolves to a
 * SavedWallpaper. React Native can't read an image's pixels, so this runs in a
 * hidden WebView (or directly, in the web build): see wallpaper-processor.tsx.
 *
 * The web app blurs its wallpaper live with `blur(24px) saturate(1.6)`. On a phone
 * that pane covers the whole screen and never moves, so it is baked in here once
 * instead of being redone every frame. The blur is three box blurs, which is very
 * close to a gaussian, at half the size of a typical phone screen.
 */
export const PROCESS_WALLPAPER_JS = `
function processWallpaper(src) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onerror = function () {
      reject(new Error("Couldn't read that image. Try a JPG, PNG or WebP."));
    };
    img.onload = function () {
      try {
        var iw = img.naturalWidth, ih = img.naturalHeight;
        var draw = function (w, h) {
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w));
          canvas.height = Math.max(1, Math.round(h));
          var ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#111111';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return { canvas: canvas, ctx: ctx, w: canvas.width, h: canvas.height };
        };

        // Key colour: an average weighted towards the colourful pixels.
        var d = draw(48, 48).ctx.getImageData(0, 0, 48, 48).data;
        var r = 0, g = 0, b = 0, total = 0;
        for (var i = 0; i < d.length; i += 4) {
          var spread = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
          var weight = 0.05 + spread * spread;
          r += d[i] * weight;
          g += d[i + 1] * weight;
          b += d[i + 2] * weight;
          total += weight;
        }
        var hex = function (v) { return ('0' + Math.round(v / total).toString(16)).slice(-2); };
        var seed = '#' + hex(r) + hex(g) + hex(b);

        var ps = Math.min(1, 480 / Math.max(iw, ih));
        var preview = draw(iw * ps, ih * ps).canvas.toDataURL('image/jpeg', 0.85);

        var cover = Math.max(390 / iw, 844 / ih) * 1.12 / 2;
        var bg = draw(Math.min(1600, iw * cover), Math.min(1600, ih * cover));
        var image = bg.ctx.getImageData(0, 0, bg.w, bg.h);
        var px = image.data;
        var RADIUS = 12;
        var blurLine = function (start, step, n) {
          var line = new Float32Array(n);
          for (var k = 0; k < n; k++) line[k] = px[start + k * step];
          var at = function (j) { return line[j < 0 ? 0 : j >= n ? n - 1 : j]; };
          var sum = 0;
          for (var m = -RADIUS; m <= RADIUS; m++) sum += at(m);
          for (var q = 0; q < n; q++) {
            px[start + q * step] = sum / (RADIUS * 2 + 1);
            sum += at(q + RADIUS + 1) - at(q - RADIUS);
          }
        };
        for (var pass = 0; pass < 3; pass++) {
          for (var c = 0; c < 3; c++) {
            for (var y = 0; y < bg.h; y++) blurLine(y * bg.w * 4 + c, 4, bg.w);
            for (var x = 0; x < bg.w; x++) blurLine(x * 4 + c, bg.w * 4, bg.h);
          }
        }
        var SATURATION = 1.6;
        for (var p = 0; p < px.length; p += 4) {
          var luma = 0.213 * px[p] + 0.715 * px[p + 1] + 0.072 * px[p + 2];
          for (var ch = 0; ch < 3; ch++) px[p + ch] = luma + (px[p + ch] - luma) * SATURATION;
        }
        bg.ctx.putImageData(image, 0, 0);

        resolve({ seed: seed, preview: preview, backdrop: bg.canvas.toDataURL('image/jpeg', 0.95) });
      } catch (e) {
        reject(new Error("Couldn't process that image."));
      }
    };
    img.src = src;
  });
}`;
