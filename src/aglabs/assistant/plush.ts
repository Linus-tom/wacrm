// AG LABS: Pelúcia rendering, ported from bloub (MIT,
// github.com/NorbertBodziony/bloub, src/plush/tint.ts and slices.ts).
//
// A plush body is a grey felt photo per shape (public/aglabs/plush),
// tinted to the chosen color once per (shape, color) on a canvas and
// kept as an object URL: nothing is filtered while rendering, so a
// still avatar costs one <image>. The eyes are a felt pad laid on each
// eye capsule in slices, never stretched (stretched felt streaks).
import { PAD_K } from "./avatar-data";

export const PLUSH_BASE = "/aglabs/plush";

/** Median grey of a body: the requested color lands on it (bloub GRIS). */
const GREY = 0.55;
/** bloub's fitted curve: gamma deepens the fibre gaps, sheen lifts the lit fibres. */
const TINT = { gamma: 0.6, sheen: 0.08 };

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** For each grey 0..255, the RGB it becomes for `hex`. Pure. */
export function tintRamp(hex: string): Uint8ClampedArray {
  const n = Number.parseInt(hex.slice(1), 16);
  const ink = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => lin(c / 255));
  const mid = lin(GREY);
  const out = new Uint8ClampedArray(256 * 3);
  for (let g = 0; g < 256; g++) {
    const k = (lin(g / 255) / mid) ** TINT.gamma;
    const lift = TINT.sheen * Math.max(0, (g / 255 - GREY) / (1 - GREY)) ** 2;
    for (let c = 0; c < 3; c++) {
      const v = Math.min(1, ink[c] * k);
      out[g * 3 + c] = Math.round(srgb(v + (1 - v) * lift) * 255);
    }
  }
  return out;
}

// Small LRU of tinted bodies. The studio tints every shape in the chosen
// color, so clicking through colors would otherwise pile up blobs.
const MAX_BODIES = 48;
interface Body {
  pending: Promise<string>;
  url: string | null;
}
const bodies = new Map<string, Body>();
const keyOf = (file: string, hex: string) => `${file} ${hex.toLowerCase()}`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`plush: missing ${src}`));
    img.src = src;
  });
}

async function paint(file: string, hex: string): Promise<string> {
  const img = await loadImage(`${PLUSH_BASE}/${file}.webp`);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("plush: no 2d context");
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const ramp = tintRamp(hex);
  const px = data.data;
  // The body is grey (R = G = B), so red alone indexes the ramp.
  for (let i = 0; i < px.length; i += 4) {
    const g = px[i] * 3;
    px[i] = ramp[g];
    px[i + 1] = ramp[g + 1];
    px[i + 2] = ramp[g + 2];
  }
  ctx.putImageData(data, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
  if (!blob) throw new Error("plush: encode failed");
  return URL.createObjectURL(blob);
}

/** The tinted body if it is already painted, to render without a flash. */
export function readyBody(file: string, hex: string): string | null {
  return bodies.get(keyOf(file, hex))?.url ?? null;
}

/** Object URL of `file` tinted to `hex`, painted once. Browser only. */
export function tintedBody(file: string, hex: string): Promise<string> {
  const key = keyOf(file, hex);
  const hit = bodies.get(key);
  if (hit) {
    bodies.delete(key);
    bodies.set(key, hit);
    return hit.pending;
  }
  const body: Body = { pending: paint(file, hex), url: null };
  body.pending.then(
    (url) => (body.url = url),
    // A failure is not cached: the next render tries again.
    () => bodies.delete(key)
  );
  bodies.set(key, body);
  while (bodies.size > MAX_BODIES) {
    const [oldKey, old] = bodies.entries().next().value as [string, Body];
    bodies.delete(oldKey);
    // Painted <image>s keep their pixels after the URL is revoked.
    void old.pending.then(URL.revokeObjectURL, () => undefined);
  }
  return body.pending;
}

export interface PadPiece {
  src: "x" | "y";
  x: number;
  y: number;
  w: number;
  h: number;
  viewBox: string;
}

/** One straight section, in short sides (bloub BARRE). */
const BAR = 0.5;
/** Beyond this many sections per side they stretch instead (bloub BARRES). */
const BARS = 3;

/** Pieces of the felt pad laid on a capsule `w` x `h`, centred at 0 (bloub padPieces). */
export function padPieces(w: number, h: number): PadPiece[] {
  const short = Math.min(w, h);
  const alongX = w >= h;
  const e = (Math.max(w, h) - short) / 2;
  const [Sa, Sb] = alongX ? [PAD_K.w * short, PAD_K.h * short] : [PAD_K.h * short, PAD_K.w * short];
  const L = BAR * short;
  const T = Sa + 2 * L;
  const piece = (a0: number, a1: number, i0: number, i1: number): PadPiece =>
    alongX
      ? { src: "x", x: a0, y: -Sb / 2, w: a1 - a0, h: Sb, viewBox: `${i0 / T} 0 ${(i1 - i0) / T} 1` }
      : { src: "y", x: -Sb / 2, y: a0, w: Sb, h: a1 - a0, viewBox: `0 ${i0 / T} 1 ${(i1 - i0) / T}` };
  const out: PadPiece[] = [];
  const pair = (a0: number, a1: number, i0: number, i1: number) => {
    out.push(piece(a0, a1, i0, i1));
    out.push(piece(-a1, -a0, T - i1, T - i0));
  };
  const P = Math.max(L, e / BARS);
  if (P === L) pair(-e - Sa / 2, Math.min(-e + L, 0), 0, Sa / 2 + Math.min(e, L));
  else pair(-e - Sa / 2, -e, 0, Sa / 2);
  for (let k = P === L ? 1 : 0; k * P < e - 1e-9 * short; k++) {
    const a0 = -e + k * P;
    const a1 = Math.min(a0 + P, 0);
    const i0 = Sa / 2 + (k % 2) * L;
    pair(a0, a1, i0, i0 + ((a1 - a0) / P) * L);
  }
  return out;
}
