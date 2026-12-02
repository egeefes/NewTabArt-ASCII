/**
 * Shared toolkit for the scenes: noise, easing, colour helpers, and the step that turns a frame of
 * colours into characters.
 *
 * A scene paints a colour per cell (0–1 RGB, on a grid of square cells). The player then picks a
 * character for each cell from how bright it is, in the chosen look (ASCII letters or dots), dithers
 * between neighbouring characters with a 4×4 Bayer pattern so gradients don't band, and snaps the
 * colour to a small palette so every (character, colour) pair can be drawn once and reused.
 */

// ── numbers ──────────────────────────────────────────────────────

export const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 below a, 1 above b, a smooth S between (a > b flips it). */
export const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** A repeatable random number in [0, 1) for a pair of integers. */
export function hash(x: number, y: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise. */
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Layered noise: `octaves` copies, each twice as fine and half as strong. */
export function fbm(x: number, y: number, octaves = 4) {
  let s = 0, n = 0, amp = 0.5, f = 1;
  for (let i = 0; i < octaves; i++) {
    s += amp * noise(x * f + i * 17.3, y * f - i * 9.1);
    n += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / n;
}

// ── colour ───────────────────────────────────────────────────────

export type Col = [number, number, number];

export const hex = (s: string): Col => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as Col;

/** A vertical gradient: stops as [position 0–1, "#rrggbb"]. Writes into `out`. */
export function gradient(stops: [number, string][]) {
  const s = stops.map(([p, c]) => [p, ...hex(c)] as [number, number, number, number]);
  return (v: number, out: Col) => {
    let i = 1;
    while (i < s.length - 1 && v > s[i][0]) i++;
    const a = s[i - 1], b = s[i];
    const k = clamp((v - a[0]) / (b[0] - a[0] || 1));
    out[0] = mix(a[1], b[1], k);
    out[1] = mix(a[2], b[2], k);
    out[2] = mix(a[3], b[3], k);
    return out;
  };
}

// ── a scene ──────────────────────────────────────────────────────

/** Paints one frame: a colour per cell into rgb (3 floats a cell, row by row) at `t` seconds. */
export type Paint = (t: number, rgb: Float32Array) => void;

export interface Scene {
  key: string;
  label: string;
  /** The dot beside its name in the list. */
  swatch: [number, number, number];
  /** One line saying what you see. */
  note: string;
  /** Redraws a second. */
  fps?: number;
  /** Background colour behind the characters. */
  ground: string;
  /** A fixed grid (cols, rows), scaled to cover the screen. Without one, the grid fits the screen. */
  size?: [number, number];
  /**
   * Lays the scene out for a grid of W × H square cells (everything that doesn't move is worked
   * out here, once) and returns the per-frame painter.
   */
  build(W: number, H: number): Paint;
}

/**
 * A layer that holds the parts of a scene that never move. A frame starts from a copy of it
 * (one fast memory copy), then paints only what moves on top.
 */
export function layer(W: number, H: number) {
  const rgb = new Float32Array(W * H * 3);
  return {
    rgb,
    /** Blend a colour over a cell, `a` of the way. */
    put(x: number, y: number, c: Col | number[], a = 1) {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const k = ((y | 0) * W + (x | 0)) * 3;
      rgb[k] += (c[0] - rgb[k]) * a;
      rgb[k + 1] += (c[1] - rgb[k + 1]) * a;
      rgb[k + 2] += (c[2] - rgb[k + 2]) * a;
    },
  };
}

/**
 * A conifer standing at (cx, by) (cells), h tall and hw half-wide at its foot: a spire that widens
 * in tiers of branches. `lit` picks the colour where light catches it (0–1 across its right flank).
 */
export function pine(
  put: (x: number, y: number, c: Col, a?: number) => void,
  cx: number, by: number, h: number, hw: number,
  dark: Col, edge?: (side: number, up: number) => Col | null,
) {
  const tiers = Math.max(3, Math.round(h / 3.2));
  for (let y = Math.floor(by - h); y <= by; y++) {
    const dy = y + 0.5 - (by - h);
    if (dy < 0) continue;
    const tier = (dy / h) * tiers;
    const half = (dy / h) * hw * (0.55 + 0.7 * (tier - Math.floor(tier))) + 0.3;
    for (let x = Math.floor(cx - half - 1); x <= cx + half + 1; x++) {
      const ex = x + 0.5 - cx;
      if (Math.abs(ex) > half) continue;
      const lit = edge?.(ex / Math.max(half, 0.5), 1 - dy / h);
      put(x, y, lit ?? dark);
    }
  }
  // the trunk under the lowest branches
  for (let y = Math.floor(by); y < by + Math.max(1, h * 0.08); y++) put(Math.floor(cx), y, dark);
}

/** Blend a colour over cell k of a frame, `a` of the way. */
export function blend(rgb: Float32Array, k: number, r: number, g: number, b: number, a: number) {
  const i = k * 3;
  rgb[i] += (r - rgb[i]) * a;
  rgb[i + 1] += (g - rgb[i + 1]) * a;
  rgb[i + 2] += (b - rgb[i + 2]) * a;
}

/** Add light to cell k of a frame. */
export function glow(rgb: Float32Array, k: number, r: number, g: number, b: number) {
  const i = k * 3;
  rgb[i] += r;
  rgb[i + 1] += g;
  rgb[i + 2] += b;
}

// ── characters ───────────────────────────────────────────────────

/** The looks: characters from darkest to brightest, and roughly how much of its cell each one inks. */
export const LOOKS = [
  // ASCII letters ink little of their cell, so brightness picks them along a curve (gamma) that
  // keeps darker areas sparse, as in classic ASCII art.
  { name: "ASCII", glyphs: " .:-=+*#%@", cover: [0, 0.05, 0.08, 0.09, 0.14, 0.16, 0.18, 0.32, 0.3, 0.42], gamma: 1.35 },
  { name: "Dots", glyphs: " ·•●", cover: [0, 0.3, 0.6, 1], gamma: 1 },
] as const;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.47);

/**
 * Turns frames of colours into characters and palette colours for one look. The palette is
 * worked out from the scene itself (sampled from a few frames, then cut down to `size` colours).
 */
export function shader(look: number, W: number, H: number) {
  const L = LOOKS[look] ?? LOOKS[0];
  const cover = L.cover;
  const top = L.glyphs.length - 1;
  const gamma = L.gamma;
  const N = W * H;

  // How a cell's colour is drawn: its character, and its colour brightened to make up for a small
  // character (shadows stay dim so they don't glitter). Everything that depends only on a cell's
  // brightness is looked up in tables (1024 steps) rather than worked out per cell.
  const LEVEL = new Float32Array(1024), POS = new Float32Array(1024), MUL = new Float32Array(1024);
  for (let q = 0; q < 1024; q++) {
    const peak = Math.max(q / 1023, 0.004);
    const level = clamp(0.04 + 0.96 * Math.pow(peak, 0.85) * 0.95);
    LEVEL[q] = level;
    POS[q] = (gamma === 1 ? level : Math.pow(level, gamma)) * top;
    // letters keep close to the true colour, lifted a little so thin ones still show
    MUL[q] = Math.min(2.6, Math.pow(peak, -0.5)) * (0.75 + 0.25 * smooth(0.1, 0.6, level));
  }
  const shade = (rgb: Float32Array, k: number, x: number, y: number, out: Col): number => {
    const r = rgb[k * 3], g = rgb[k * 3 + 1], b = rgb[k * 3 + 2];
    const peak = r > g ? (r > b ? r : b) : g > b ? g : b;
    if (peak < 0.004) return 0;
    const q = peak >= 1 ? 1023 : (peak * 1023) | 0;
    let step = Math.round(POS[q] + BAYER[(y & 3) * 4 + (x & 3)]);
    step = step < 0 ? 0 : step > top ? top : step;
    if (step === 0) return 0;
    let s: number;
    if (gamma === 1) {
      // Dots: small dots drawn brighter to make up their size; the darkest stay dim so shadows stay deep.
      const level = LEVEL[q];
      const want = Math.min(1, (level + 0.06) / cover[step]);
      s = ((0.3 + 0.7 * want) * (0.4 + 0.6 * smooth(0.14, 0.5, level))) / peak;
    } else s = MUL[q];
    out[0] = r * s > 1 ? 1 : r * s;
    out[1] = g * s > 1 ? 1 : g * s;
    out[2] = b * s > 1 ? 1 : b * s;
    return step;
  };

  let palette: Col[] = [[1, 1, 1]];
  let lut = new Uint8Array(32768).fill(255);
  const nearest = (c: Col) => {
    const key = (Math.min(31, (c[0] * 31.99) | 0) << 10) | (Math.min(31, (c[1] * 31.99) | 0) << 5) | Math.min(31, (c[2] * 31.99) | 0);
    const hit = lut[key];
    if (hit !== 255) return hit;
    let best = 0, bd = 1e9;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const dr = p[0] - c[0], dg = p[1] - c[1], db = p[2] - c[2];
      const d = 0.3 * dr * dr + 0.5 * dg * dg + 0.2 * db * db;
      if (d < bd) (bd = d), (best = i);
    }
    return (lut[key] = best);
  };

  const c: Col = [0, 0, 0];
  return {
    /** Sample a frame's colours toward the palette (call on a few frames, then `finish`). */
    samples: [] as number[],
    sample(rgb: Float32Array) {
      for (let k = 0; k < N; k += 3) {
        const x = k % W, y = (k / W) | 0;
        if (shade(rgb, k, x, y, c)) this.samples.push(c[0], c[1], c[2]);
      }
    },
    /** The palette as CSS colours (after `finish`). */
    palette: [] as string[],
    finish(size = 56) {
      palette = medianCut(this.samples, size);
      lut = new Uint8Array(32768).fill(255);
      this.samples = [];
      this.palette = palette.map(([r, g, b]) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`);
      return this.palette;
    },
    /** The look's characters, darkest first (index 0 is a space). */
    glyphs: Array.from(L.glyphs),
    /** A frame's characters (as indices into `glyphs`, 0 for blank) and palette indices. */
    run(rgb: Float32Array, chars: Uint8Array, color: Uint8Array) {
      for (let y = 0, k = 0; y < H; y++) {
        for (let x = 0; x < W; x++, k++) {
          const step = shade(rgb, k, x, y, c);
          chars[k] = step;
          color[k] = step === 0 ? 0 : nearest(c);
        }
      }
    },
  };
}

/** Cut a cloud of colours (flat r,g,b list) down to `size` representative colours. */
function medianCut(flat: number[], size: number): Col[] {
  const n = flat.length / 3;
  if (n === 0) return [[1, 1, 1]];
  let boxes: Uint32Array[] = [Uint32Array.from({ length: n }, (_, i) => i)];
  const range = (box: Uint32Array) => {
    const lo = [1, 1, 1], hi = [0, 0, 0];
    for (const i of box) {
      for (let c = 0; c < 3; c++) {
        const v = flat[i * 3 + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    }
    // Green is weighted most: the eye separates it best.
    const w = [(hi[0] - lo[0]) * 0.9, (hi[1] - lo[1]) * 1.1, (hi[2] - lo[2]) * 0.8];
    const axis = w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2;
    return { axis, span: w[axis] * Math.sqrt(box.length) };
  };
  while (boxes.length < size) {
    let pick = -1, best = 0, axis = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      const r = range(b);
      if (r.span > best) (best = r.span), (pick = i), (axis = r.axis);
    });
    if (pick < 0 || best < 0.01) break;
    const box = Array.from(boxes[pick]).sort((a, b) => flat[a * 3 + axis] - flat[b * 3 + axis]);
    const mid = box.length >> 1;
    boxes.splice(pick, 1, Uint32Array.from(box.slice(0, mid)), Uint32Array.from(box.slice(mid)));
  }
  return boxes.map((box) => {
    const s = [0, 0, 0];
    for (const i of box) for (let c = 0; c < 3; c++) s[c] += flat[i * 3 + c];
    return s.map((v) => v / box.length) as Col;
  });
}

// ── clouds and water ─────────────────────────────────────────────

/**
 * A strip of cloud `CW` cells wide that wraps seamlessly, for drifting across the sky: cover (0–1)
 * and light (1 on tops, which face the sky, 0 on undersides) per cell, for rows from `top` to
 * `bottom`. `scale` sets how big the clouds are; `amount` how much of the sky they cover (0–1).
 */
export function cloudStrip(CW: number, top: number, bottom: number, scale: number, amount: number, seed = 0) {
  const rows = Math.max(1, bottom - top);
  const cover = new Float32Array(CW * rows), light = new Float32Array(CW * rows);
  const at = (x: number, y: number) => fbm(x / scale + seed, (y / scale) * 2.2 + seed * 0.7, 5);
  // blended across the seam, so the strip wraps without a join
  const ramp = Math.min(CW / 3, scale * 3);
  const f = (x: number, y: number) => {
    const w = smooth(CW - ramp, CW, x);
    return at(x, y) * (1 - w) + at(x - CW, y) * w;
  };
  const cut = 1 - amount * 0.55 - 0.2;
  for (let y = 0; y < rows; y++) {
    // thinner toward the edges of the band
    const edge = Math.sin(((y + 0.5) / rows) * Math.PI);
    for (let x = 0; x < CW; x++) {
      const d = f(x, y) * (0.75 + 0.25 * edge);
      cover[y * CW + x] = smooth(cut, cut + 0.12, d);
      light[y * CW + x] = clamp(0.5 + (d - f(x, y + 1.5)) * 7);
    }
  }
  return { CW, top, rows, cover, light };
}

/**
 * Water that mirrors what's above it: rows from the horizon `hz` down are painted from the rows
 * above it in the same frame, broken up by ripples (call it after everything above is painted).
 * `still` near 1 is glassy (a salt flat); lower values ripple more. `tint` is the water's own colour,
 * mixed in more toward the viewer.
 */
export function mirror(
  rgb: Float32Array, W: number, H: number, hz: number, t: number,
  { still = 0.6, tint = [0.02, 0.06, 0.12] as Col | number[], reflect = 0.8, from = 0, to = W } = {},
) {
  for (let y = hz; y < H; y++) {
    const dz = y - hz + 0.5;
    const near = dz / (H - hz);
    const amp = (1 - still) * (0.6 + dz * 0.18);
    const keep = reflect * (1 - 0.35 * near);
    const own = 0.25 + 0.6 * near * (1 - still * 0.6);
    for (let x = from; x < to; x++) {
      const wob = amp * (Math.sin(y * 1.9 + t * 1.6 + x * 0.05) + 0.6 * (noise(x * 0.12 + t * 0.3, y * 0.7 - t * 0.5) - 0.5));
      let sy = Math.round(hz - dz - (1 - still) * 1.5 * Math.sin(x * 0.07 + y * 0.9 - t * 1.1));
      sy = sy < 0 ? 0 : sy > hz - 1 ? hz - 1 : sy;
      let sx = Math.round(x + wob);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const s = (sy * W + sx) * 3, k = (y * W + x) * 3;
      rgb[k] = rgb[s] * keep + tint[0] * own;
      rgb[k + 1] = rgb[s + 1] * keep + tint[1] * own;
      rgb[k + 2] = rgb[s + 2] * keep + tint[2] * own;
    }
  }
}
