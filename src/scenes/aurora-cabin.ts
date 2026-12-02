import { blend, clamp, fbm, glow, gradient, hash, layer, mix, noise, pine, smooth, type Col, type Scene } from "./kit";

/** Green and violet curtains of aurora over a snowed-in cabin, its window lit, snow falling. */
export const auroraCabin: Scene = {
  key: "aurora-cabin-snowfall",
  label: "Aurora Cabin",
  swatch: [90, 230, 160],
  note: "Aurora curtains over a snowed-in cabin, its window lit, snow falling.",
  ground: "#03060c",
  build(W, H) {
    const L = layer(W, H);
    const A = W / H;
    const HZ = Math.round(H * 0.6); // where the far hills meet the sky
    const sky = gradient([[0, "#03050f"], [0.45, "#071428"], [0.85, "#0f2640"], [1, "#1a3550"]]);
    const c: Col = [0, 0, 0];

    // ground: the snowfield rises to the left, a gentle hollow in the middle
    const ground = (x: number) => HZ + H * (0.05 + 0.05 * Math.cos((x / W) * Math.PI * 1.3)) - H * 0.03 * fbm(x * 0.03, 2, 3);
    const hills = (x: number) => HZ - H * (0.06 + 0.1 * fbm(x * 0.012, 7.3, 4)) + H * 0.04 * Math.sin((x / W) * 4);
    const top = new Float32Array(W);
    for (let x = 0; x < W; x++) top[x] = ground(x + 0.5);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = (y + 0.5) / HZ;
        sky(Math.min(1, v), c);
        const k = (y * W + x) * 3;
        L.rgb[k] = c[0], L.rgb[k + 1] = c[1], L.rgb[k + 2] = c[2];
        // far hills: snow-dusted, blue in the dark
        const hy = hills(x + 0.5);
        if (y + 0.5 > hy) {
          const s = 0.75 + 0.5 * fbm(x * 0.08, y * 0.2, 3);
          const crest = smooth(hy + 2.5, hy, y + 0.5);
          L.put(x, y, [0.07 * s + 0.1 * crest, 0.11 * s + 0.12 * crest, 0.2 * s + 0.14 * crest]);
        }
        // the snowfield, brighter on rises, with drifts
        const gy = top[x];
        if (y + 0.5 > gy) {
          const d = (y + 0.5 - gy) / (H - gy);
          const drift = fbm(x * 0.05, y * 0.25, 4);
          const s = 0.55 + 0.45 * drift - 0.2 * d;
          L.put(x, y, [0.4 * s, 0.5 * s, 0.68 * s]);
        }
      }
    }

    // the cabin, two-thirds across, in the hollow
    const cx = Math.round(W * (A > 1 ? 0.62 : 0.55));
    const bw = Math.max(9, Math.round(Math.min(W * 0.12, H * 0.28)));
    const bh = Math.round(bw * 0.5);
    const foot = Math.round(top[cx] + 1);
    const wall: Col = [0.16, 0.08, 0.05];
    const win: Col = [1, 0.7, 0.32];
    const left = cx - (bw >> 1);
    const windows: number[] = [];
    for (let y = foot - bh; y < foot; y++) {
      for (let x = left; x < left + bw; x++) {
        const log = (y - foot) % 2 === 0 ? 0.75 : 1;
        L.put(x, y, [wall[0] * log, wall[1] * log, wall[2] * log]);
      }
    }
    // two warm windows and a door
    const wy = foot - bh + Math.round(bh * 0.3);
    for (const wx of [left + Math.round(bw * 0.18), left + Math.round(bw * 0.62)]) {
      const ww = Math.max(2, Math.round(bw * 0.16));
      for (let y = wy; y < wy + Math.max(2, Math.round(bh * 0.35)); y++)
        for (let x = wx; x < wx + ww; x++) {
          L.put(x, y, win);
          windows.push(y * W + x);
        }
    }
    // the roof: a steep gable, heavy with snow
    const rh = Math.round(bw * 0.42);
    for (let y = foot - bh - rh; y < foot - bh; y++) {
      const half = ((y - (foot - bh - rh) + 1) / rh) * (bw / 2 + 2);
      for (let x = Math.floor(cx - half); x <= cx + half; x++) {
        const edge = Math.abs(x + 0.5 - cx) > half - 1.5 || y < foot - bh - rh + 2;
        const snow = 0.6 + 0.3 * hash(x, y);
        L.put(x, y, edge || hash(x * 3, y) > 0.35 ? [0.55 * snow, 0.62 * snow, 0.75 * snow] : [0.1, 0.06, 0.05]);
      }
    }
    // the chimney
    const chx = cx + Math.round(bw * 0.22), chTop = foot - bh - Math.round(rh * 0.85);
    for (let y = chTop; y < foot - bh - Math.round(rh * 0.3); y++) for (let x = chx; x < chx + 2; x++) L.put(x, y, [0.12, 0.08, 0.07]);
    // the window light pooled on the snow in front
    for (let y = foot; y < Math.min(H, foot + bh * 1.6); y++) {
      for (let x = left - bw; x < left + 2 * bw; x++) {
        const dx = (x + 0.5 - cx) / (bw * 0.9), dy = (y - foot) / (bh * 1.2);
        const a = Math.exp(-(dx * dx + dy * dy) * 1.6) * 0.5;
        const k = (y * W + x) * 3;
        if (x < 0 || x >= W || a < 0.01) continue;
        L.rgb[k] += 0.5 * a, L.rgb[k + 1] += 0.3 * a, L.rgb[k + 2] += 0.08 * a;
      }
    }

    // pines on both sides, bigger toward the edges (nearer)
    const pineDark: Col = [0.02, 0.05, 0.07];
    const snowy = (side: number, up: number): Col | null => (hash(side * 97 + up * 31, up * 53) > 0.72 ? [0.4, 0.47, 0.6] : null);
    const pines: [number, number][] = [];
    for (let i = 0; i < Math.round(W / 9); i++) {
      const u = hash(i, 11);
      const x = u < 0.5 ? u * 0.85 * W : W - (u - 0.5) * 0.85 * W;
      if (Math.abs(x - cx) < bw * 1.4) continue;
      const near = Math.abs(x / W - 0.5) * 2;
      pines.push([x, near * (0.6 + 0.4 * hash(i, 3))]);
    }
    pines.sort((a, b) => a[1] - b[1]);
    for (const [x, near] of pines) {
      const h = H * (0.1 + 0.32 * near);
      pine(L.put, x, ground(x) + 1 + near * 3, h, h * 0.28, pineDark, snowy);
    }

    // stars: fixed, each with its own twinkle
    const stars: number[] = [];
    for (let y = 0; y < HZ - 4; y++)
      for (let x = 0; x < W; x++) if (hash(x, y * 7 + 1) > 0.993) stars.push(y * W + x, hash(y, x) * 6.28, 0.3 + 0.7 * hash(x + 5, y));

    // snowflakes: depth sets size, speed and brightness
    const FLAKES = Math.round((W * H) / 70);
    const fx = new Float32Array(FLAKES), fy = new Float32Array(FLAKES), fz = new Float32Array(FLAKES), fp = new Float32Array(FLAKES);
    for (let i = 0; i < FLAKES; i++) (fx[i] = hash(i, 1) * W), (fy[i] = hash(i, 2) * H), (fz[i] = Math.pow(hash(i, 3), 2)), (fp[i] = hash(i, 4) * 6.28);

    const edge = new Float32Array(W), str = new Float32Array(W), edge2 = new Float32Array(W), str2 = new Float32Array(W);
    let smoke = 0;

    return (t, rgb) => {
      rgb.set(L.rgb);
      // stars twinkle (and fade behind the aurora, below)
      for (let i = 0; i < stars.length; i += 3) {
        const b = stars[i + 2] * (0.6 + 0.4 * Math.sin(t * 1.7 + stars[i + 1])) * 0.8;
        glow(rgb, stars[i], b * 0.8, b * 0.85, b);
      }
      // two curtains of aurora: each column has a lower edge and a strength, both drifting
      for (let x = 0; x < W; x++) {
        const u = x / W;
        edge[x] = HZ * (0.42 + 0.12 * Math.sin(u * 5.5 + t * 0.12) + 0.1 * (fbm(u * 3 + t * 0.03, 1.5, 3) - 0.5));
        str[x] = Math.pow(smooth(0.3, 0.75, fbm(u * 9 - t * 0.09, t * 0.05, 3)), 1.3) * (0.6 + 0.4 * noise(x * 0.4 + t * 0.8, 3));
        edge2[x] = HZ * (0.26 + 0.08 * Math.sin(u * 3.1 - t * 0.09 + 2));
        str2[x] = 0.6 * Math.pow(smooth(0.35, 0.8, fbm(u * 6 + t * 0.06 + 9, 4, 3)), 1.5);
      }
      let sum = 0;
      for (let y = 0; y < HZ; y++) {
        for (let x = 0; x < W; x++) {
          let a = 0, r = 0, g = 0, b = 0;
          const d1 = edge[x] - y;
          if (d1 > -1 && str[x] > 0.01) {
            // bright green at the hem, thinning to violet high up
            const s = str[x] * smooth(-1, 1.5, d1) * Math.exp(-d1 / (H * 0.16));
            const up = clamp(d1 / (H * 0.25));
            r += s * mix(0.15, 0.55, up), g += s * mix(1, 0.25, up), b += s * mix(0.45, 0.75, up);
            a += s;
          }
          const d2 = edge2[x] - y;
          if (d2 > -1 && str2[x] > 0.01) {
            const s = str2[x] * smooth(-1, 1.5, d2) * Math.exp(-d2 / (H * 0.1));
            r += s * 0.5, g += s * 0.3, b += s * 0.8;
            a += s;
          }
          if (a > 0.005) {
            const k = y * W + x;
            glow(rgb, k, r * 1.1, g * 1.1, b * 1.1);
            sum += a;
          }
        }
      }
      // the aurora's light on the snow, greener as it brightens
      const lightUp = Math.min(0.12, (sum / (W * HZ)) * 0.9);
      for (let k = HZ * W * 3; k < rgb.length; k += 3) {
        rgb[k + 1] += lightUp * rgb[k + 2] * 1.2;
        rgb[k] += lightUp * rgb[k + 2] * 0.15;
      }
      // the windows flicker with the fire inside
      const f = 0.85 + 0.1 * noise(t * 3, 0) + 0.05 * Math.sin(t * 13);
      for (const k of windows) blend(rgb, k, 1 * f, 0.68 * f, 0.3 * f, 1);
      // chimney smoke, drifting right and up
      smoke = t;
      for (let i = 0; i < 26; i++) {
        const age = (i / 26 + smoke * 0.05) % 1;
        const sx = chx + 1 + age * W * 0.08 + 2 * Math.sin(age * 6 + smoke * 0.4);
        const sy = chTop - 1 - age * H * 0.18;
        const r = 1 + age * 3.5;
        const a = 0.22 * (1 - age);
        for (let y = Math.floor(sy - r); y <= sy + r; y++)
          for (let x = Math.floor(sx - r); x <= sx + r; x++) {
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy) / r;
            if (d < 1) blend(rgb, y * W + x, 0.35, 0.38, 0.45, a * (1 - d) * noise(x * 0.5, y * 0.5 + smoke));
          }
      }
      // falling snow
      for (let i = 0; i < FLAKES; i++) {
        const z = fz[i];
        const sp = 2 + 9 * z;
        const y = (fy[i] + t * sp) % (H + 2);
        const x = (((fx[i] + t * (1.5 + 2 * z) + Math.sin(t * (0.5 + z) + fp[i]) * (1 + 2 * z)) % W) + W) % W;
        const k = (y | 0) * W + (x | 0);
        if (y >= H) continue;
        const b = 0.3 + 0.6 * z;
        glow(rgb, k, b * 0.85, b * 0.9, b);
      }
    };
  },
};
