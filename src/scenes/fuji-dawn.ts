import { blend, clamp, cloudStrip, fbm, glow, gradient, hash, layer, mirror, mix, noise, smooth, type Col, type Scene } from "./kit";

/** A snow-capped volcano at first light, mirrored in a still lake, mist drifting, birds crossing. */
export const fujiDawn: Scene = {
  key: "fuji-dawn-lake",
  label: "Fuji Dawn",
  swatch: [245, 160, 170],
  note: "A snow-capped volcano at first light, mirrored in a still lake as mist drifts.",
  ground: "#0d0a18",
  build(W, H) {
    const L = layer(W, H);
    const HZ = Math.round(H * 0.6);
    const sky = gradient([[0, "#141a3c"], [0.35, "#3d3a6e"], [0.62, "#a6688a"], [0.82, "#f09a86"], [1, "#ffd29a"]]);
    const c: Col = [0, 0, 0];
    const cx = W * 0.5;
    const SUN = [W * 0.8, HZ - 1];
    // the cone: concave flanks, a small flat summit
    const peakH = H * 0.42;
    const halfW = Math.max(W * 0.32, H * 0.55);
    const cone = (x: number) => {
      const d = Math.abs(x - cx) / halfW;
      const f = d < 0.05 ? 1 - d * 0.3 : Math.pow(Math.max(0, 1 - (d - 0.04) / 0.96), 1.9);
      return HZ - peakH * f - 0.6 * (noise(x * 0.4, 3) - 0.5);
    };
    for (let y = 0; y < HZ; y++) {
      for (let x = 0; x < W; x++) {
        sky((y + 0.5) / HZ, c);
        // the glow where the sun is about to rise
        const dx = (x + 0.5 - SUN[0]) / W, dy = (y + 0.5 - SUN[1]) / H;
        const g = Math.exp(-Math.sqrt(dx * dx * 3 + dy * dy * 9) * 4);
        const k = (y * W + x) * 3;
        L.rgb[k] = c[0] + 0.5 * g, L.rgb[k + 1] = c[1] + 0.35 * g, L.rgb[k + 2] = c[2] + 0.15 * g;
        const top = cone(x + 0.5);
        if (y + 0.5 > top) {
          const depth = (y + 0.5 - top) / peakH;
          const height = (HZ - (y + 0.5)) / peakH;
          // the snowline, ragged with gullies running down
          const gully = fbm(x * 0.35, 2.1, 3);
          const snow = smooth(0.52 + 0.22 * gully, 0.6 + 0.22 * gully, height) * smooth(0.6, 0.25, depth * 2.5 - height);
          // light from the right (the sunrise side)
          const side = clamp(0.5 + (x + 0.5 - cx) / halfW);
          const rock: Col = [mix(0.12, 0.25, side), mix(0.11, 0.17, side), mix(0.25, 0.32, side)];
          const tex = 0.85 + 0.3 * fbm(x * 0.3, y * 0.15, 3);
          const sn: Col = [mix(0.65, 1, side), mix(0.62, 0.82, side), mix(0.8, 0.82, side)];
          // a haze toward the foot
          const haze = smooth(0.35, 0, height) * 0.45;
          for (let i = 0; i < 3; i++) L.rgb[k + i] = mix(mix(rock[i] * tex, sn[i], snow), [0.55, 0.42, 0.55][i], haze);
        }
        // the far shore: a low dark band of forest under the mountain
        const shore = HZ - 1.5 - 2.5 * fbm(x * 0.08, 9, 3) - (x < W * 0.25 ? 4 * smooth(W * 0.25, 0, x) : 0);
        if (y + 0.5 > shore) {
          const s = 0.7 + 0.5 * hash(x, y);
          L.put(x, y, [0.06 * s, 0.05 * s, 0.1 * s]);
        }
      }
    }
    // reeds in the near left corner, upright in the still water (painted after the mirror)
    const reeds: number[] = [];
    for (let i = 0; i < W * 0.12; i++) {
      const x = Math.floor(hash(i, 5) * W * 0.22);
      const h = 4 + hash(i, 6) * H * 0.18;
      reeds.push(x, h, hash(i, 7) * 6.28);
    }
    const clouds = cloudStrip(W * 3, Math.round(H * 0.06), Math.round(HZ * 0.55), W * 0.08, 0.45, 3);
    // birds: a loose V crossing slowly
    const birds = Array.from({ length: 7 }, (_, i) => [i === 0 ? 0 : Math.ceil(i / 2) * 2.5, i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.3]);

    return (t, rgb) => {
      rgb.set(L.rgb);
      // thin cloud lit pink from below, drifting
      const shift = t * 0.6;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        for (let x = 0; x < W; x++) {
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i] * 0.85;
          if (cv < 0.02) continue;
          const k = y * W + x;
          if (rgb[k * 3 + 2] < 0.2 && y > HZ * 0.4) continue; // behind the mountain
          const l = clouds.light[i];
          blend(rgb, k, mix(1, 0.75, l), mix(0.6, 0.62, l), mix(0.6, 0.82, l), cv);
        }
      }
      // birds
      const bx = ((t * 2.2) % (W + 40)) - 20, by = HZ * 0.3 + 3 * Math.sin(t * 0.2);
      for (const [ox, oy] of birds) {
        const x = Math.round(bx - ox), y = Math.round(by + oy + (Math.sin(t * 5 + ox) > 0 ? 0 : 1) * 0.4);
        if (x >= 0 && x < W && y >= 0 && y < H) blend(rgb, y * W + x, 0.12, 0.08, 0.15, 0.9);
      }
      mirror(rgb, W, H, HZ, t, { still: 0.82, tint: [0.05, 0.04, 0.12], reflect: 0.78 });
      // mist on the water and at the mountain's foot
      for (let y = HZ - 6; y < Math.min(H, HZ + H * 0.18); y++) {
        const band = Math.exp(-(((y - HZ) / (H * 0.07)) ** 2));
        for (let x = 0; x < W; x++) {
          const m = band * smooth(0.4, 0.75, fbm(x * 0.03 - t * 0.04, y * 0.25 + t * 0.02, 3)) * 0.55;
          if (m > 0.02) blend(rgb, y * W + x, 0.95, 0.78, 0.8, m);
        }
      }
      // the sun's path on the water
      for (let y = HZ; y < H; y++) {
        const dz = y - HZ + 1;
        for (let x = Math.floor(SUN[0] - 2 - dz * 0.3); x < SUN[0] + 2 + dz * 0.3; x++) {
          if (x < 0 || x >= W) continue;
          const d = Math.abs(x + 0.5 - SUN[0]) / (1.5 + dz * 0.25);
          const s = Math.exp(-d * d) * Math.exp(-dz / (H * 0.25)) * smooth(0.35, 0.7, noise(x * 0.3, y * 0.9 - t * 0.6)) * 0.6;
          glow(rgb, y * W + x, s, s * 0.7, s * 0.4);
        }
      }
      // reeds
      for (let i = 0; i < reeds.length; i += 3) {
        const x0 = reeds[i], h = reeds[i + 1];
        for (let j = 0; j < h; j++) {
          const y = H - 1 - j;
          const x = Math.round(x0 + (j / h) ** 2 * 1.5 * Math.sin(t * 0.7 + reeds[i + 2]));
          if (x >= 0 && x < W && y >= 0) blend(rgb, y * W + x, 0.04, 0.03, 0.06, 0.95);
        }
      }
    };
  },
};
