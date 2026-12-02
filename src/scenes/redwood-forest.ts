import { blend, clamp, fbm, glow, hash, layer, mix, smooth, type Scene } from "./kit";

/** Giant redwood trunks in morning fog, sunbeams slanting down between them, dust motes adrift. */
export const redwoodForest: Scene = {
  key: "redwood-forest-light",
  label: "Redwood Light",
  swatch: [200, 110, 70],
  note: "Giant redwood trunks in morning fog, sunbeams slanting between them.",
  ground: "#080a06",
  build(W, H) {
    const L = layer(W, H);
    // fog: brightest deep in the forest, toward the light, upper right
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        const u = x / W, v = y / H;
        const deep = Math.exp(-(((u - 0.62) / 0.35) ** 2) - (((v - 0.35) / 0.5) ** 2));
        const f = 0.85 + 0.3 * fbm(x * 0.03, y * 0.05, 3);
        L.rgb[k] = (0.2 + 0.42 * deep) * f, L.rgb[k + 1] = (0.27 + 0.44 * deep) * f, L.rgb[k + 2] = (0.22 + 0.32 * deep) * f;
      }
    // trunks: far ones thin and pale with fog, near ones broad and dark red-brown, ridged bark
    const trunks: { x: number; w: number; near: number }[] = [];
    for (let i = 0; i < Math.max(12, W / 6); i++) {
      const near = Math.pow(hash(i, 1), 1.8);
      trunks.push({ x: hash(i, 2) * W, w: 1 + near * W * 0.07 + hash(i, 3), near });
    }
    trunks.sort((a, b) => a.near - b.near);
    const onTrunk = new Float32Array(W * H); // how much each cell is trunk (for the light later)
    for (const tr of trunks) {
      const fog = (1 - tr.near) * 0.8;
      for (let y = 0; y < H; y++) {
        // trunks flare a little toward the ground
        const flare = 1 + smooth(H * 0.7, H, y) * 0.35 * tr.near;
        const half = (tr.w / 2) * flare;
        const lean = (y - H) * 0.01 * (hash(tr.x, 9) - 0.5);
        for (let x = Math.floor(tr.x - half + lean); x <= tr.x + half + lean; x++) {
          if (x < 0 || x >= W) continue;
          const u = (x + 0.5 - tr.x - lean) / half; // -1 left edge … 1 right edge
          if (Math.abs(u) > 1) continue;
          // furrowed bark: vertical ridges, round shading, lit on the right (the light's side)
          const ridge = 0.75 + 0.35 * fbm(x * 0.9, y * 0.05, 3);
          const round = Math.sqrt(1 - u * u) * 0.6 + 0.4;
          const lit = 0.7 + 0.5 * smooth(-0.3, 0.9, u);
          const s = ridge * round * lit;
          const k = (y * W + x) * 3;
          L.rgb[k] = mix(0.42 * s, L.rgb[k] * 0.9 + 0.08, fog);
          L.rgb[k + 1] = mix(0.18 * s, L.rgb[k + 1] * 0.9 + 0.1, fog);
          L.rgb[k + 2] = mix(0.1 * s, L.rgb[k + 2] * 0.9 + 0.08, fog);
          onTrunk[y * W + x] = tr.near;
        }
      }
    }
    // ferns and sorrel on the forest floor
    for (let i = 0; i < W * 0.6; i++) {
      const fx = hash(i, 11) * W, fy = H - hash(i, 12) * H * 0.14, len = 2 + hash(i, 13) * H * 0.08;
      for (const side of [-1, 1]) {
        for (let j = 0; j < len; j++) {
          const x = Math.round(fx + side * j * 1.3), y = Math.round(fy - j * 0.9 + (j / len) ** 2 * len * 0.8);
          const g = 0.6 + 0.5 * hash(x, y);
          L.put(x, y, [0.18 * g, 0.42 * g, 0.12 * g]);
        }
      }
    }
    // the beams: from a sun high on the right, slanting down-left
    const dir = [-0.42, 1];
    const n = Math.hypot(dir[0], dir[1]);
    const dx = dir[0] / n, dy = dir[1] / n;
    const beams = Array.from({ length: 6 }, (_, i) => ({ at: W * (0.25 + 0.75 * hash(i, 21)), w: 1 + hash(i, 22) * W * 0.03, ph: hash(i, 23) * 6.28 }));
    // for each cell, its position across the beams (distance along the perpendicular)
    const across = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) across[y * W + x] = x - (y * dx) / dy;
    const MOTES = Math.round((W * H) / 220);
    let lo = Infinity, hi = -Infinity;
    for (const a of across) (lo = Math.min(lo, a)), (hi = Math.max(hi, a));
    lo = Math.floor(lo) - 1;
    const lineLen = Math.ceil(hi - lo) + 2;
    const line = new Float32Array(lineLen);

    return (t, rgb) => {
      rgb.set(L.rgb);
      // the beams' brightness along a line across them, worked out once a frame
      for (let i = 0; i < lineLen; i++) {
        const a = lo + i;
        let light = 0;
        for (const b of beams) {
          const d = Math.abs(a - b.at - 3 * Math.sin(t * 0.05 + b.ph)) / b.w;
          if (d < 1.5) light += Math.exp(-d * d * 2) * (0.6 + 0.4 * Math.sin(t * 0.4 + b.ph));
        }
        line[i] = light;
      }
      for (let y = 0, k = 0; y < H; y++) {
        const fade = 0.5 - 0.3 * (y / H);
        for (let x = 0; x < W; x++, k++) {
          const light = line[(across[k] - lo) | 0];
          if (light < 0.02) continue;
          // beams fade toward the floor; on a near trunk they light only its bark a little
          const s = light * fade * (1 - onTrunk[k] * 0.6);
          glow(rgb, k, s * 0.9, s * 0.8, s * 0.5);
        }
      }
      // dust motes, drifting; they sparkle only inside a beam
      for (let i = 0; i < MOTES; i++) {
        const x = ((hash(i, 1) * W + Math.sin(t * 0.2 + i) * 4 + t * 0.6) % W + W) % W;
        const y = ((hash(i, 2) * H + Math.cos(t * 0.15 + i * 2) * 3 + t * 0.4) % H + H) % H;
        const k = (y | 0) * W + (x | 0);
        let light = 0;
        for (const b of beams) light += Math.exp(-(((across[k] - b.at) / b.w) ** 2) * 2);
        const s = clamp(light) * (0.4 + 0.4 * Math.sin(t * 2 + i));
        if (s > 0.05) blend(rgb, k, 1, 0.92, 0.7, s);
      }
    };
  },
};
