import { blend, cloudStrip, fbm, glow, gradient, hash, layer, mirror, mix, smooth, type Col, type Scene } from "./kit";

/** A salt flat under a film of water: the sky at dusk, and its clouds, mirrored perfectly below. */
export const saltFlat: Scene = {
  key: "salt-flat-mirror",
  label: "Salt Flat Mirror",
  swatch: [120, 160, 255],
  note: "A flooded salt flat at dusk, mirroring the sky and its drifting clouds.",
  ground: "#06081a",
  build(W, H) {
    const L = layer(W, H);
    const HZ = Math.round(H * 0.52);
    const sky = gradient([[0, "#0b1238"], [0.4, "#26357a"], [0.7, "#7b5e9e"], [0.88, "#e0857a"], [1, "#ffbf86"]]);
    const c: Col = [0, 0, 0];
    for (let y = 0; y < HZ; y++) {
      for (let x = 0; x < W; x++) {
        sky((y + 0.5) / HZ, c);
        const k = (y * W + x) * 3;
        const g = Math.exp(-Math.abs(x + 0.5 - W * 0.35) / (W * 0.25)) * smooth(0.6, 1, y / HZ) * 0.25;
        L.rgb[k] = c[0] + g, L.rgb[k + 1] = c[1] + g * 0.55, L.rgb[k + 2] = c[2] + g * 0.2;
      }
    }
    // far mountains, a thin violet line on the horizon
    for (let x = 0; x < W; x++) {
      const h = 0.6 + 2.6 * Math.pow(fbm(x * 0.06, 2, 4), 2) * (0.3 + 1.4 * smooth(W * 0.5, W, x));
      for (let y = Math.floor(HZ - h); y < HZ; y++) L.put(x, y, [0.16, 0.11, 0.24]);
    }
    const clouds = cloudStrip(W * 3, Math.round(HZ * 0.12), HZ - 3, W * 0.07, 0.55, 11);
    const stars: number[] = [];
    for (let y = 0; y < HZ * 0.35; y++) for (let x = 0; x < W; x++) if (hash(x, y * 3 + 9) > 0.992) stars.push(y * W + x, hash(y, x) * 6.28);
    // the salt crust, a net of pale lines showing through the water near the viewer
    const crust = new Float32Array(W * H);
    for (let y = HZ; y < H; y++) {
      const dz = (y - HZ + 1) / (H - HZ);
      for (let x = 0; x < W; x++) {
        // perspective: the cells shrink toward the horizon
        const u = (x - W / 2) / (dz * W * 0.12), v = 1 / dz;
        const a = Math.abs(fbm(u * 0.8, v * 1.4, 2) - 0.5);
        crust[y * W + x] = smooth(0.04, 0, a) * smooth(0.3, 0.9, dz) * 0.07;
      }
    }

    return (t, rgb) => {
      rgb.set(L.rgb);
      for (let i = 0; i < stars.length; i += 2) {
        const b = 0.45 + 0.35 * Math.sin(t * 1.5 + stars[i + 1]);
        glow(rgb, stars[i], b * 0.8, b * 0.85, b);
      }
      const shift = t * 0.8;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        const v = y / HZ;
        for (let x = 0; x < W; x++) {
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i];
          if (cv < 0.02) continue;
          // undersides catch the sunset, more so lower down; tops stay dusk blue
          const l = clouds.light[i];
          const warm = smooth(0.2, 0.9, v);
          blend(rgb, y * W + x, mix(mix(0.25, 1, warm), 0.45, l * 0.6), mix(mix(0.22, 0.55, warm), 0.45, l * 0.6), mix(mix(0.42, 0.55, warm), 0.7, l * 0.6), cv * 0.92);
        }
      }
      mirror(rgb, W, H, HZ, t, { still: 0.97, tint: [0.02, 0.02, 0.06], reflect: 0.9 });
      for (let k = HZ * W; k < W * H; k++) {
        const s = crust[k];
        if (s > 0.002) glow(rgb, k, s, s, s * 1.05);
      }
      // a few slow ripples crossing the film of water
      for (let y = HZ; y < H; y++) {
        const dz = y - HZ;
        for (let x = 0; x < W; x++) {
          const r = Math.sin(x * 0.05 + dz * 0.8 - t * 0.9) * Math.sin(x * 0.013 - t * 0.2);
          if (r > 0.92) blend(rgb, y * W + x, 0.75, 0.62, 0.7, (r - 0.92) * 3 * smooth(2, 10, dz));
        }
      }
    };
  },
};
