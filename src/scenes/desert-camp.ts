import { blend, clamp, fbm, glow, hash, layer, mix, noise, smooth, type Scene } from "./kit";

/** The Milky Way arching over dunes, a few tents glowing, a campfire throwing sparks. */
export const desertCamp: Scene = {
  key: "desert-camp-milky-way",
  label: "Desert Camp",
  swatch: [255, 175, 90],
  note: "The Milky Way over the dunes, tents aglow and a campfire throwing sparks.",
  ground: "#03030a",
  build(W, H) {
    const L = layer(W, H);
    const A = W / H;
    // dunes: a few overlapping crests, far to near
    const dunes = [
      (x: number) => H * 0.66 - H * 0.07 * Math.sin(x * 0.02 + 1) - H * 0.04 * fbm(x * 0.015, 1, 3),
      (x: number) => H * 0.74 - H * 0.09 * Math.sin(x * 0.014 + 3) - H * 0.03 * fbm(x * 0.02, 4, 3),
      (x: number) => H * 0.86 - H * 0.08 * Math.sin(x * 0.011 + 0.5),
    ];
    const land = (x: number) => Math.min(dunes[0](x), dunes[1](x), dunes[2](x));
    // the band of the galaxy: a line rising from lower left to upper right
    const ang = -0.55, ca = Math.cos(ang), sa = Math.sin(ang);
    const cx = W * 0.5, cy = H * 0.45;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        const v = y / H;
        // night sky, a little lighter toward the horizon
        let r = 0.012 + 0.03 * v, g = 0.014 + 0.03 * v, b = 0.04 + 0.06 * v;
        // the galaxy, in square-cell units so it stays a band on any screen
        const px = (x - cx) / H, py = (y - cy) / H;
        const along = px * ca + py * sa, across = -px * sa + py * ca;
        const width = 0.09 + 0.03 * fbm(along * 4, 2, 2);
        const band = Math.exp(-((across / width) ** 2));
        const core = Math.exp(-(((along + 0.45 * A * 0.5) / 0.35) ** 2)) * 0.6 + 0.4; // brighter low on the left
        const dust = smooth(0.45, 0.7, fbm(along * 6, across * 14, 4)) * smooth(0.04, 0, Math.abs(across - 0.01 * Math.sin(along * 10)));
        const glowB = band * core * (0.55 + 0.6 * fbm(along * 9 + 3, across * 9, 4)) * (1 - 0.8 * dust);
        r += glowB * 0.42, g += glowB * 0.36, b += glowB * 0.42;
        r += glowB * glowB * core * 0.25; // warm where it's densest
        L.rgb[k] = r, L.rgb[k + 1] = g, L.rgb[k + 2] = b;
        // dunes, starlit on their crests
        for (let d = 0; d < dunes.length; d++) {
          const top = dunes[d](x + 0.5);
          if (y + 0.5 > top) {
            const crest = smooth(top + 3, top, y + 0.5) * (0.1 + d * 0.03);
            const s = 0.5 + 0.3 * fbm(x * 0.05, y * 0.1, 2);
            L.rgb[k] = 0.1 * s + crest * 1.1, L.rgb[k + 1] = 0.08 * s + crest, L.rgb[k + 2] = 0.11 * s + crest * 1.2;
          }
        }
      }
    }
    // stars, denser in the band
    const stars: number[] = [];
    for (let y = 0; y < H * 0.75; y++)
      for (let x = 0; x < W; x++) {
        if (y + 0.5 > land(x + 0.5)) continue;
        const px = (x - cx) / H, py = (y - cy) / H;
        const across = -px * sa + py * ca;
        const chance = 0.985 - 0.02 * Math.exp(-((across / 0.12) ** 2));
        if (hash(x, y * 5 + 2) > chance) stars.push(y * W + x, hash(y, x) * 6.28, 0.25 + 0.75 * hash(x * 3, y));
      }
    // the camp, on the middle dune
    const campX = W * (A > 1 ? 0.62 : 0.5);
    const tents: [number, number, number][] = [];
    for (let i = 0; i < 3; i++) {
      const tx = campX + (i - 1) * Math.max(9, W * 0.07) + (i === 1 ? W * 0.015 : 0);
      tents.push([tx, Math.round(dunes[1](tx) + 1), Math.max(4, Math.round(H * (0.045 + 0.012 * i)))]);
    }
    const tentCells: number[] = [];
    for (const [tx, ty, s] of tents) {
      for (let y = ty - s; y < ty; y++) {
        const half = ((y - (ty - s) + 1) / s) * s * 1.1;
        for (let x = Math.floor(tx - half); x <= tx + half; x++) {
          if (x < 0 || x >= W) continue;
          const door = Math.abs(x + 0.5 - tx) < half * 0.25 && y > ty - s * 0.55;
          tentCells.push(y * W + x, door ? 1 : 0, Math.abs(x + 0.5 - tx) / half);
        }
      }
    }
    const fireX = campX + W * 0.035, fireY = Math.round(dunes[1](campX + W * 0.035) + 3);
    const SPARKS = 30;

    return (t, rgb) => {
      rgb.set(L.rgb);
      for (let i = 0; i < stars.length; i += 3) {
        const b = stars[i + 2] * (0.65 + 0.35 * Math.sin(t * (1.2 + stars[i + 2]) + stars[i + 1]));
        glow(rgb, stars[i], b * 0.85, b * 0.85, b);
      }
      // now and then a meteor
      const m = t % 11;
      if (m < 0.8) {
        const seed = Math.floor(t / 11);
        const sx = W * (0.2 + 0.6 * hash(seed, 1)), sy = H * (0.05 + 0.2 * hash(seed, 2));
        for (let j = 0; j < 10; j++) {
          const x = Math.round(sx + (m * 40 - j) * 1.6), y = Math.round(sy + (m * 40 - j) * 0.6);
          if (x >= 0 && x < W && y >= 0 && y < H && y + 0.5 < land(x)) glow(rgb, y * W + x, 0.8 * (1 - j / 10), 0.85 * (1 - j / 10), 0.9 * (1 - j / 10));
        }
      }
      const flick = 0.8 + 0.2 * noise(t * 4, 1) + 0.1 * Math.sin(t * 17);
      // tents glowing from lanterns inside: brightest at the door
      for (let i = 0; i < tentCells.length; i += 3) {
        const door = tentCells[i + 1], side = tentCells[i + 2];
        const b = door ? 1 : 0.35 + 0.3 * (1 - side);
        blend(rgb, tentCells[i], b * flick, b * 0.55 * flick, b * 0.2 * flick, 1);
      }
      // firelight on the sand
      const R = H * 0.16;
      for (let y = Math.floor(fireY - R * 0.5); y < Math.min(H, fireY + R); y++)
        for (let x = Math.floor(fireX - R * 1.5); x < fireX + R * 1.5; x++) {
          if (x < 0 || x >= W || y < 0 || y + 0.5 < land(x + 0.5)) continue;
          const d = Math.hypot((x - fireX) / 1.5, (y - fireY) * 1.4) / R;
          if (d < 1) glow(rgb, y * W + x, 0.35 * (1 - d) ** 2 * flick, 0.16 * (1 - d) ** 2 * flick, 0.04 * (1 - d) ** 2);
        }
      // the flames
      for (let y = fireY - 5; y <= fireY; y++)
        for (let x = Math.floor(fireX - 2); x <= fireX + 2; x++) {
          const up = (fireY - y) / 5;
          const w = (1 - up) * 2.2 * (0.7 + 0.5 * noise(x * 0.8, y * 0.8 - t * 6));
          if (Math.abs(x + 0.5 - fireX) < w) blend(rgb, y * W + x, 1, mix(0.85, 0.35, up), mix(0.4, 0.05, up), clamp(1.2 - up));
        }
      // sparks rising and fading
      for (let i = 0; i < SPARKS; i++) {
        const life = 2.5 + 1.5 * hash(i, 1);
        const age = (t + hash(i, 2) * life) % life;
        const x = Math.round(fireX + (hash(i, 3) - 0.5) * 3 + Math.sin(age * 2 + i) * age * 0.8);
        const y = Math.round(fireY - 3 - age * (3 + 3 * hash(i, 4)));
        if (x < 0 || x >= W || y < 0) continue;
        const b = 1 - age / life;
        glow(rgb, y * W + x, b, b * 0.5, b * 0.15);
      }
    };
  },
};
