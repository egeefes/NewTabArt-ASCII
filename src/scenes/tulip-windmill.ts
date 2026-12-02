import { blend, clamp, cloudStrip, fbm, gradient, hash, layer, mix, noise, smooth, type Col, type Scene } from "./kit";

/** Stripes of tulips running to the horizon, a windmill turning beyond them, clouds drifting. */
export const tulipWindmill: Scene = {
  key: "tulip-fields-windmill",
  label: "Tulip Windmill",
  swatch: [255, 90, 120],
  note: "Stripes of tulips running to the horizon, a windmill turning beyond.",
  ground: "#081008",
  build(W, H) {
    const L = layer(W, H);
    const A = W / H;
    const HZ = Math.round(H * 0.5);
    const sky = gradient([[0, "#2f6fc4"], [0.75, "#86b6e6"], [1, "#d4e6f0"]]);
    const c: Col = [0, 0, 0];
    const VP = W * 0.5; // where the rows meet
    const colours: Col[] = [[0.92, 0.08, 0.12], [1, 0.78, 0.1], [0.98, 0.4, 0.62], [0.55, 0.15, 0.62], [1, 0.45, 0.08], [0.96, 0.94, 0.9]];
    for (let y = 0; y < HZ; y++)
      for (let x = 0; x < W; x++) {
        sky((y + 0.5) / HZ, c);
        const k = (y * W + x) * 3;
        L.rgb[k] = c[0], L.rgb[k + 1] = c[1], L.rgb[k + 2] = c[2];
      }
    // a line of trees and farmhouses on the horizon
    for (let x = 0; x < W; x++) {
      const h = 1 + 2.5 * smooth(0.45, 0.7, fbm(x * 0.09, 1, 3));
      for (let y = Math.floor(HZ - h); y < HZ; y++) L.put(x, y, [0.12, 0.22, 0.14]);
    }
    // the fields: in perspective, each stripe a colour, with green paths between them
    const stripe = new Int8Array(W * H).fill(-1);
    for (let y = HZ; y < H; y++) {
      const dz = y - HZ + 0.7;
      for (let x = 0; x < W; x++) {
        const lateral = (x + 0.5 - VP) / dz; // the same along a row of the field
        const u = lateral * 1.6;
        const band = Math.floor(u);
        const f = u - band;
        const path = f < 0.12 + 0.02 * dz / H * 10;
        const k = (y * W + x) * 3;
        if (path || dz < 1.2) {
          const s = 0.7 + 0.3 * fbm(x * 0.1, y * 0.3, 2);
          L.rgb[k] = 0.18 * s, L.rgb[k + 1] = 0.38 * s, L.rgb[k + 2] = 0.12 * s;
        } else {
          const col = colours[((band % colours.length) + colours.length) % colours.length];
          stripe[y * W + x] = ((band % colours.length) + colours.length) % colours.length;
          // far away the flowers blend into solid colour; close up, leaves show between them
          const near = smooth(H * 0.05, H * 0.3, dz);
          const s = 0.85 + 0.15 * fbm(x * 0.2, y * 0.4, 2);
          L.rgb[k] = mix(col[0], 0.2, near * 0.3) * s, L.rgb[k + 1] = mix(col[1], 0.4, near * 0.3) * s, L.rgb[k + 2] = mix(col[2], 0.15, near * 0.3) * s;
        }
      }
    }
    // the windmill, off to the left on the horizon: a tapering dark tower and a cap
    const mx = W * (A > 1 ? 0.27 : 0.3), mBase = HZ + 1, mH = Math.max(10, H * 0.26);
    const hubY = mBase - mH;
    for (let y = Math.floor(hubY); y < mBase; y++) {
      const f = (y - hubY) / mH;
      const half = mix(mH * 0.08, mH * 0.16, f);
      for (let x = Math.floor(mx - half); x <= mx + half; x++) {
        const side = x < mx ? 0.75 : 1;
        L.put(x, y, [0.22 * side, 0.18 * side, 0.16 * side]);
      }
      // a gallery round its middle
      if (Math.abs(f - 0.55) < 0.03) for (let x = Math.floor(mx - half - 2); x <= mx + half + 2; x++) L.put(x, y, [0.35, 0.3, 0.26]);
    }
    for (let y = Math.floor(hubY - mH * 0.08); y < hubY + 1; y++)
      for (let x = Math.floor(mx - mH * 0.1); x <= mx + mH * 0.1; x++) L.put(x, y, [0.15, 0.13, 0.12]);
    // a white door and window
    L.put(Math.round(mx), mBase - 2, [0.9, 0.9, 0.88]);
    L.put(Math.round(mx), mBase - 1, [0.9, 0.9, 0.88]);
    L.put(Math.round(mx), Math.round(hubY + mH * 0.3), [0.9, 0.9, 0.88]);
    const clouds = cloudStrip(W * 3, Math.round(H * 0.04), Math.round(HZ * 0.75), W * 0.08, 0.5, 13);
    const sailLen = mH * 0.75;

    return (t, rgb) => {
      rgb.set(L.rgb);
      const shift = t * 0.9;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        for (let x = 0; x < W; x++) {
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i];
          if (cv < 0.02) continue;
          const l = clouds.light[i];
          blend(rgb, y * W + x, mix(0.7, 1, l), mix(0.74, 1, l), mix(0.82, 1, l), cv);
        }
      }
      // the sails: four lattice blades turning slowly
      const turn = t * 0.6;
      for (let b = 0; b < 4; b++) {
        const a = turn + (b * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
        for (let j = 2; j < sailLen; j += 0.5) {
          for (let w = -0.2; w < mH * 0.1; w += 0.5) {
            const x = Math.round(mx + ca * j - sa * w), y = Math.round(hubY + sa * j + ca * w);
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const lattice = w < 0.4 || Math.round(j) % 3 === 0 || w > mH * 0.1 - 0.6;
            blend(rgb, y * W + x, lattice ? 0.92 : 0.6, lattice ? 0.9 : 0.5, lattice ? 0.85 : 0.45, lattice ? 1 : 0.5);
          }
        }
      }
      // the flowers sway in waves of wind rolling across the field
      for (let y = HZ + Math.round(H * 0.12); y < H; y++) {
        const dz = y - HZ;
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const s = stripe[k];
          if (s < 0) continue;
          const gust = noise(x * 0.03 - t * 0.6, y * 0.05) * smooth(H * 0.1, H * 0.45, dz);
          // up close each flower head is its own cell, bobbing; leaves between show through
          const head = hash(x, y) > 0.35 + 0.25 * gust;
          const col = colours[s];
          const lift = 0.8 + 0.35 * Math.sin(t * 2.2 + x * 0.4 + y * 0.3) * gust;
          if (!head) blend(rgb, k, 0.15, 0.35, 0.1, 0.65);
          else blend(rgb, k, clamp(col[0] * lift), clamp(col[1] * lift), clamp(col[2] * lift), 0.9);
        }
      }
    };
  },
};
