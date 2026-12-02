import { blend, clamp, cloudStrip, fbm, gradient, hash, layer, mix, pine, smooth, type Col, type Scene } from "./kit";

/** A steam train crossing a stone viaduct over a green valley, its smoke trailing behind. */
export const viaductTrain: Scene = {
  key: "viaduct-steam-train",
  label: "Viaduct Train",
  swatch: [120, 190, 110],
  note: "A steam train crosses a stone viaduct over a green valley, smoke trailing.",
  ground: "#0a1410",
  build(W, H) {
    const L = layer(W, H);
    const sky = gradient([[0, "#3d74b8"], [0.7, "#8db8dc"], [1, "#d8e6e8"]]);
    const c: Col = [0, 0, 0];
    const DECK = Math.round(H * 0.5); // the rail line
    const far = (x: number) => H * 0.46 - H * (0.06 + 0.32 * Math.pow(fbm(x * 0.016, 3, 5), 1.8));
    const mid = (x: number) => H * 0.56 - H * 0.12 * fbm(x * 0.02 + 5, 1, 4) + H * 0.05 * Math.sin((x / W) * 3);
    const near = (x: number) => H * 0.8 - H * 0.08 * fbm(x * 0.03 + 9, 2, 3);
    const SPAN = Math.max(8, Math.round(W / 11)); // arch spacing
    const PIER = Math.max(2, Math.round(SPAN * 0.24));
    const floor = H * 0.9;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        sky(clamp((y + 0.5) / (H * 0.45)), c);
        L.rgb[k] = c[0], L.rgb[k + 1] = c[1], L.rgb[k + 2] = c[2];
        const xc = x + 0.5, yc = y + 0.5;
        // far mountains, blue with haze
        if (yc > far(xc)) {
          const s = 0.85 + 0.3 * fbm(x * 0.06, y * 0.1, 3);
          const snow = smooth(far(xc) + 3, far(xc), yc) * smooth(H * 0.33, H * 0.22, far(xc));
          L.put(x, y, [mix(0.32 * s, 0.85, snow), mix(0.42 * s, 0.88, snow), mix(0.58 * s, 0.92, snow)]);
        }
        // forested hills
        if (yc > mid(xc)) {
          const s = 0.7 + 0.6 * fbm(x * 0.25, y * 0.35, 3);
          const lit = clamp(0.5 + (mid(xc - 1) - mid(xc + 1)) * 0.4);
          L.put(x, y, [0.12 * s * (0.7 + 0.6 * lit), 0.3 * s * (0.7 + 0.6 * lit), 0.15 * s]);
        }
        // meadows on the near slope
        if (yc > near(xc)) {
          const s = 0.8 + 0.4 * fbm(x * 0.1, y * 0.4, 3);
          L.put(x, y, [0.3 * s, 0.5 * s, 0.18 * s]);
        }
        // the river on the valley floor
        if (yc > floor && yc < floor + 2 + 2 * Math.sin(x * 0.05)) L.put(x, y, [0.4, 0.6, 0.72]);
      }
    }
    // the viaduct: a deck on round-headed arches, piers down to the valley floor
    const stone = (x: number, y: number) => {
      const course = (y % 2 === 0 ? 0.88 : 1) * (0.85 + 0.3 * hash(Math.floor((x + (y % 2) * 2) / 4), y));
      const shade = 0.8 + 0.2 * Math.sin((x / SPAN) * Math.PI * 2);
      return [0.62 * course * shade, 0.55 * course * shade, 0.47 * course * shade] as Col;
    };
    for (let y = DECK; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const local = ((x % SPAN) + SPAN) % SPAN;
        const inPier = local < PIER;
        // the arch opening between piers: a half circle on top of an open rectangle
        const ox = local - PIER - (SPAN - PIER) / 2, half = (SPAN - PIER) / 2;
        // a semicircle: its crown 3 rows under the deck
        const archTop = DECK + 3 + half - Math.sqrt(Math.max(0, half * half - ox * ox));
        const open = !inPier && y > archTop;
        const ground = Math.max(near(x + 0.5), floor - 1);
        if (y > ground + 1) continue;
        if (y < DECK + 2 || !open) L.put(x, y, stone(x, y));
      }
    }
    // the parapet and rails on top
    for (let x = 0; x < W; x++) {
      L.put(x, DECK - 1, [0.5, 0.45, 0.4]);
      L.put(x, DECK, [0.3, 0.27, 0.25]);
    }
    // pines on the near slope, in front of the viaduct's feet
    for (let i = 0; i < W / 7; i++) {
      const x = hash(i, 4) * W;
      const h = H * (0.06 + 0.12 * hash(i, 5));
      pine(L.put, x, near(x) + h * 0.4 + 2, h, h * 0.3, [0.04, 0.14, 0.07], (side) => (side > 0.4 ? [0.1, 0.28, 0.12] : null));
    }
    const clouds = cloudStrip(W * 3, Math.round(H * 0.04), Math.round(H * 0.3), W * 0.07, 0.45, 5);

    // the train: an engine and carriages, as rows of colours relative to its front
    const CAR = Math.max(9, Math.round(W * 0.06));
    const CARS = 4;
    const LEN = CAR * (CARS + 1) + 2;
    const PUFFS = 40;
    const puffs = new Float32Array(PUFFS * 3); // x, y, born
    let next = 0, lastPuff = -1;

    return (t, rgb) => {
      rgb.set(L.rgb);
      const shift = t * 0.5;
      for (let r = 0; r < clouds.rows; r++) {
        const y = clouds.top + r;
        for (let x = 0; x < W; x++) {
          const i = r * clouds.CW + ((Math.floor(x + shift) % clouds.CW) + clouds.CW) % clouds.CW;
          const cv = clouds.cover[i];
          if (cv < 0.02) continue;
          const k = y * W + x;
          if (y + 0.5 > far(x + 0.5)) continue;
          const l = clouds.light[i];
          blend(rgb, k, mix(0.72, 1, l), mix(0.76, 1, l), mix(0.84, 1, l), cv);
        }
      }
      // where the train's front is: it crosses, then comes round again
      const lap = W + LEN + W * 0.4;
      const front = ((t * W * 0.045 + W * 0.55) % lap) - W * 0.2;
      const top = DECK - 1;
      for (let x = Math.floor(front - LEN); x <= front; x++) {
        if (x < 0 || x >= W) continue;
        const d = front - x; // cells behind the front
        let col: Col | null = null, h = 0;
        if (d < CAR) {
          // the engine: a black boiler with a red buffer beam, a cab at the back, a chimney
          h = d < 1 ? 2 : d > CAR * 0.65 ? 4 : 3;
          col = d < 1 ? [0.6, 0.08, 0.06] : [0.08, 0.08, 0.09];
          if (Math.abs(d - CAR * 0.2) < 0.8) h = 5;
        } else if (d > CAR + 1 && (d - CAR - 1) % (CAR + 1) < CAR) {
          h = 4;
          col = [0.48, 0.12, 0.1];
        }
        if (!col) continue;
        for (let j = 0; j < h; j++) {
          const y = top - j;
          const win = col[0] === 0.48 && j === 2 && (d % 3) < 1.6;
          const roof = j === h - 1 && col[0] === 0.48;
          blend(rgb, y * W + x, win ? 0.95 : roof ? 0.2 : col[0], win ? 0.85 : roof ? 0.18 : col[1], win ? 0.55 : roof ? 0.18 : col[2], 1);
        }
      }
      // smoke: a puff from the chimney every so often; puffs rise, grow, drift back and fade
      const chimney = front - CAR * 0.2;
      if (t - lastPuff > 0.28 || t < lastPuff) {
        lastPuff = t;
        puffs[next * 3] = chimney, puffs[next * 3 + 1] = top - 5, puffs[next * 3 + 2] = t;
        next = (next + 1) % PUFFS;
      }
      for (let i = 0; i < PUFFS; i++) {
        const age = t - puffs[i * 3 + 2];
        if (age < 0 || age > 9) continue;
        const px = puffs[i * 3] - age * 1.2, py = puffs[i * 3 + 1] - age * 1.4 - Math.sqrt(age) * 2;
        const r = 1.2 + age * 0.9;
        const a = 0.55 * (1 - age / 9);
        for (let y = Math.floor(py - r); y <= py + r; y++)
          for (let x = Math.floor(px - r * 1.3); x <= px + r * 1.3; x++) {
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const dd = Math.hypot((x + 0.5 - px) / 1.3, y + 0.5 - py) / r;
            if (dd < 1) {
              const lit = smooth(1, -0.5, (y + 0.5 - py) / r);
              blend(rgb, y * W + x, mix(0.7, 0.97, lit), mix(0.7, 0.97, lit), mix(0.72, 0.97, lit), a * (1 - dd * dd));
            }
          }
      }
    };
  },
};
