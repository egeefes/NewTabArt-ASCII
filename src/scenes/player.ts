/**
 * Plays a scene on a canvas as coloured characters.
 *
 * Cheap by design: everything still in a scene is laid out once when it starts; each frame the
 * scene paints colours and they become characters (a small grid of glyph and colour numbers).
 * With WebGL that grid goes to the GPU as one small texture and a single draw shades every
 * character from a glyph texture, so the screen costs next to nothing however much moves.
 * Without WebGL, only the cells that changed are copied from a glyph atlas on a 2D canvas.
 * A scene redraws 15 times a second, and not at all in a hidden tab.
 */
import { shader, type Scene } from "./kit";

export const SCENE_DEFAULTS = {
  /** How fast things move. */
  speed: 1,
  /** 0 ASCII letters, 1 dots. */
  look: 0,
  /** Finer or coarser characters. */
  detail: 1,
};
export type SceneTuning = typeof SCENE_DEFAULTS;

/** Most cells drawn at once; a huge screen gets bigger characters instead of more of them. */
const MAX_CELLS = 42000;

interface Grid {
  W: number;
  H: number;
  /** Device pixels a cell, and where cell (0, 0) starts (negative when a fixed scene is cropped). */
  cell: number;
  ox: number;
  oy: number;
  cw: number;
  ch: number;
}

interface Backend {
  /** The grid or the glyph size changed. */
  resize(g: Grid): void;
  /** New glyphs or palette (a new look or scene). */
  style(glyphs: string[], palette: string[], ground: string): void;
  /** Show a frame. `full` redraws everything (the 2D canvas otherwise draws only changes). */
  draw(chars: Uint8Array, color: Uint8Array, full: boolean): void;
}

export class ScenePlayer {
  tuning: SceneTuning = { ...SCENE_DEFAULTS };
  scene: Scene | null = null;
  private backend: Backend;
  private grid: Grid = { W: 0, H: 0, cell: 1, ox: 0, oy: 0, cw: 0, ch: 0 };
  private rgb = new Float32Array(0);
  private chars = new Uint8Array(0);
  private color = new Uint8Array(0);
  private full = true;
  private paint: ((t: number, rgb: Float32Array) => void) | null = null;
  private shade: ReturnType<typeof shader> | null = null;
  private layoutKey = "";
  // the clock
  private t = 0;
  private last = 0;
  private skipped = 0;
  private raf = 0;
  private active = false;
  private reported = false;
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  private resizeObserver: ResizeObserver;
  private resizeTimer = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private options: { ignoreReducedMotion?: boolean } = {},
  ) {
    const font = getComputedStyle(canvas).fontFamily || "ui-monospace, monospace";
    this.backend = glBackend(canvas, font, () => this.restyle()) ?? canvasBackend(canvas, font);
    this.resizeObserver = new ResizeObserver(() => {
      // Coalesce a drag-resize into one rebuild.
      clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.layout(), 120);
    });
    this.resizeObserver.observe(canvas);
    this.reducedMotion.addEventListener("change", this.schedule);
    document.addEventListener("visibilitychange", this.schedule);
    // Canvas text can't trigger a webfont load; once the mono face is in, draw the glyphs again.
    document.fonts?.load(`600 16px ${font}`).then(() => this.restyle());
  }

  private get still() {
    return !this.options.ignoreReducedMotion && this.reducedMotion.matches;
  }

  /** Start playing a scene (with these tweaks, if given). */
  show(scene: Scene, tuning?: Partial<SceneTuning>) {
    this.scene = scene;
    this.tuning = { ...SCENE_DEFAULTS, ...tuning };
    this.t = 0;
    this.layoutKey = "";
    this.paint = null;
    this.layout();
  }

  set(key: keyof SceneTuning, value: number | boolean) {
    if (this.tuning[key] === Number(value)) return;
    this.tuning[key] = Number(value);
    if (key === "look") this.rebuild(false);
    else if (key === "detail") this.layout();
    if (this.still) this.drawStill();
  }

  /** Run (true) or stop (false), when another kind of thing is on screen. */
  setActive(on: boolean) {
    this.active = on;
    if (!on) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      return;
    }
    this.layout();
    this.schedule();
  }

  destroy() {
    this.setActive(false);
    this.resizeObserver.disconnect();
    this.reducedMotion.removeEventListener("change", this.schedule);
    document.removeEventListener("visibilitychange", this.schedule);
  }

  // ── the grid ─────────────────────────────────────────────────

  private layout() {
    if (!this.active || !this.scene) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    let W: number, H: number;
    if (this.scene.size) {
      [W, H] = this.scene.size;
    } else {
      // About 210 characters across a desktop window, never smaller than ~5px or bigger than ~13px.
      let css = Math.min(13, Math.max(5.5, rect.width / 210)) / this.tuning.detail;
      if ((rect.width / css) * (rect.height / css) > MAX_CELLS) css = Math.sqrt((rect.width * rect.height) / MAX_CELLS);
      W = Math.max(24, Math.ceil(rect.width / css));
      H = Math.max(16, Math.ceil(rect.height / css));
    }
    const key = `${this.scene.key}:${W}x${H}:${cw}x${ch}`;
    if (key === this.layoutKey) return;
    const regrid = !this.paint || W !== this.grid.W || H !== this.grid.H;
    this.layoutKey = key;
    // Square cells covering the screen, centred (a fixed-size scene is cropped at the edges).
    const cell = Math.max(cw / W, ch / H);
    this.grid = { W, H, cell, ox: (cw - cell * W) / 2, oy: (ch - cell * H) / 2, cw, ch };
    this.backend.resize(this.grid);
    if (regrid) {
      const N = W * H;
      this.rgb = new Float32Array(N * 3);
      this.chars = new Uint8Array(N);
      this.color = new Uint8Array(N);
      this.rebuild(true);
    } else this.restyle();
    this.full = true;
    this.step(false);
  }

  /** Lay the scene out again (newGrid) and/or work out its palette for the current look. */
  private rebuild(newGrid: boolean) {
    const scene = this.scene;
    const { W, H } = this.grid;
    if (!scene || !W) return;
    if (newGrid || !this.paint) this.paint = scene.build(W, H);
    this.shade = shader(this.tuning.look, W, H);
    // A few moments of the scene, for colours to draw it in.
    for (const t of [0, 3.7, 8.3]) {
      this.paint(this.t + t, this.rgb);
      this.shade.sample(this.rgb);
    }
    this.shade.finish();
    this.restyle();
    if (!newGrid) this.step(false);
  }

  private restyle() {
    if (!this.shade || !this.scene) return;
    this.backend.style(this.shade.glyphs, this.shade.palette, this.scene.ground);
    this.full = true;
    if (this.active && this.paint) this.step(false);
  }

  // ── the clock ────────────────────────────────────────────────

  private schedule = () => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!this.active || document.hidden) return;
    if (this.still) {
      this.drawStill();
      return;
    }
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  };

  private frame = () => {
    // The next frame is asked for first, so one bad frame can't stop the scene for good.
    this.raf = requestAnimationFrame(this.frame);
    const now = performance.now();
    if (now < this.last) this.last = now;
    const interval = 1000 / (this.scene?.fps ?? 15);
    // Wait until a frame is due, but never skip more than 8 refreshes in a row (a stuck clock).
    if (now - this.last < interval - 2 && this.skipped < 8) {
      this.skipped++;
      return;
    }
    const forced = now - this.last < interval - 2;
    this.skipped = 0;
    const dt = forced ? interval / 1000 : Math.min(0.15, (now - this.last) / 1000);
    this.last = now;
    this.t += dt * this.tuning.speed;
    this.step(true);
  };

  /** Paint (if `move`, at the new time), turn into characters, and show. */
  private step(move: boolean) {
    if (!this.paint || !this.shade) return;
    try {
      if (move || this.full) {
        this.paint(this.t, this.rgb);
        this.shade.run(this.rgb, this.chars, this.color);
      }
      this.backend.draw(this.chars, this.color, this.full);
      this.full = false;
    } catch (err) {
      if (!this.reported) console.error("[ascii-animals] scene frame failed", err);
      this.reported = true;
    }
  }

  /** Reduced motion: one still moment. */
  private drawStill() {
    if (!this.active) return;
    if (this.t < 6) this.t = 6;
    this.full = true;
    this.step(true);
  }
}

// ── WebGL: one draw for the whole screen ─────────────────────────

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D cells; // r: glyph (0 blank), g: palette colour
uniform sampler2D atlas;        // the glyphs side by side, white on clear
uniform sampler2D pal;          // the palette, one texel a colour
uniform vec2 origin;            // where cell (0, 0) starts, in device px from the top-left
uniform float cell;             // device px a cell
uniform float slot;             // px a glyph in the atlas
uniform vec2 size;              // canvas px
uniform ivec2 grid;
uniform vec3 ground;
out vec4 o;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - origin;
  ivec2 c = ivec2(floor(p / cell));
  if (c.x < 0 || c.y < 0 || c.x >= grid.x || c.y >= grid.y) { o = vec4(ground, 1.0); return; }
  uvec4 d = texelFetch(cells, c, 0);
  if (d.r == 0u) { o = vec4(ground, 1.0); return; }
  vec2 local = (p - vec2(c) * cell) / cell;
  ivec2 a = ivec2(int(d.r) * int(slot) + int(local.x * slot), int(local.y * slot));
  float m = texelFetch(atlas, a, 0).a;
  vec3 col = texelFetch(pal, ivec2(int(d.g), 0), 0).rgb;
  o = vec4(mix(ground, col, m), 1.0);
}`;

/** Is there a graphics card behind WebGL? Asked on a spare canvas: a canvas keeps its first kind of context. */
function hardwareWebGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    // Drawn in software (SwiftShader, llvmpipe…), WebGL does every pixel on the CPU, which costs far
    // more than the 2D canvas redrawing a few changed characters.
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

function glBackend(canvas: HTMLCanvasElement, font: string, restored: () => void): Backend | null {
  if (!hardwareWebGL()) return null;
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "low-power" });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const glyphCanvas = document.createElement("canvas");
  let grid: Grid | null = null;
  let glyphs: string[] = [" "];
  let palette: string[] = ["#fff"];
  let ground = [0, 0, 0];
  let slot = 8;
  let prog: WebGLProgram, cellsTex: WebGLTexture, atlasTex: WebGLTexture, palTex: WebGLTexture;
  let u: Record<string, WebGLUniformLocation | null> = {};
  let cellData = new Uint8Array(0);

  const init = () => {
    const g = gl!;
    const compile = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    prog = g.createProgram()!;
    g.attachShader(prog, compile(g.VERTEX_SHADER, VERT));
    g.attachShader(prog, compile(g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog) ?? "link");
    g.useProgram(prog);
    const buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(prog, "p");
    g.enableVertexAttribArray(loc);
    g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    const tex = () => {
      const t = g.createTexture()!;
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      return t;
    };
    cellsTex = tex();
    atlasTex = tex();
    palTex = tex();
    u = {};
    for (const n of ["cells", "atlas", "pal", "origin", "cell", "slot", "size", "grid", "ground"]) u[n] = g.getUniformLocation(prog, n);
    g.uniform1i(u.cells, 0);
    g.uniform1i(u.atlas, 1);
    g.uniform1i(u.pal, 2);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
  };
  try {
    init();
  } catch (err) {
    console.warn("[ascii-animals] WebGL unavailable, drawing scenes on a 2D canvas", err);
    return null;
  }

  const uploadGlyphs = () => {
    const g = gl!;
    slot = Math.max(2, Math.ceil(grid?.cell ?? 8));
    glyphCanvas.width = slot * glyphs.length;
    glyphCanvas.height = slot;
    const a = glyphCanvas.getContext("2d")!;
    a.clearRect(0, 0, glyphCanvas.width, slot);
    a.fillStyle = "#fff";
    a.font = `600 ${(slot * 1.32).toFixed(1)}px ${font}`;
    a.textAlign = "center";
    a.textBaseline = "middle";
    glyphs.forEach((ch, i) => {
      a.save();
      a.beginPath();
      a.rect(i * slot, 0, slot, slot);
      a.clip();
      a.fillText(ch, i * slot + slot / 2, slot / 2 + slot * 0.04);
      a.restore();
    });
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, atlasTex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, glyphCanvas);
  };
  const uploadPalette = () => {
    const g = gl!;
    const px = new Uint8Array(256 * 4);
    palette.forEach((css, i) => {
      const m = css.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
      px.set([m[0], m[1], m[2], 255], i * 4);
    });
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, palTex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 256, 1, 0, g.RGBA, g.UNSIGNED_BYTE, px);
  };
  const setUniforms = () => {
    const g = gl!;
    if (!grid) return;
    g.viewport(0, 0, grid.cw, grid.ch);
    g.uniform2f(u.origin, grid.ox, grid.oy);
    g.uniform1f(u.cell, grid.cell);
    g.uniform1f(u.slot, slot);
    g.uniform2f(u.size, grid.cw, grid.ch);
    g.uniform2i(u.grid, grid.W, grid.H);
    g.uniform3f(u.ground, ground[0], ground[1], ground[2]);
  };

  // A lost GPU context (driver reset, sleep) comes back by itself; set everything up again then.
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => {
    init();
    uploadGlyphs();
    uploadPalette();
    restored();
  });

  return {
    resize(g) {
      grid = g;
      canvas.width = g.cw;
      canvas.height = g.ch;
      cellData = new Uint8Array(g.W * g.H * 2);
      uploadGlyphs();
    },
    style(gs, pal, gr) {
      glyphs = gs;
      palette = pal;
      ground = [1, 3, 5].map((i) => parseInt(gr.slice(i, i + 2), 16) / 255);
      uploadGlyphs();
      uploadPalette();
    },
    draw(chars, color) {
      const g = gl!;
      if (!grid || g.isContextLost()) return;
      for (let k = 0, i = 0; k < chars.length; k++, i += 2) {
        cellData[i] = chars[k];
        cellData[i + 1] = color[k];
      }
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, cellsTex);
      g.texImage2D(g.TEXTURE_2D, 0, g.RG8UI, grid.W, grid.H, 0, g.RG_INTEGER, g.UNSIGNED_BYTE, cellData);
      setUniforms();
      g.drawArrays(g.TRIANGLES, 0, 3);
    },
  };
}

// ── 2D canvas: copy only the cells that changed ──────────────────

function canvasBackend(canvas: HTMLCanvasElement, font: string): Backend {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const atlas = document.createElement("canvas");
  const actx = atlas.getContext("2d")!;
  const slots = new Map<number, number>();
  let grid: Grid | null = null;
  let xs = new Int32Array(0), ys = new Int32Array(0);
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  let glyphs: string[] = [" "];
  let palette: string[] = ["#fff"];
  let ground = "#000";
  let lastChars = new Uint8Array(0), lastColor = new Uint8Array(0);

  const glyph = (code: number, i: number) => {
    const key = code * 256 + i;
    let s = slots.get(key);
    if (s !== undefined) return s;
    if (slots.size === 1024) slots.clear();
    s = slots.size;
    const sw = atlas.width / 32;
    const x = (s % 32) * sw + 1, y = Math.floor(s / 32) * sw + 1, c = sw - 2;
    // Each slot is opaque, background included, so a changed cell is one copy.
    actx.fillStyle = ground;
    actx.fillRect(x - 1, y - 1, sw, sw);
    actx.save();
    actx.beginPath();
    actx.rect(x - 1, y - 1, sw, sw);
    actx.clip();
    actx.font = `600 ${(c * 1.32).toFixed(1)}px ${font}`;
    actx.textAlign = "center";
    actx.textBaseline = "middle";
    actx.fillStyle = palette[i] ?? "#fff";
    actx.fillText(glyphs[code] ?? "", x + c / 2, y + c / 2 + c * 0.04);
    actx.restore();
    slots.set(key, s);
    return s;
  };

  return {
    resize(g) {
      grid = g;
      canvas.width = g.cw;
      canvas.height = g.ch;
      xs = Int32Array.from({ length: g.W + 1 }, (_, x) => Math.round(g.ox + x * g.cell));
      ys = Int32Array.from({ length: g.H + 1 }, (_, y) => Math.round(g.oy + y * g.cell));
      // Only the cells that land on screen are drawn.
      x0 = 0;
      while (x0 < g.W && xs[x0 + 1] <= 0) x0++;
      x1 = g.W;
      while (x1 > 0 && xs[x1 - 1] >= g.cw) x1--;
      y0 = 0;
      while (y0 < g.H && ys[y0 + 1] <= 0) y0++;
      y1 = g.H;
      while (y1 > 0 && ys[y1 - 1] >= g.ch) y1--;
      const sw = Math.ceil(g.cell) + 2;
      atlas.width = sw * 32;
      atlas.height = sw * 32;
      slots.clear();
      lastChars = new Uint8Array(g.W * g.H);
      lastColor = new Uint8Array(g.W * g.H);
    },
    style(gs, pal, gr) {
      glyphs = gs;
      palette = pal;
      ground = gr;
      slots.clear();
    },
    draw(chars, color, full) {
      if (!grid) return;
      const W = grid.W;
      ctx.fillStyle = ground;
      if (full) ctx.fillRect(0, 0, canvas.width, canvas.height);
      const sw = atlas.width / 32;
      for (let y = y0; y < y1; y++) {
        const top = ys[y], h = ys[y + 1] - top;
        for (let x = x0, k = y * W + x0; x < x1; x++, k++) {
          const c = chars[k], i = color[k];
          if (!full && c === lastChars[k] && i === lastColor[k]) continue;
          const left = xs[x], w = xs[x + 1] - left;
          if (c === 0) {
            if (!full) ctx.fillRect(left, top, w, h);
          } else {
            const s = glyph(c, i);
            ctx.drawImage(atlas, (s % 32) * sw + 1, Math.floor(s / 32) * sw + 1, w, h, left, top, w, h);
          }
        }
      }
      lastChars.set(chars);
      lastColor.set(color);
    },
  };
}
