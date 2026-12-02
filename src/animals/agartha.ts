/**
 * Agartha: a quiet scene through the seasons instead of an animal.
 *
 * A big old tree stands on the right, one long branch reaching across the top of the screen, with a
 * weeping canopy whose strands hang down and sway. A rope swing hangs from the branch over a lake;
 * the sun glows behind the canopy and its rays slant down through the leaves, light glints on the water, and there's grass (or snow) in
 * the foreground. The Season setting picks spring, summer, autumn or winter, follows today's date,
 * or cycles through all four: the canopy greens, turns gold and red, thins out leaf by leaf until
 * the bare branches show, and comes back in spring. Leaves fall in autumn, snow in winter, blossom in
 * spring, and motes of light drift in summer. A click sends a gust through the tree.
 *
 * Drawn as a full-screen scene (see Animal.scene): one colour per character cell, scaled up into
 * mosaic tiles, with the falling things, glints and the swing drawn as characters on top. Everything
 * that doesn't move is worked out once per screen size; each frame only mixes in the season and the
 * motion.
 */
import { type Animal, type Creature, type Flock } from "../flock";
import { type RGB } from "../ink";
import { clamp, frac, hash3, lerp, rand, smoothstep } from "../math";
import type { Pen } from "../renderer";

// ── Seasons ───────────────────────────────────────────────────────────

interface Season {
  /** Canopy colours: shaded and lit. */
  leafDark: RGB;
  leafLight: RGB;
  /** A sprinkle of a second colour in the canopy (blossom, autumn reds). */
  accent: RGB;
  accentAmount: number;
  /** How much of the canopy is there, 0 bare → 1 full. */
  leaves: number;
  skyHigh: RGB;
  skyLow: RGB;
  forest: RGB;
  lakeDeep: RGB;
  lakeLight: RGB;
  grassDark: RGB;
  grassLight: RGB;
  /** Sunbeam strength. */
  sun: number;
  /** Snow on the ground, branches and far trees, 0 → 1. */
  snow: number;
  /** Falling things per second on a laptop screen, and what they are. */
  fall: number;
  falling: "blossom" | "mote" | "leaf" | "snow";
}

const SEASONS: Season[] = [
  // Spring
  {
    leafDark: [74, 140, 62], leafLight: [168, 218, 110], accent: [255, 196, 222], accentAmount: 0.14, leaves: 0.82,
    skyHigh: [160, 212, 222], skyLow: [232, 238, 204], forest: [64, 118, 74],
    lakeDeep: [36, 138, 158], lakeLight: [140, 218, 216], grassDark: [70, 132, 46], grassLight: [156, 206, 86],
    sun: 0.24, snow: 0, fall: 5, falling: "blossom",
  },
  // Summer
  {
    leafDark: [52, 108, 34], leafLight: [186, 222, 66], accent: [214, 236, 110], accentAmount: 0.1, leaves: 1,
    skyHigh: [146, 204, 196], skyLow: [238, 232, 168], forest: [44, 94, 56],
    lakeDeep: [22, 132, 150], lakeLight: [120, 222, 222], grassDark: [66, 118, 28], grassLight: [178, 212, 56],
    sun: 0.36, snow: 0, fall: 3, falling: "mote",
  },
  // Autumn
  {
    leafDark: [150, 36, 16], leafLight: [255, 168, 48], accent: [255, 214, 84], accentAmount: 0.18, leaves: 0.86,
    skyHigh: [174, 200, 192], skyLow: [252, 216, 152], forest: [122, 96, 52],
    lakeDeep: [32, 122, 138], lakeLight: [156, 212, 200], grassDark: [128, 104, 30], grassLight: [222, 190, 70],
    sun: 0.3, snow: 0, fall: 22, falling: "leaf",
  },
  // Winter
  {
    leafDark: [92, 70, 54], leafLight: [140, 112, 88], accent: [230, 236, 246], accentAmount: 0, leaves: 0,
    skyHigh: [168, 184, 206], skyLow: [214, 222, 232], forest: [84, 94, 112],
    lakeDeep: [72, 98, 126], lakeLight: [170, 192, 214], grassDark: [206, 216, 234], grassLight: [246, 249, 253],
    sun: 0.1, snow: 1, fall: 70, falling: "snow",
  },
];

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** The season at position s (0 spring … 3 winter, fractional between): each holds, then turns. */
function seasonAt(s: number): Season {
  const i = Math.floor(s) % 4;
  const next = (i + 1) % 4;
  const turn = smoothstep(0.55, 1, frac(s));
  if (turn <= 0) return SEASONS[i];
  const a = SEASONS[i];
  const b = SEASONS[next];
  return {
    leafDark: mix(a.leafDark, b.leafDark, turn),
    leafLight: mix(a.leafLight, b.leafLight, turn),
    accent: mix(a.accent, b.accent, turn),
    accentAmount: lerp(a.accentAmount, b.accentAmount, turn),
    // Leaves drop leaf by leaf into winter and come back in spring.
    leaves: lerp(a.leaves, b.leaves, turn),
    skyHigh: mix(a.skyHigh, b.skyHigh, turn),
    skyLow: mix(a.skyLow, b.skyLow, turn),
    forest: mix(a.forest, b.forest, turn),
    lakeDeep: mix(a.lakeDeep, b.lakeDeep, turn),
    lakeLight: mix(a.lakeLight, b.lakeLight, turn),
    grassDark: mix(a.grassDark, b.grassDark, turn),
    grassLight: mix(a.grassLight, b.grassLight, turn),
    sun: lerp(a.sun, b.sun, turn),
    snow: lerp(a.snow, b.snow, turn),
    fall: turn < 0.5 ? a.fall : b.fall,
    falling: turn < 0.5 ? a.falling : b.falling,
  };
}

/** Today's season (northern hemisphere): spring from March, summer June, autumn September, winter December. */
function seasonToday() {
  const m = new Date().getMonth(); // 0 = January
  return [3, 3, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3][m];
}

// ── Noise ─────────────────────────────────────────────────────────────

function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash3(xi, yi, seed);
  const b = hash3(xi + 1, yi, seed);
  const c = hash3(xi, yi + 1, seed);
  const d = hash3(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

const fbm = (x: number, y: number, seed: number) =>
  (valueNoise(x, y, seed) * 0.55 + valueNoise(x * 2.1, y * 2.1, seed + 7) * 0.3 + valueNoise(x * 4.3, y * 4.3, seed + 13) * 0.15);

// ── The layout, worked out once per screen size ───────────────────────

const SKY = 0;
const FOREST = 1;
const LAKE = 2;
const GROUND = 3;

interface Strand {
  col: number;
  top: number;
  length: number;
  phase: number;
  /** 0..1: which strands survive into winter as bare twigs. */
  hardy: number;
}

interface Layout {
  cols: number;
  rows: number;
  /** Width / height of the screen. */
  aspect: number;
  region: Uint8Array;
  /** Texture noise for each region. */
  tex: Float32Array;
  /** Per-cell random number. */
  rnd: Float32Array;
  /** How much canopy could grow here (0 none → 1 thick). */
  canopy: Float32Array;
  /** Leaf clumps: big soft blobs that make the canopy lumpy, lit on top and shaded underneath. */
  clump: Float32Array;
  /** Bark: 0 none, otherwise the shade of the trunk or branch here. */
  wood: Float32Array;
  /** Cells on top of a branch, where snow settles. */
  woodTop: Uint8Array;
  /** Angle from the sun (for the rays) and distance from it (for its glow). */
  beam: Float32Array;
  sunDist: Float32Array;
  /** Fades the rays out lower down. */
  beamFade: Float32Array;
  /** The light rays: centre angle, half-width (radians), and a phase for their slow pulse. */
  rays: [number, number, number][];
  /** Where the sun is, as fractions of the screen, and its radius in screen heights. */
  sun: [number, number, number];
  strands: Strand[];
  /** Lake cells that can glint. */
  glints: number[];
  /** The swing: where its ropes hang from (x, y as fractions of the screen) and the seat's height. */
  ropes: [number, number][];
  seat: number;
  /** The canopy's horizontal extent, for spawning falling leaves. */
  canopyLeft: number;
  canopyRight: number;
}

/** The branch as a quadratic curve, in screen-height units (x from 0 to aspect). */
function branchPoints(A: number) {
  const trunkX = A - 0.05; // at the right edge of the screen, partly off it
  const p0 = [trunkX - 0.02, 0.24];
  const p1 = [A * 0.46, -0.04];
  const p2 = [-0.06, 0.38];
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const x = (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0];
    const y = (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1];
    pts.push([x, y, lerp(0.034, 0.01, t)]);
  }
  return pts;
}

function buildLayout(cols: number, rows: number, aspect: number): Layout {
  const n = cols * rows;
  const A = aspect;
  const region = new Uint8Array(n);
  const tex = new Float32Array(n);
  const rnd = new Float32Array(n);
  const canopy = new Float32Array(n);
  const clump = new Float32Array(n);
  const wood = new Float32Array(n);
  const woodTop = new Uint8Array(n);
  const beam = new Float32Array(n);
  const sunDist = new Float32Array(n);
  const beamFade = new Float32Array(n);
  const trunkX = A - 0.05; // at the right edge of the screen, partly off it
  // The sun sits high, a little left of centre, behind the canopy.
  const sunX = A * 0.42;
  const sunY = 0.1;
  const sunR = 0.045;

  // Branches: the main one, a few hanging off it, and one climbing up from the trunk.
  const main = branchPoints(A);
  const limbs: [number, number, number][][] = [main];
  for (const at of [0.25, 0.42, 0.6, 0.78]) {
    const [bx, by] = main[Math.round(at * 60)];
    const limb: [number, number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      limb.push([bx - 0.12 * t, by + 0.1 * t + 0.05 * t * t, lerp(0.011, 0.004, t)]);
    }
    limbs.push(limb);
  }
  const climb: [number, number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    climb.push([trunkX - 0.01 - 0.16 * t, 0.16 - 0.22 * t, lerp(0.022, 0.008, t)]);
  }
  limbs.push(climb);

  const cellX = (i: number) => ((i + 0.5) / cols) * A;
  const cellY = (j: number) => (j + 0.5) / rows;

  for (let j = 0; j < rows; j++) {
    const Y = cellY(j);
    for (let i = 0; i < cols; i++) {
      const X = cellX(i);
      const k = j * cols + i;
      rnd[k] = hash3(i, j, 91);
      // Ground, lake, far shore and sky, with wobbly edges.
      const shore = 0.5 + 0.045 * fbm(X * 3, 1, 3);
      const water = 0.6 + 0.01 * Math.sin(X * 9);
      const bank = 0.84 + 0.035 * fbm(X * 4, 2, 5) - 0.05 * smoothstep(A * 0.6, A * 0.95, X);
      region[k] = Y > bank ? GROUND : Y > water ? LAKE : Y > shore ? FOREST : SKY;
      tex[k] = region[k] === FOREST ? fbm(X * 9, Y * 9, 11) : region[k] === GROUND ? fbm(X * 14, Y * 22, 17) : fbm(X * 6, Y * 30, 23);

      // Trunk: wider toward the roots, with bark texture.
      const half = 0.045 + 0.04 * Math.pow(Y, 3) + 0.008 * Math.sin(Y * 30);
      if (Y > 0.12 && Math.abs(X - trunkX) < half) {
        const edge = Math.abs(X - trunkX) / half;
        wood[k] = 0.55 + 0.3 * (1 - edge) * fbm(X * 40, Y * 6, 29);
      }

      // Canopy: a band along the top and a cloud around the branch, ragged at the edges.
      let near = 1;
      for (let p = 0; p < main.length; p += 3) near = Math.min(near, Math.hypot(X - main[p][0], Y - main[p][1]));
      const cloud = fbm(X * 5, Y * 5, 41);
      const band = smoothstep(0.2 + 0.08 * cloud, 0.02, Y) * smoothstep(trunkX + 0.18, trunkX - 0.05, X);
      const aroundBranch = smoothstep(0.2 + 0.1 * cloud, 0.02, near) * smoothstep(0.5, 0.3, Y);
      canopy[k] = clamp(Math.max(band, aroundBranch) * (0.55 + 0.6 * cloud), 0, 1);
      clump[k] = fbm(X * 11, Y * 13, 61) * 0.75 + fbm(X * 26, Y * 30, 67) * 0.25;

      // Rays fan down from the sun.
      beam[k] = Math.atan2(Y - sunY, X - sunX);
      sunDist[k] = Math.hypot(X - sunX, Y - sunY);
      beamFade[k] = smoothstep(1.0, 0.25, Y) * smoothstep(sunY - 0.02, sunY + 0.12, Y);
    }
  }

  // Paint the branches.
  for (const limb of limbs) {
    for (let p = 1; p < limb.length; p++) {
      const [x0, y0, w0] = limb[p - 1];
      const [x1, y1] = limb[p];
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const x = lerp(x0, x1, s / steps);
        const y = lerp(y0, y1, s / steps);
        const w = w0;
        const c0 = Math.floor(((x - w) / A) * cols);
        const c1 = Math.ceil(((x + w) / A) * cols);
        const r0 = Math.floor((y - w) * rows);
        const r1 = Math.ceil((y + w) * rows);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
            if (Math.hypot(cellX(c) - x, cellY(r) - y) > w) continue;
            const k = r * cols + c;
            wood[k] = Math.max(wood[k], 0.5 + 0.25 * hash3(c, r, 33));
          }
        }
      }
    }
  }
  for (let k = cols; k < cols * rows; k++) if (wood[k] && !wood[k - cols]) woodTop[k - cols] = 1;

  // Willow strands hanging from the canopy.
  const strands: Strand[] = [];
  for (let c = 0; c < cols; c++) {
    const X = cellX(c);
    if (X > trunkX + 0.1) continue;
    for (let pass = 0; pass < 2; pass++) {
      if (hash3(c, pass, 51) > 0.42) continue;
      let top = -1;
      for (let r = rows - 1; r >= 0; r--) {
        if (canopy[r * cols + c] > 0.35) {
          top = r;
          break;
        }
      }
      if (top < 0) continue;
      const length = Math.round(rows * (0.06 + 0.26 * Math.pow(hash3(c, pass, 52), 1.4)));
      strands.push({ col: c, top: top - Math.round(rows * 0.04 * hash3(c, pass, 53)), length: Math.min(length, Math.round(rows * 0.8) - top), phase: hash3(c, pass, 54) * 6.28, hardy: hash3(c, pass, 55) });
    }
  }

  // Lake cells that can glint, more of them under the sun.
  const glints: number[] = [];
  for (let k = 0; k < n; k++) {
    if (region[k] !== LAKE) continue;
    const X = cellX(k % cols);
    const underSun = Math.exp(-Math.pow((X - sunX) / 0.25, 2));
    if (rnd[k] > 0.985 - 0.06 * underSun) glints.push(k);
  }

  // The swing hangs from the main branch, a little left of centre.
  const ropes: [number, number][] = [];
  for (const fx of [0.4, 0.54]) {
    const X = A * fx;
    let best = main[0];
    for (const p of main) if (Math.abs(p[0] - X) < Math.abs(best[0] - X)) best = p;
    ropes.push([fx, best[1] + best[2] * 0.6]);
  }

  // A handful of broad rays, mostly downward and leaning both ways, each its own width.
  const rays: [number, number, number][] = [];
  const count = 9;
  for (let r = 0; r < count; r++) {
    const spread = (r / (count - 1) - 0.5) * 1.5;
    rays.push([Math.PI / 2 + spread + (hash3(r, 1, 71) - 0.5) * 0.12, 0.045 + 0.06 * hash3(r, 2, 72), hash3(r, 3, 73) * 6.28]);
  }

  return {
    cols, rows, aspect, region, tex, rnd, canopy, clump, wood, woodTop, beam, sunDist, beamFade, rays, sun: [sunX / A, sunY, sunR], strands, glints, ropes,
    seat: 0.8, canopyLeft: 0, canopyRight: (trunkX + 0.12) / A,
  };
}

// ── State ─────────────────────────────────────────────────────────────

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  kind: Season["falling"];
  color: RGB;
  glyph: string;
  /** For motes: how long it has left, s. */
  life: number;
}

interface World {
  layout: Layout | null;
  flakes: Flake[];
  /** A gust from a click: 1 → 0. */
  gust: number;
  /** The season shown this frame. */
  season: Season;
  /** Position in the year, 0 spring … 4 (cycling). */
  year: number;
}

const worlds = new WeakMap<Flock<any>, World>();
function world(flock: Flock<any>): World {
  let w = worlds.get(flock);
  if (!w) worlds.set(flock, (w = { layout: null, flakes: [], gust: 0, season: SEASONS[1], year: 1 }));
  return w;
}

const DEFAULTS = {
  // Shared settings the scene doesn't use, kept at their usual values.
  density: 1, corner: false, direction: 49, speed: 1, sway: 0.04, spread: 0.06, size: 1, farthest: 0.45,
  farBias: 1.6, grip: 2, separation: 300, hueShift: 0, shimmer: 0.3, sparkle: 0.12, fog: 0.75, trail: 0,
  trailFade: 1.3, grid: 1.05, detail: 1.3,
  /** 0 cycle, 1 spring, 2 summer, 3 autumn, 4 winter, 5 today's date. */
  season: 0,
  /** Seconds each season lasts when cycling. */
  seasonLength: 20,
  /** How much the willow strands sway. */
  wind: 1,
  /** How many leaves, flakes and blossoms fall. */
  falling: 1,
  /** Sunbeam strength. */
  sunbeams: 1,
};

type Tune = typeof DEFAULTS;

const SEASON_NAMES = ["Cycle", "Spring", "Summer", "Autumn", "Winter", "Today"];

// ── The animal ────────────────────────────────────────────────────────

export const agartha: Animal<Creature> = {
  key: "agartha",
  label: "Agartha",
  swatch: [120, 200, 120],
  defaults: DEFAULTS,
  // Only cell size applies to a scene; the movement and look settings are for animals.
  hide: ["density", "corner", "direction", "speed", "sway", "spread", "size", "farthest", "farBias", "grip", "separation", "hueShift", "shimmer", "sparkle", "fog", "trail", "trailFade", "grid"],
  controls: [
    ["Agartha", [
      { key: "season", label: "Season", choices: SEASON_NAMES, hint: "Which season it is. Cycle goes round all four; Today follows the date (northern hemisphere)." },
      { key: "seasonLength", label: "Season length", min: 5, max: 120, step: 1, hint: "When cycling, how many seconds each season lasts." },
      { key: "wind", label: "Wind", min: 0, max: 3, step: 0.05, hint: "How much the willow strands and swing sway. Click to send a gust through the tree." },
      { key: "falling", label: "Falling", min: 0, max: 3, step: 0.05, hint: "How many leaves, snowflakes and blossoms drift down." },
      { key: "sunbeams", label: "Sunbeams", min: 0, max: 2, step: 0.05, hint: "How bright the rays of sunlight through the leaves are. 0 leaves just the sun." },
    ]],
  ],
  area: 1e9,
  max: 1,
  scale: 1,
  speed: 0,
  trail: { light: [0, 0, 0], dark: [0, 0, 0] },

  create: (c) => c,
  update() {},

  /** Move the falling things, and the year along when cycling. */
  prepare(flock, dt) {
    const k = flock.tuning as unknown as Tune;
    const w = world(flock);
    const choice = Math.round(k.season);
    if (choice === 0) w.year = (w.year + dt / Math.max(1, k.seasonLength)) % 4;
    else w.year = choice === 5 ? seasonToday() : choice - 1;
    w.season = seasonAt(w.year);
    w.gust = Math.max(0, w.gust - dt * 0.6);

    const W = flock.width;
    const H = flock.height;
    const s = w.season;
    const L = w.layout;
    // New ones, scaled to the screen.
    const rate = s.fall * k.falling * clamp((W * H) / (1440 * 900), 0.3, 2) * (1 + 2 * w.gust);
    let toSpawn = rate * dt;
    while (toSpawn > 0 && w.flakes.length < 500) {
      if (Math.random() > toSpawn) break;
      toSpawn -= 1;
      const fromTree = s.falling !== "snow";
      const x = fromTree && L ? rand(L.canopyLeft, L.canopyRight) * W : rand(-0.05, 1.05) * W;
      const y = fromTree ? rand(0.04, 0.4) * H : -10;
      const f: Flake = { x, y, vx: 0, vy: 0, phase: rand(0, 6.28), kind: s.falling, color: [255, 255, 255], glyph: "*", life: rand(4, 9) };
      if (f.kind === "leaf") {
        f.color = mix(s.leafLight, s.leafDark, Math.random());
        f.glyph = ["*", "~", "%", "&"][Math.floor(Math.random() * 4)];
        f.vy = rand(25, 55);
      } else if (f.kind === "snow") {
        f.color = [240, 246, 255];
        f.glyph = Math.random() < 0.6 ? "." : "*";
        f.vy = rand(30, 70);
      } else if (f.kind === "blossom") {
        f.color = Math.random() < 0.7 ? [255, 196, 222] : [255, 240, 246];
        f.glyph = Math.random() < 0.5 ? "*" : "o";
        f.vy = rand(18, 36);
      } else {
        f.color = [255, 246, 180];
        f.glyph = ".";
        f.vy = rand(-6, 6);
      }
      w.flakes.push(f);
    }
    // Drift, sway, settle.
    const breeze = (14 + 50 * w.gust) * k.wind;
    for (let i = w.flakes.length - 1; i >= 0; i--) {
      const f = w.flakes[i];
      f.phase += dt * (f.kind === "leaf" ? 2.2 : 1.2);
      const sway = Math.sin(f.phase) * (f.kind === "leaf" ? 30 : 12) * Math.max(0.3, k.wind);
      f.x += (sway + breeze * (f.kind === "mote" ? 0.3 : 1)) * dt;
      f.y += f.vy * dt;
      if (f.kind === "mote") {
        f.life -= dt;
        f.y += Math.sin(f.phase * 0.7) * 8 * dt;
      }
      const ground = H * (0.86 + 0.1 * frac(f.phase * 3.7));
      if (f.y > ground || f.x > W + 30 || f.x < -30 || f.life <= 0) w.flakes.splice(i, 1);
    }
  },

  /** A click sends a gust through the tree: strands and swing swing, more leaves (or snow) come down. */
  tap(_x, _y, flock) {
    const w = world(flock);
    w.gust = Math.min(1, w.gust + 0.8);
  },

  scene(img, cols, rows, flock) {
    const w = world(flock);
    const aspect = flock.width / Math.max(1, flock.height);
    if (!w.layout || w.layout.cols !== cols || w.layout.rows !== rows) w.layout = buildLayout(cols, rows, aspect);
    paintScene(img, w.layout, w.season, flock.time, flock.tuning as unknown as Tune, w.gust);
  },

  drawAll(flock, pen) {
    const w = world(flock);
    if (!w.layout) return;
    drawGlints(w.layout, w.season, flock, pen);
    drawSwing(w.layout, flock, pen, w.gust);
    for (const f of w.flakes) {
      const fade = f.kind === "mote" ? Math.min(1, f.life / 2) : 1;
      if (f.kind === "leaf" || f.kind === "blossom") pen.spot(f.x, f.y, f.glyph, mix(f.color, [255, 255, 255], 0.25), f.color, 1);
      else pen.dot(f.x, f.y, f.glyph, f.color, 1, 1 - fade);
    }
  },
};

// ── Painting ──────────────────────────────────────────────────────────

function paintScene(img: Uint8ClampedArray, L: Layout, s: Season, t: number, k: Tune, gust: number) {
  const { cols, rows, region, tex, rnd, canopy, clump, wood, woodTop, beam, sunDist, beamFade, rays } = L;
  const sunR = L.sun[2];
  // Warm in summer and autumn, pale in winter.
  const sunCore: RGB = mix([236, 240, 250], [255, 248, 214], clamp(s.sun / 0.3, 0, 1));
  const sunGlow = 0.35 + 1.6 * s.sun;
  // Each ray slowly brightens and fades.
  const rayStrength = rays.map(([, , ph]) => 0.55 + 0.45 * Math.sin(t * 0.35 + ph));
  const beamAmount = s.sun * k.sunbeams;
  // How much canopy there is: a leaf at a cell stays while its random number is under this.
  const leaves = s.leaves;
  for (let j = 0; j < rows; j++) {
    const Y = (j + 0.5) / rows;
    for (let i = 0; i < cols; i++) {
      const k2 = j * cols + i;
      let r: number;
      let g: number;
      let b: number;
      const reg = region[k2];
      const tx = tex[k2];
      if (reg === SKY) {
        const h = clamp(Y / 0.55, 0, 1);
        r = lerp(s.skyHigh[0], s.skyLow[0], h);
        g = lerp(s.skyHigh[1], s.skyLow[1], h);
        b = lerp(s.skyHigh[2], s.skyLow[2], h);
      } else if (reg === FOREST) {
        const d = 0.6 + 0.5 * tx;
        r = s.forest[0] * d;
        g = s.forest[1] * d;
        b = s.forest[2] * d;
        // Snow on the far trees.
        if (s.snow > 0 && tx > 0.6) {
          const sn = s.snow * 0.8 * smoothstep(0.6, 0.78, tx);
          r = lerp(r, 230, sn);
          g = lerp(g, 236, sn);
          b = lerp(b, 245, sn);
        }
      } else if (reg === LAKE) {
        // Ripples drift across; lighter toward the far shore, where it reflects the sky.
        const ripple = 0.5 + 0.5 * Math.sin(Y * 140 + t * 1.6 + tx * 6);
        const far = smoothstep(0.75, 0.6, Y);
        const m = clamp(0.25 + 0.35 * ripple + 0.3 * far, 0, 1);
        r = lerp(s.lakeDeep[0], s.lakeLight[0], m);
        g = lerp(s.lakeDeep[1], s.lakeLight[1], m);
        b = lerp(s.lakeDeep[2], s.lakeLight[2], m);
      } else {
        const m = clamp(tx * 1.3 - 0.1 + 0.15 * (rnd[k2] - 0.5), 0, 1);
        r = lerp(s.grassDark[0], s.grassLight[0], m);
        g = lerp(s.grassDark[1], s.grassLight[1], m);
        b = lerp(s.grassDark[2], s.grassLight[2], m);
        // The tree's shadow, toward the right.
        const shade = 0.25 * smoothstep(0.3, 0.9, (i / cols) * L.aspect / L.aspect);
        r *= 1 - shade;
        g *= 1 - shade;
        b *= 1 - shade * 0.7;
      }

      // The sun: a bright disc with a glow around it, behind the tree.
      const sd = sunDist[k2];
      if (reg === SKY && sd < sunR * 6) {
        if (sd < sunR) {
          r = sunCore[0];
          g = sunCore[1];
          b = sunCore[2];
        } else {
          const glow = Math.pow(1 - (sd - sunR) / (sunR * 5), 2) * 0.75 * Math.min(1, sunGlow);
          r = lerp(r, sunCore[0], glow);
          g = lerp(g, sunCore[1], glow);
          b = lerp(b, sunCore[2], glow);
        }
      }

      // Bark.
      const wd = wood[k2];
      if (wd) {
        const bark = wd * (0.85 + 0.3 * rnd[k2]);
        r = 92 * bark;
        g = 62 * bark;
        b = 44 * bark;
        // Snow along the tops of the branches.
      } else if (woodTop[k2] && s.snow > 0) {
        r = lerp(r, 238, s.snow);
        g = lerp(g, 242, s.snow);
        b = lerp(b, 250, s.snow);
      }

      // Leaves grow in clumps; as the season thins them, the clumps shrink and break up (each cell
      // also has its own moment to drop), so sky and branches show through.
      const cp = canopy[k2];
      const cl = clump[k2];
      if (cp > 0.25 && leaves > 0) {
        const body = cp * (0.55 + 0.7 * cl);
        const keep = body > 0.62 - 0.32 * leaves && rnd[k2] < 0.15 + leaves;
        if (keep) {
          // Lit on top of each clump and toward the sky, shaded underneath and inside.
          const lit = clamp((cl - 0.35) * 1.9 + 0.3 * (1 - Y * 2.2) + 0.18 * (rnd[k2] - 0.5), 0, 1);
          const accent = rnd[k2] > 1 - s.accentAmount;
          const c = accent ? mix(s.accent, s.leafLight, rnd[k2] * 0.6) : mix(s.leafDark, s.leafLight, lit);
          r = c[0];
          g = c[1];
          b = c[2];
        }
      }

      // Light: the sun's bloom spills over the leaves near it, and broad rays fan down through
      // everything, softest at their edges and fading with distance.
      let light = 0;
      // The sun burns through the leaves at its core, with a wide bloom around it.
      if (sd < sunR * 1.3) {
        const core = 0.85 * Math.min(1, sunGlow) * (1 - Math.max(0, sd - sunR) / (sunR * 0.3));
        r = lerp(r, sunCore[0], core);
        g = lerp(g, sunCore[1], core);
        b = lerp(b, sunCore[2], core);
      }
      if (sd < sunR * 8) light += Math.pow(1 - sd / (sunR * 8), 2.2) * 0.9 * sunGlow;
      if (beamAmount > 0 && beamFade[k2] > 0) {
        const a = beam[k2];
        let ray = 0;
        for (let q = 0; q < rays.length; q++) {
          const off = Math.abs(a - rays[q][0]);
          const half = rays[q][1];
          if (off < half) {
            const edge = 1 - off / half;
            ray = Math.max(ray, edge * edge * (3 - 2 * edge) * rayStrength[q]);
          }
        }
        light += ray * beamAmount * beamFade[k2] * 2.8 * (1 - 0.4 * Math.min(1, sd));
      }
      if (light > 0) {
        r += (sunCore[0] - r * 0.4) * light;
        g += (sunCore[1] - g * 0.4) * light;
        b += (sunCore[2] - b * 0.5) * light * 0.9;
      }

      const o = k2 * 4;
      img[o] = r;
      img[o + 1] = g;
      img[o + 2] = b;
      img[o + 3] = 255;
    }
  }

  // Willow strands: hanging, swaying more toward their tips, beaded with leaves. Bare twigs in winter.
  const sway = (0.6 + 2.2 * gust) * k.wind;
  for (const st of L.strands) {
    const bare = leaves < 0.25;
    // In winter only some strands remain, as thin bare twigs.
    if (bare && st.hardy > 0.3) continue;
    const visible = Math.round(st.length * (bare ? 0.55 : Math.min(1, 0.35 + leaves * 0.75)));
    for (let d = 0; d < visible; d++) {
      const row = st.top + d;
      if (row < 0 || row >= rows) continue;
      const along = d / Math.max(1, st.length);
      const shift = Math.round(Math.sin(t * 0.9 + st.phase + row * 0.05) * sway * along * 2.2);
      const col = st.col + shift;
      if (col < 0 || col >= cols) continue;
      const k2 = row * cols + col;
      // Gaps between the leaves along the strand (and more of them as the leaves drop).
      if (rnd[k2] > (bare ? 0.75 : 0.35 + 0.6 * leaves)) continue;
      const o = k2 * 4;
      if (bare) {
        // A thin twig: darken what's behind rather than painting a solid block.
        img[o] = lerp(img[o], 104, 0.55);
        img[o + 1] = lerp(img[o + 1], 84, 0.55);
        img[o + 2] = lerp(img[o + 2], 70, 0.55);
        continue;
      }
      const lit = clamp(0.25 + 0.55 * (1 - along) + 0.3 * (rnd[k2] - 0.5) + 0.2 * Math.sin(st.phase * 3), 0, 1);
      const c = rnd[k2] > 1 - s.accentAmount ? s.accent : mix(s.leafDark, s.leafLight, lit);
      img[o] = c[0];
      img[o + 1] = c[1];
      img[o + 2] = c[2];
    }
  }
}

/** Glints on the water: a few cells twinkle, brighter in the sun's path. */
function drawGlints(L: Layout, s: Season, flock: Flock<any>, pen: Pen) {
  const { cols } = L;
  const cw = pen.cw;
  const ch = pen.ch;
  const t = flock.time;
  const strength = 0.35 + s.sun * 1.8;
  for (const k of L.glints) {
    const tw = Math.sin(t * 2.6 + L.rnd[k] * 400);
    if (tw < 0.75) continue;
    const x = ((k % cols) + 0.5) * cw;
    const y = (Math.floor(k / cols) + 0.5) * ch;
    const glyph = tw > 0.93 ? "*" : "+";
    pen.dot(x, y, glyph, [255, 255, 240], 1, 1 - clamp(strength * (tw - 0.6) * 2.5, 0, 1));
  }
}

/** The rope swing: two ropes from the branch and a wooden seat, swinging gently. */
function drawSwing(L: Layout, flock: Flock<any>, pen: Pen, gust: number) {
  const W = flock.width;
  const H = flock.height;
  const k = flock.tuning as unknown as Tune;
  const angle = (0.05 + 0.12 * gust) * k.wind * Math.sin(flock.time * 1.1);
  const ROPE: RGB = [214, 190, 140];
  const bottoms: [number, number][] = [];
  for (const [fx, fy] of L.ropes) {
    const x0 = fx * W;
    const y0 = fy * H;
    const len = (L.seat - fy) * H;
    const x1 = x0 + Math.sin(angle) * len;
    const y1 = y0 + Math.cos(angle) * len;
    // Solid rope cells, so it reads against leaves and water alike.
    const steps = Math.max(2, Math.round(len / (pen.ch * 0.8)));
    for (let s = 0; s <= steps; s++) pen.spot(lerp(x0, x1, s / steps), lerp(y0, y1, s / steps), "|", [120, 96, 60], ROPE, 1);
    bottoms.push([x1, y1]);
  }
  // The seat: a plank of wood a little wider than the ropes.
  const [[ax, ay], [bx, by]] = bottoms;
  const over = (bx - ax) * 0.12;
  const steps = Math.max(2, Math.round((bx - ax + 2 * over) / (pen.cw * 0.9)));
  for (let s = 0; s <= steps; s++) {
    const f = s / steps;
    pen.spot(lerp(ax - over, bx + over, f), lerp(ay, by, f), "=", [70, 46, 30], [150, 106, 66], 1);
  }
}
