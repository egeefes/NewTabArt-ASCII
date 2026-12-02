import { blend, clamp, cloudStrip, fbm, gradient, hash, layer, mix, noise, pine, smooth, type Col, type Scene } from "./kit";

/** Sheer granite walls over a pine valley, a tall waterfall plunging between them into its mist. */
export const graniteFalls: Scene = {
  key: "granite-valley-falls",
  label: "Granite Falls",
  swatch: [190, 205, 220],
  note: "Sheer granite walls over a pine valley, a waterfall plunging into its mist.",
  ground: "#0a0d10",
  build(W, H) {
    const L = layer(W, H);
    const sky = gradient([[0, "#2c66b2"], [0.8, "#88b4dc"], [1, "#c6dcea"]]);
    const c: Col = [0, 0, 0];
    const FALL = W * 0.58; // the waterfall's line
    // the left wall: a massive sheer face; the right: a rounded dome, both cut by the fall's notch
    const wallTop = (x: number) => {
      const u = x / W;
      const left = H * (0.08 + 0.1 * smooth(0.05, 0.42, u)) + H * 0.02 * fbm(x * 0.05, 1, 3);
      const dome = H * (0.12 + 0.35 * Math.pow(Math.abs(u - 0.82) / 0.22, 2));
      const notch = H * 0.35 * Math.exp(-(((x - FALL) / (W * 0.05)) ** 2));
      return Math.min(u < 0.6 ? left + notch : 1e9, u > 0.56 ? dome + notch * 0.6 : 1e9, H * 0.42);
    };
    const floorY = H * 0.68;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        sky(clamp((y + 0.5) / (H * 0.45)), c);
        L.rgb[k] = c[0], L.rgb[k + 1] = c[1], L.rgb[k + 2] = c[2];
        const top = wallTop(x + 0.5);
        if (y + 0.5 > top && y < floorY + 4) {
          // pale granite streaked by long dark water stains; the dome's face catches the sun
          const streak = fbm(x * 0.25, y * 0.02, 4);
          const stain = smooth(0.55, 0.7, streak) * 0.45;
          const lit = x > FALL ? 1.05 : 0.85 + 0.15 * smooth(W * 0.4, 0, x);
          const tex = (0.78 + 0.25 * fbm(x * 0.4, y * 0.3, 2)) * lit;
          const g = (1 - stain) * tex;
          // further down, the haze of the valley
          const haze = smooth(H * 0.3, floorY, y) * 0.25;
          L.rgb[k] = mix(0.72 * g, 0.6, haze), L.rgb[k + 1] = mix(0.7 * g, 0.66, haze), L.rgb[k + 2] = mix(0.66 * g, 0.72, haze);
        }
      }
    }
    // the valley floor: a dark pine forest and a meadow with a river winding through
    for (let y = Math.floor(floorY); y < H; y++)
      for (let x = 0; x < W; x++) {
        const s = 0.6 + 0.6 * fbm(x * 0.2, y * 0.4, 3);
        L.put(x, y, [0.25 * s, 0.38 * s, 0.14 * s]);
        const river = Math.abs(x - W * (0.55 + 0.15 * Math.sin(y * 0.15))) < 1.5 + (y - floorY) * 0.12;
        if (river && y > floorY + 3) L.put(x, y, [0.5, 0.65, 0.75]);
      }
    const pines: [number, number, number][] = [];
    for (let i = 0; i < W / 3; i++) {
      const x = hash(i, 1) * W;
      const near = hash(i, 2);
      if (near < 0.6 && Math.abs(x - W * (0.55 + 0.15 * Math.sin((floorY + 6) * 0.15))) < 4) continue;
      pines.push([x, floorY + 2 + near * H * 0.26, H * (0.05 + 0.18 * near * near)]);
    }
    pines.sort((a, b) => a[1] - b[1]);
    for (const [x, by, h] of pines) pine(L.put, x, by, h, h * 0.26, [0.04, 0.12, 0.07], (side) => (side > 0.5 ? [0.1, 0.26, 0.12] : null));
    const clouds = cloudStrip(W * 3, Math.round(H * 0.02), Math.round(H * 0.25), W * 0.06, 0.35, 17);
    const lip = wallTop(FALL); // where the water goes over
    const bottom = floorY + 2;

    return (t, rgb) => {
      rgb.set(L.rgb);
      const shift = t * 0.6;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        for (let x = 0; x < W; x++) {
          if (y + 0.5 > wallTop(x + 0.5)) continue;
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i];
          if (cv < 0.02) continue;
          const l = clouds.light[i];
          blend(rgb, y * W + x, mix(0.75, 1, l), mix(0.78, 1, l), mix(0.86, 1, l), cv);
        }
      }
      // the fall: white water streaming down, widening, streaked with faster threads
      for (let y = Math.floor(lip); y < bottom; y++) {
        const f = (y - lip) / (bottom - lip);
        const half = 1.2 + f * 2.8;
        const sway = Math.sin(y * 0.15 + t * 0.8) * 0.4 * f;
        for (let x = Math.floor(FALL - half - 1); x <= FALL + half + 1; x++) {
          const dx = Math.abs(x + 0.5 - FALL - sway) / half;
          if (dx > 1.15) continue;
          const thread = noise(x * 1.3, y * 0.18 - t * 4.5) * 0.6 + noise(x * 2.1 + 5, y * 0.3 - t * 6.5) * 0.4;
          const a = smooth(1.15, 0.5, dx) * (0.55 + 0.45 * thread);
          blend(rgb, y * W + x, 0.95, 0.97, 1, clamp(a));
        }
      }
      // spray rising from the plunge pool
      const R = W * 0.07;
      for (let y = Math.floor(bottom - R * 0.8); y < bottom + R * 0.5; y++)
        for (let x = Math.floor(FALL - R * 1.6); x < FALL + R * 1.6; x++) {
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const d = Math.hypot((x + 0.5 - FALL) / 1.6, (y + 0.5 - bottom) * 1.3) / R;
          if (d > 1) continue;
          const m = (1 - d) * smooth(0.3, 0.7, fbm(x * 0.15 - t * 0.2, y * 0.15 + t * 0.4, 3));
          blend(rgb, y * W + x, 0.9, 0.93, 0.96, m * 0.8);
        }
    };
  },
};
