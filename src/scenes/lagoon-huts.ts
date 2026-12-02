import { blend, clamp, cloudStrip, fbm, glow, gradient, hash, layer, mix, noise, smooth, type Col, type Scene } from "./kit";

/** A turquoise lagoon with thatched huts on stilts, a green peak behind, a palm swaying. */
export const lagoonHuts: Scene = {
  key: "lagoon-overwater-huts",
  label: "Lagoon Huts",
  swatch: [60, 220, 210],
  note: "Thatched huts on stilts over a turquoise lagoon, a green peak behind.",
  ground: "#03101a",
  build(W, H) {
    const L = layer(W, H);
    const HZ = Math.round(H * 0.46);
    const sky = gradient([[0, "#1d5fb0"], [0.6, "#4f9ad8"], [1, "#bfe3f2"]]);
    const c: Col = [0, 0, 0];
    // the island: a steep basalt peak left of centre, green to the waterline
    const px = W * 0.34;
    const peak = (x: number) => {
      const d = (x - px) / (W * 0.2);
      const body = Math.exp(-d * d * 1.6) * H * 0.3 + Math.exp(-(((x - px - W * 0.03) / (W * 0.035)) ** 2)) * H * 0.1;
      return HZ - body - 0.8 * fbm(x * 0.2, 1, 3) * smooth(0, H * 0.05, body);
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        if (y < HZ) {
          sky((y + 0.5) / HZ, c);
          L.rgb[k] = c[0], L.rgb[k + 1] = c[1], L.rgb[k + 2] = c[2];
          const top = peak(x + 0.5);
          if (y + 0.5 > top) {
            const up = clamp((HZ - y) / (H * 0.4));
            const tex = 0.7 + 0.6 * fbm(x * 0.25, y * 0.3, 4);
            // jungle low, bare cliffs near the top; a haze over it all
            const rock = smooth(0.45, 0.75, up) * smooth(0.45, 0.6, fbm(x * 0.15, y * 0.1, 3));
            const g: Col = [mix(0.05, 0.22, rock) * tex, mix(0.22, 0.2, rock) * tex, mix(0.12, 0.2, rock) * tex];
            const lit = clamp(0.5 + (peak(x - 0.5) - peak(x + 1.5)) * 0.3);
            for (let i = 0; i < 3; i++) L.rgb[k + i] = mix(g[i] * (0.7 + 0.6 * lit), [0.45, 0.6, 0.72][i], 0.3);
          }
        } else {
          // the lagoon: deep blue at the reef line, turquoise over the sand toward us
          const v = (y - HZ) / (H - HZ);
          const reef = smooth(0.02, 0.12, v);
          const sand = smooth(0.1, 1, v) * (0.85 + 0.3 * fbm(x * 0.05, y * 0.12, 3));
          L.rgb[k] = mix(0.05, mix(0.12, 0.55, sand), reef);
          L.rgb[k + 1] = mix(0.3, mix(0.62, 0.9, sand), reef);
          L.rgb[k + 2] = mix(0.55, mix(0.72, 0.78, sand), reef);
        }
      }
    }
    // the reef: a line of surf on the horizon
    for (let x = 0; x < W; x++) if (hash(x, 3) > 0.35) L.put(x, HZ, [0.85, 0.95, 0.98], 0.6);

    // huts along a walkway that curves out from the right
    const huts: [number, number, number][] = [];
    const n = Math.max(4, Math.round(W / 26));
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const x = mix(W * 0.98, W * 0.42, f);
      const y = mix(H * 0.78, HZ + H * 0.07, Math.pow(f, 0.8));
      huts.push([x, y, mix(1, 0.45, f)]);
    }
    const deckY = (x: number) => {
      const f = clamp((W * 0.98 - x) / (W * 0.56));
      return mix(H * 0.78, HZ + H * 0.07, Math.pow(f, 0.8));
    };
    // the walkway
    for (let x = Math.floor(W * 0.42); x < W; x++) {
      const y = Math.round(deckY(x) + 1);
      L.put(x, y, [0.42, 0.3, 0.2]);
      if (x % 4 === 0) for (let j = 1; j < 3; j++) L.put(x, y + j, [0.2, 0.14, 0.1]);
    }
    const shadows: number[] = [];
    for (const [hx, hy, s] of huts.slice().reverse()) {
      const w = Math.max(5, Math.round(W * 0.06 * s)), wh = Math.max(2, Math.round(w * 0.32)), rh = Math.max(3, Math.round(w * 0.45));
      const left = Math.round(hx - w / 2), base = Math.round(hy);
      // stilts, and the hut's shadow on the water
      for (let x = left + 1; x < left + w; x += Math.max(2, Math.round(w / 3))) for (let y = base; y < base + Math.max(2, wh); y++) L.put(x, y, [0.18, 0.12, 0.08]);
      for (let x = left - 1; x < left + w + 2; x++) for (let y = base + 1; y < base + 1 + Math.max(2, wh); y++) if (x >= 0 && x < W && y < H) shadows.push(y * W + x);
      // walls, with a dark doorway facing us
      for (let y = base - wh; y < base; y++)
        for (let x = left; x < left + w; x++) {
          const door = Math.abs(x + 0.5 - hx) < w * 0.12 && y > base - wh + 0.4 * wh;
          L.put(x, y, door ? [0.06, 0.04, 0.03] : [0.55, 0.4, 0.26]);
        }
      // the thatch: a hipped roof, sunlit on the left, straw streaks
      for (let y = base - wh - rh; y < base - wh; y++) {
        const f = (y - (base - wh - rh) + 1) / rh;
        const half = w / 2 + 1 - (1 - f) * (w / 2 - 0.5);
        for (let x = Math.floor(hx - half); x <= hx + half; x++) {
          const streak = 0.8 + 0.3 * hash(x, 7) * (0.6 + 0.4 * hash(y, x));
          const lit = x < hx ? 1 : 0.72;
          L.put(x, y, [0.82 * streak * lit, 0.66 * streak * lit, 0.38 * streak * lit]);
        }
      }
    }
    // a palm leaning in from the left foreground
    const baseX = W * 0.06, topY = H * 0.12;
    for (let y = H - 1; y > topY; y--) {
      const f = (H - y) / (H - topY);
      const x = baseX + Math.pow(f, 1.6) * W * 0.12;
      const w = mix(2.2, 1, f);
      for (let dx = -w; dx <= w; dx++) L.put(Math.round(x + dx), y, (y + Math.round(dx)) % 3 ? [0.32, 0.22, 0.14] : [0.2, 0.13, 0.08]);
    }
    const crownX = baseX + W * 0.12, crownY = topY;
    const fronds = Array.from({ length: 9 }, (_, i) => [-2.7 + (i / 8) * 3.1 + (hash(i, 2) - 0.5) * 0.3, H * (0.16 + 0.1 * hash(i, 4))]);
    const clouds = cloudStrip(W * 3, Math.round(HZ * 0.1), Math.round(HZ * 0.62), W * 0.06, 0.5, 21);

    return (t, rgb) => {
      rgb.set(L.rgb);
      // fair-weather clouds drifting behind the peak
      const shift = t * 0.7;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        for (let x = 0; x < W; x++) {
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i];
          if (cv < 0.02 || y + 0.5 > peak(x + 0.5)) continue;
          const l = clouds.light[i];
          blend(rgb, y * W + x, mix(0.72, 1, l), mix(0.8, 1, l), mix(0.9, 1, l), cv * 0.95);
        }
      }
      // light dancing on the shallows, and the peak's reflection broken by ripples
      for (let y = HZ + 1; y < H; y++) {
        const v = (y - HZ) / (H - HZ);
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const cell = noise(x * 0.25 + t * 0.35, y * 0.5 - t * 0.2) + noise(x * 0.31 - t * 0.3, y * 0.45 + t * 0.25 + 9);
          const s = smooth(1.32, 1.55, cell) * (0.1 + 0.3 * v);
          if (s > 0.01) glow(rgb, k, s * 0.8, s, s * 0.95);
          // the peak upside down, faint, only near the horizon
          if (v < 0.25) {
            const sy = Math.round(2 * HZ - y + Math.sin(x * 0.3 + t * 1.5));
            if (sy >= 0 && sy < HZ && sy + 0.5 > peak(x + 0.5)) blend(rgb, k, 0.05, 0.25, 0.25, 0.4 * (1 - v * 4));
          }
        }
      }
      for (const k of shadows) blend(rgb, k, 0.02, 0.22, 0.32, 0.45);
      // the palm's fronds, swaying
      for (let i = 0; i < fronds.length; i++) {
        const [ang0, len] = fronds[i];
        const ang = ang0 + 0.08 * Math.sin(t * 0.9 + i) + 0.05 * Math.sin(t * 2.1 + i * 2);
        for (let j = 0; j < len; j++) {
          const f = j / len;
          const x = crownX + Math.cos(ang) * j * 1.1;
          const y = crownY + Math.sin(ang) * j * 0.9 + f * f * len * 0.35;
          const w = Math.sin(f * Math.PI) * 2.2;
          for (let s = -w; s <= w; s += 1) {
            const xx = Math.round(x - Math.sin(ang) * s), yy = Math.round(y + Math.cos(ang) * s);
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const g = 0.75 + 0.25 * Math.sign(s) * 0.5;
            blend(rgb, yy * W + xx, 0.1 * g, 0.38 * g, 0.12 * g, 0.95);
          }
        }
      }
      for (let y = Math.floor(crownY) - 1; y < crownY + 2; y++) for (let x = Math.floor(crownX) - 1; x < crownX + 2; x++) if (x >= 0 && y >= 0) blend(rgb, y * W + x, 0.25, 0.18, 0.08, 1);
    };
  },
};
