import { ANIMALS, type AnimalKey } from "./animals";
import { Flock, type Animal, type Tuning } from "./flock";
import { AsciiRenderer, type Theme } from "./renderer";

const STEP = 1 / 60;

/** A built-in animal by name, or any Animal definition. */
const resolve = (animal: AnimalKey | Animal<any>) => (typeof animal === "string" ? ANIMALS[animal] : animal);
const MAX_STEPS = 8;
/**
 * Frame-rate cap. Displays run at 60–120 Hz, but the animals move on a coarse character grid, so 30
 * redraws a second looks the same and costs a quarter of a 120 Hz Mac's work.
 */
const FPS = 30;

/**
 * Wires a Flock + AsciiRenderer to a canvas: fixed-timestep loop, resize,
 * click-to-startle, switching animals, pausing off-screen, and
 * prefers-reduced-motion.
 */
export class AnimalEngine {
  /** The current animal's live knobs; change them through set() so resizes and repaints happen. */
  tuning: Tuning;
  animal: Animal<any>;
  private flock: Flock<any>;
  private renderer: AsciiRenderer;
  private count?: number;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private visible = true;
  private reducedMotion: MediaQueryList;
  private ignoreReducedMotion = false;
  private sturdy = false;
  /** Show a still frame instead of animating? */
  private get still() {
    return !this.ignoreReducedMotion && this.reducedMotion.matches;
  }
  private resizeObserver: ResizeObserver;
  private intersectionObserver: IntersectionObserver;
  private disposed = false;
  /** Stopped while something else (a scene) is on screen. */
  private paused = false;

  /**
   * count pins the population; tuning overrides any of the animal's defaults. ignoreReducedMotion
   * keeps animating even when the device asks for reduced motion (otherwise it shows a still frame).
   * sturdy turns on fixes for iPhone Safari: the animation survives a failed frame and false
   * "off screen" reports, and size reports that change nothing are skipped.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    {
      animal = "butterflies",
      count,
      theme = "light",
      tuning,
      ignoreReducedMotion = false,
      sturdy = false,
    }: { animal?: AnimalKey | Animal<any>; count?: number; theme?: Theme; tuning?: Partial<Tuning>; ignoreReducedMotion?: boolean; sturdy?: boolean } = {},
  ) {
    this.ignoreReducedMotion = ignoreReducedMotion;
    this.sturdy = sturdy;
    this.count = count;
    this.animal = resolve(animal);
    this.tuning = { ...this.animal.defaults, ...tuning } as Tuning;
    this.flock = new Flock(this.animal, this.tuning, count);
    this.renderer = new AsciiRenderer(canvas, this.tuning);
    this.renderer.setFontFamily(getComputedStyle(canvas).fontFamily);
    this.renderer.setAnimal(this.animal, this.tuning);
    this.renderer.setTheme(theme);
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    // Pause only when the canvas is really out of view (scrolled away in a longer page). iPhone Safari
    // can briefly report a full-screen canvas as not intersecting while its toolbars move, and an
    // animation stopped then never restarted, so a full-screen canvas always counts as visible.
    // (Hidden tabs pause anyway: browsers stop animation frames for them.)
    this.intersectionObserver = new IntersectionObserver(([entry]) => {
      const fullScreen = this.sturdy && entry.boundingClientRect.width >= window.innerWidth - 1;
      this.visible = entry.isIntersecting || fullScreen;
      this.schedule();
    });
    this.intersectionObserver.observe(canvas);

    this.reducedMotion.addEventListener("change", this.onMotionPreference);
    window.addEventListener("pointerdown", this.onPointerDown, { passive: true });

    this.resize();
    // Canvas text can't trigger a webfont load; once the mono face is in, redraw.
    document.fonts?.load(`600 16px ${getComputedStyle(canvas).fontFamily}`).then(() => {
      if (!this.disposed && this.still) this.drawStill();
    });
    this.schedule();
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    this.reducedMotion.removeEventListener("change", this.onMotionPreference);
    window.removeEventListener("pointerdown", this.onPointerDown);
  }

  /** Stop (true) while something else is on screen, or carry on (false), filling the screen afresh. */
  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.raf);
      return;
    }
    // The canvas may have been hidden, and the window resized meanwhile.
    this.lastSize = "";
    this.resize();
    this.schedule();
  }

  /** Swap in another animal with its own defaults (plus any overrides); the screen fills with it at once. */
  setAnimal(animal: AnimalKey | Animal<any>, tuning?: Partial<Tuning>) {
    this.animal = resolve(animal);
    this.tuning = { ...this.animal.defaults, ...tuning } as Tuning;
    this.flock = new Flock(this.animal, this.tuning, this.count);
    this.renderer.setAnimal(this.animal, this.tuning);
    // The new flock doesn't know the screen size yet, so this resize must run even if the size is unchanged.
    this.lastSize = "";
    this.resize();
  }

  set(key: string, value: number | boolean) {
    this.tuning[key] = value;
    if (key === "detail") {
      this.lastSize = "";
      this.resize();
    }
    else if (key === "hueShift" || key === "grid") this.renderer.restyle();
    if (this.still) this.drawStill();
  }

  setTheme(theme: Theme) {
    this.renderer.setTheme(theme);
    if (this.still) this.drawStill();
  }

  private lastSize = "";

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (this.paused || rect.width < 1 || rect.height < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Skip size reports that change nothing (iPhone Safari sends many while its toolbar moves):
    // each real resize reallocates the canvases, which is expensive.
    const size = `${Math.round(rect.width)}x${Math.round(rect.height)}@${dpr}`;
    if (this.sturdy && size === this.lastSize) return;
    this.lastSize = size;
    this.renderer.resize(rect.width, rect.height, dpr);
    this.flock.resize(rect.width, rect.height);
    if (this.still) this.drawStill();
  }

  private schedule() {
    cancelAnimationFrame(this.raf);
    if (this.disposed || this.paused || !this.visible || this.still) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (stamp: number) => {
    const interval = 1000 / FPS;
    // Sturdy: read the clock directly. The timestamp a browser hands each frame can trail
    // performance.now() (Safari, Firefox) or be rounded off by privacy settings (Firefox), which
    // could leave the loop skipping frames.
    const now = this.sturdy ? performance.now() : stamp;
    if (this.sturdy && now < this.last) this.last = now;
    // Skip display refreshes until a frame is due (2ms early is fine: refreshes aren't perfectly even).
    // Sturdy: never skip more than 4 in a row, so even a stuck clock can't stall the animation.
    if (now - this.last < interval - 2 && !(this.sturdy && this.skipped >= 4)) {
      this.skipped++;
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    // Forced through with a stuck clock: count it as one frame's worth of time, so things still move.
    const forced = this.skipped >= 4 && now - this.last < interval - 2;
    this.skipped = 0;
    // Sturdy: queue the next frame first, so one bad frame can't stop the animation for good.
    if (this.sturdy) this.raf = requestAnimationFrame(this.frame);
    const dt = forced ? interval / 1000 : Math.min(0.15, Math.max(0, now - this.last) / 1000);
    this.last = now;
    this.acc += dt;
    try {
      let steps = 0;
      while (this.acc >= STEP && steps < MAX_STEPS) {
        this.flock.step(STEP);
        this.acc -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS) this.acc = 0;
      this.renderer.render(this.flock, dt);
    } catch (err) {
      if (!this.sturdy) throw err;
      this.acc = 0;
      if (!this.reported) console.error("[ascii-animals] frame failed", err);
      this.reported = true;
    }
    if (!this.sturdy) this.raf = requestAnimationFrame(this.frame);
  };
  private reported = false;
  private skipped = 0;

  /** Reduced motion: let the animals spread out, then show a single frame. */
  private drawStill() {
    if (this.paused) return;
    if (this.flock.time < 4) {
      for (let i = 0; i < 240; i++) this.flock.step(STEP);
    }
    this.renderer.render(this.flock, STEP);
  }

  private onMotionPreference = () => {
    if (this.still) {
      cancelAnimationFrame(this.raf);
      this.drawStill();
    } else {
      this.schedule();
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    // Only clicks that land on the canvas itself, not on UI floating above it.
    if (this.still || this.paused || e.target !== this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    this.flock.startle(e.clientX - rect.left, e.clientY - rect.top);
  };
}
