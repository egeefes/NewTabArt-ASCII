import { blend, clamp, fbm, gradient, hash, layer, mix, smooth, type Col, type Scene } from "./kit";

/** Hot-air balloons rising over a valley of rock chimneys at sunrise. */
export const balloonValley: Scene = {
  key: "balloon-valley-sunrise",
  label: "Balloon Valley",
  swatch: [255, 140, 80],
  note: "Hot-air balloons rising over a valley of rock chimneys at sunrise.",
  ground: "#160c0c",
  build(W, H) {
    const L = layer(W, H);
    const sky = gradient([[0, "#4a5d9a"], [0.45, "#b98aa6"], [0.75, "#f4a982"], [1, "#ffd59c"]]);
    const c: Col = [0, 0, 0];
    const SUN = [W * 0.2, H * 0.6];
    // ridges, far to near, each a layer of soft rock with fairy chimneys along its crest
    const ridges = [
      { base: 0.62, amp: 0.06, col: [0.72, 0.5, 0.48] as Col, haze: 0.55, chim: 0.018, seed: 1 },
      { base: 0.7, amp: 0.07, col: [0.75, 0.48, 0.36] as Col, haze: 0.35, chim: 0.03, seed: 2 },
      { base: 0.82, amp: 0.08, col: [0.7, 0.42, 0.28] as Col, haze: 0.15, chim: 0.045, seed: 3 },
      { base: 0.95, amp: 0.06, col: [0.45, 0.26, 0.18] as Col, haze: 0, chim: 0.06, seed: 4 },
    ];
    const ridgeTop = ridges.map((r) => {
      const top = new Float32Array(W);
      for (let x = 0; x < W; x++) {
        let y = H * (r.base - r.amp * fbm(x * 0.02 + r.seed * 5, r.seed, 4));
        // chimneys: narrow cones with caps, rising from the crest
        for (let i = 0; i < 14; i++) {
          const cx = hash(i, r.seed) * W, h = H * r.chim * 1.6 * (0.6 + hash(i, r.seed + 9)), w = Math.max(1.6, h * 0.3);
          const d = Math.abs(x + 0.5 - cx) / w;
          if (d < 1) y = Math.min(y, H * r.base - H * r.amp * 0.5 - h * (1 - d * d * 0.7));
        }
        top[x] = y;
      }
      return top;
    });
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        sky(clamp((y + 0.5) / (H * 0.66)), c);
        const dx = (x + 0.5 - SUN[0]) / H, dy = (y + 0.5 - SUN[1]) / H;
        const g = Math.exp(-Math.sqrt(dx * dx + dy * dy * 2) * 5);
        L.rgb[k] = c[0] + g * 0.5, L.rgb[k + 1] = c[1] + g * 0.38, L.rgb[k + 2] = c[2] + g * 0.15;
        for (let i = 0; i < ridges.length; i++) {
          if (y + 0.5 < ridgeTop[i][x]) continue;
          const r = ridges[i];
          // soft volcanic tuff in pale bands, lit from the sun's side
          const band = 0.85 + 0.25 * Math.sin(y * 0.6 + fbm(x * 0.05, y * 0.1, 2) * 6);
          const lit = 0.75 + 0.4 * smooth(W, 0, x);
          const shadow = smooth(ridgeTop[i][x] + 1, ridgeTop[i][x] + H * 0.1, y + 0.5) * 0.35;
          for (let j = 0; j < 3; j++) L.rgb[k + j] = mix(r.col[j] * band * lit * (1 - shadow), [0.95, 0.75, 0.68][j], r.haze);
        }
      }
    }
    // the balloons: each with its own size (nearness), colours, path and pace
    const looks: [Col, Col][] = [
      [[0.92, 0.15, 0.12], [1, 0.8, 0.2]], [[0.15, 0.35, 0.85], [0.95, 0.95, 0.95]], [[0.98, 0.55, 0.1], [0.75, 0.1, 0.3]],
      [[0.2, 0.65, 0.35], [1, 0.85, 0.3]], [[0.55, 0.2, 0.7], [0.95, 0.5, 0.65]], [[0.95, 0.85, 0.2], [0.9, 0.3, 0.15]],
    ];
    const N = Math.max(8, Math.round(W / 14));
    const balloons = Array.from({ length: N }, (_, i) => ({
      x: hash(i, 1) * W, y0: hash(i, 2), r: Math.max(1.6, H * (0.012 + 0.05 * Math.pow(hash(i, 3), 2.2))),
      look: looks[i % looks.length], stripes: 4 + Math.floor(hash(i, 4) * 4), phase: hash(i, 5) * 6.28,
    })).sort((a, b) => a.r - b.r);

    return (t, rgb) => {
      rgb.set(L.rgb);
      for (const b of balloons) {
        // rising slowly (nearer ones look faster), drifting with the wind; round again from below
        const span = H * 1.2;
        const cy = H * 0.95 - ((b.y0 * span + t * b.r * 0.35) % span);
        const cx = ((b.x + t * b.r * 0.12 + Math.sin(t * 0.1 + b.phase) * 3) % (W + 20) + W + 20) % (W + 20) - 10;
        const r = b.r;
        // the envelope: round on top, tapering to the mouth
        for (let y = Math.floor(cy - r * 1.05); y <= cy + r * 1.3; y++) {
          if (y < 0 || y >= H) continue;
          const v = (y + 0.5 - cy) / r;
          const half = v < 0.2 ? Math.sqrt(Math.max(0, 1 - v * v)) : Math.max(0.18, (1 - (v - 0.2) / 1.1) * 0.98);
          const w = half * r * 1.05;
          for (let x = Math.floor(cx - w); x <= cx + w; x++) {
            if (x < 0 || x >= W) continue;
            const u = (x + 0.5 - cx) / Math.max(w, 0.5);
            if (Math.abs(u) > 1) continue;
            // vertical gores, in alternating colours, wrapped round the curve
            const gore = Math.floor((Math.asin(clamp(u) * 0.999) / Math.PI + 0.5) * b.stripes);
            const col = gore % 2 ? b.look[0] : b.look[1];
            // lit from the sun's side (left), shaded on the right and underneath
            const lit = clamp(0.95 - u * 0.35 - smooth(0.3, 1.2, v) * 0.3);
            blend(rgb, y * W + x, col[0] * lit, col[1] * lit, col[2] * lit, 1);
          }
        }
        // ropes and basket, and a flare of the burner now and then
        const by = Math.round(cy + r * 1.55), bx = Math.round(cx);
        if (by < H && bx >= 0 && bx < W) {
          blend(rgb, by * W + bx, 0.3, 0.18, 0.1, 1);
          if (r > 3) {
            for (let y = Math.round(cy + r * 1.3); y < by; y++) {
              if (bx - 1 >= 0) blend(rgb, y * W + bx - 1, 0.25, 0.18, 0.15, 0.7);
              if (bx + 1 < W) blend(rgb, y * W + bx + 1, 0.25, 0.18, 0.15, 0.7);
            }
            if (by * W + bx + 1 < W * H) blend(rgb, by * W + bx + 1, 0.3, 0.18, 0.1, 1);
            if (bx - 1 >= 0) blend(rgb, by * W + bx - 1, 0.3, 0.18, 0.1, 1);
          }
          const flare = Math.sin(t * 0.7 + b.phase * 3) > 0.93;
          const my = Math.round(cy + r * 1.3) - 1;
          if (flare && my >= 0 && my < H) blend(rgb, my * W + bx, 1, 0.75, 0.3, 1);
        }
      }
    };
  },
};
