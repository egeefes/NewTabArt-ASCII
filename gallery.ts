/**
 * What's on screen, and the list to pick it from: every animal and scene in a panel at the top left
 * (styled like Tweaks), with a cycle that moves through the ones you tick on a timer.
 *
 * Shared by the new-tab extension (demo.ts) and both web pages (web/animals.ts).
 *
 * Tabs stay in step: the choice, the cycle and each item's tweaks are kept in localStorage, and every
 * open tab follows changes made in another. The cycle doesn't need tabs to talk at all: which item is
 * showing is worked out from the clock (when the cycle started, and how long each item stays), so
 * every tab lands on the same item at the same moment.
 */
import { mountTweakPanel, type Control, type ControlKit } from "./panel";
import { ANIMAL_KEYS, ANIMALS, AnimalEngine, SHARED_CONTROLS, type AnimalKey, type KnobSpec, type Tuning } from "./src";
import { SCENE_DEFAULTS, SCENES, ScenePlayer, type Scene, type SceneTuning } from "./src/scenes";

const STORE = "ascii-animals:";
const STATE_KEY = `${STORE}gallery`;
const OPEN_KEY = `${STORE}gallery-open`;
const tweaksKey = (key: string) => `${STORE}tweaks:${key}`;

/** How long each item stays when cycling. */
const EVERY = [
  { label: "30s", s: 30 },
  { label: "1m", s: 60 },
  { label: "5m", s: 300 },
  { label: "15m", s: 900 },
  { label: "1h", s: 3600 },
];

interface Item {
  key: string;
  label: string;
  swatch: [number, number, number];
  kind: "animal" | "scene";
}

/** Everything, in the list's order (scenes, then animals), which is also the cycle's order. */
const ITEMS: Item[] = [
  ...SCENES.map((s): Item => ({ key: s.key, label: s.label, swatch: s.swatch, kind: "scene" })),
  ...ANIMAL_KEYS.map((key): Item => ({ key, label: ANIMALS[key].label, swatch: ANIMALS[key].swatch, kind: "animal" })),
];
const byKey = new Map(ITEMS.map((i) => [i.key, i]));
const sceneByKey = new Map(SCENES.map((s) => [s.key, s]));

interface State {
  /** The item picked by hand (shown when not cycling). */
  current: string;
  cycle: boolean;
  /** Seconds each item stays. */
  every: number;
  /** The items the cycle goes through, in list order. */
  picks: string[];
  /** When the cycle's first item came up (ms since 1970): with `every`, says what shows when. */
  epoch: number;
  /** Something picked by hand that isn't in the cycle, shown until this time. */
  hold?: { key: string; until: number };
}

function load(fallback: string): State {
  const base: State = { current: fallback, cycle: false, every: 300, picks: SCENES.map((s) => s.key), epoch: Date.now() };
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const s = { ...base, ...JSON.parse(raw) } as State;
      s.picks = s.picks.filter((k) => byKey.has(k));
      if (!byKey.has(s.current)) s.current = fallback;
      return s;
    }
    // Before the list: the last animal picked in the top bar.
    const old = localStorage.getItem(`${STORE}animal`);
    if (old && byKey.has(old)) base.current = old;
  } catch {
    // Storage unavailable: start fresh each visit.
  }
  return base;
}

/** What should be showing at time `now`. */
function due(s: State, now = Date.now()): string {
  if (s.hold && now < s.hold.until) return s.hold.key;
  if (!s.cycle || s.picks.length === 0) return s.current;
  const picks = ITEMS.filter((i) => s.picks.includes(i.key));
  const n = Math.floor((now - s.epoch) / (s.every * 1000));
  return picks[((n % picks.length) + picks.length) % picks.length].key;
}

/** When what's showing changes next (ms since 1970), or Infinity. */
function nextChange(s: State, now = Date.now()): number {
  if (s.hold && now < s.hold.until) return s.hold.until;
  if (!s.cycle || s.picks.length < 2) return Infinity;
  const ms = s.every * 1000;
  return s.epoch + (Math.floor((now - s.epoch) / ms) + 1) * ms;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const rgb = (c: [number, number, number]) => `rgb(${c.join(",")})`;

export function startGallery({ ignoreReducedMotion = false }: { ignoreReducedMotion?: boolean } = {}) {
  const params = new URLSearchParams(location.search);
  // ?count=60 pins how many animals; ?animal=koi or ?scene=ocean-sunset picks what shows.
  const count = Number(params.get("count")) || undefined;
  const asked = params.get("scene") ?? params.get("animal");
  const state = load("butterflies");
  if (asked && byKey.has(asked)) (state.current = asked), (state.cycle = false), (state.hold = undefined);

  // Two canvases: the animals' (in the page already) and the scenes' (made here). Only one runs.
  const animalCanvas = document.querySelector("canvas")!;
  const sceneCanvas = document.createElement("canvas");
  sceneCanvas.className = "scene";
  sceneCanvas.setAttribute("aria-hidden", "true");
  sceneCanvas.hidden = true;
  animalCanvas.after(sceneCanvas);

  const first = byKey.get(due(state))!;
  const engine = new AnimalEngine(animalCanvas, {
    animal: first.kind === "animal" ? (first.key as AnimalKey) : "butterflies",
    count, theme: "dark", ignoreReducedMotion, sturdy: true,
  });
  const player = new ScenePlayer(sceneCanvas, { ignoreReducedMotion });

  // ── tweaks: each item's own settings, plus the glass ──

  function animalControls(key: AnimalKey) {
    const a = ANIMALS[key];
    const hidden = new Set<string>(a.hide ?? []);
    return (kit: ControlKit<Tuning>): [string, Control[]][] => {
      const build = (spec: KnobSpec): Control => {
        if ("toggle" in spec) return kit.toggle(spec.key, spec.label, spec.hint);
        if ("choices" in spec) return kit.choice(spec.key, spec.label, spec.choices, spec.hint);
        const knob = kit.knob(spec.key, spec.label, spec.min, spec.max, spec.step, spec.hint);
        const when = spec.disabledWhen;
        return when ? { ...knob, disabled: () => Boolean(engine.tuning[when]) } : knob;
      };
      const keep = (specs: KnobSpec[]) => specs.filter((s) => !hidden.has(s.key)).map(build);
      return [
        ["Movement", keep(SHARED_CONTROLS.movement)],
        ...a.controls.map(([title, specs]): [string, Control[]] => [title, specs.map(build)]),
        ["Look", keep(SHARED_CONTROLS.look)],
      ];
    };
  }
  const sceneControls = (kit: ControlKit<SceneTuning>): [string, Control[]][] => [
    ["Scene", [
      kit.choice("look", "Characters", ["ASCII", "Dots"], "Draw the scene in ASCII letters ( . : - = + * # % @ ), or in round dots."),
      kit.knob("speed", "Speed", 0, 3, 0.05, "How fast everything moves. 0 holds the scene still."),
      kit.knob("detail", "Detail", 0.5, 2, 0.05, "Smaller characters (higher) or bigger, chunkier ones (lower)."),
    ]],
  ];
  const savedTuning = (key: string) => {
    try {
      return JSON.parse(localStorage.getItem(tweaksKey(key)) ?? "{}").tuning ?? {};
    } catch {
      return {};
    }
  };

  let tweaks: { destroy(): void } | null = null;
  function mountTweaks(item: Item) {
    tweaks?.destroy();
    tweaks = item.kind === "animal"
      ? mountTweakPanel(engine, ANIMALS[item.key as AnimalKey].defaults, animalControls(item.key as AnimalKey), { storageKey: tweaksKey(item.key) })
      : mountTweakPanel(player, SCENE_DEFAULTS, sceneControls, { storageKey: tweaksKey(item.key) });
  }

  // ── showing an item ──

  let showing = "";
  let fadeTimer = 0;
  function show(key: string, fade: boolean) {
    const item = byKey.get(key);
    if (!item || key === showing) return;
    clearTimeout(fadeTimer);
    const swap = () => {
      showing = key;
      if (item.kind === "animal") {
        player.setActive(false);
        sceneCanvas.hidden = true;
        animalCanvas.hidden = false;
        engine.setAnimal(key as AnimalKey);
        engine.setPaused(false);
      } else {
        engine.setPaused(true);
        animalCanvas.hidden = true;
        sceneCanvas.hidden = false;
        // The saved look is passed in straight away, so the scene is laid out once, not twice.
        player.show(sceneByKey.get(key) as Scene, savedTuning(key));
        player.setActive(true);
      }
      document.documentElement.classList.toggle("scene-on", item.kind === "scene");
      mountTweaks(item);
      list.mark(key);
      document.documentElement.classList.remove("swapping");
    };
    // Cycling: fade out, swap, fade in. Picking by hand: at once.
    if (fade && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.documentElement.classList.add("swapping");
      fadeTimer = window.setTimeout(swap, 350);
    } else swap();
  }

  // ── the cycle's timer: wake when the next item is due ──

  let timer = 0;
  function plan() {
    clearTimeout(timer);
    const at = nextChange(state);
    if (at === Infinity) return;
    // Long waits are re-checked every minute (a sleeping computer can make timers late).
    timer = window.setTimeout(() => {
      show(due(state), true);
      plan();
    }, Math.min(60_000, Math.max(50, at - Date.now() + 30)));
  }

  function save() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      localStorage.setItem(`${STORE}animal`, state.current);
    } catch {
      // Not remembered, that's all.
    }
  }
  function changed(fade = false) {
    save();
    show(due(state), fade);
    plan();
    list.refresh();
  }

  /** Picked from the list by hand. */
  function pick(key: string) {
    const now = Date.now();
    state.current = key;
    state.hold = undefined;
    if (state.cycle) {
      const picks = ITEMS.filter((i) => state.picks.includes(i.key)).map((i) => i.key);
      const at = picks.indexOf(key);
      // In the cycle: carry on from here. Not in it: show it for one turn, then go on from the start.
      if (at >= 0) state.epoch = now - at * state.every * 1000;
      else {
        state.hold = { key, until: now + state.every * 1000 };
        state.epoch = state.hold.until;
      }
    }
    changed();
  }

  // ── the list ──

  const list = mountList({
    state,
    pick,
    setCycle(on) {
      state.cycle = on;
      state.hold = undefined;
      if (on) {
        // Start the cycle from whatever is showing, if it's one of the picks.
        const picks = ITEMS.filter((i) => state.picks.includes(i.key)).map((i) => i.key);
        const at = Math.max(0, picks.indexOf(showing));
        state.epoch = Date.now() - at * state.every * 1000;
      } else state.current = showing || state.current;
      changed();
    },
    setEvery(s) {
      // Keep what's showing; time the rest from now.
      const picks = ITEMS.filter((i) => state.picks.includes(i.key)).map((i) => i.key);
      state.every = s;
      state.epoch = Date.now() - Math.max(0, picks.indexOf(showing)) * s * 1000;
      changed();
    },
    toggle(key, on) {
      const was = ITEMS.filter((i) => state.picks.includes(i.key)).map((i) => i.key);
      state.picks = on ? [...new Set([...state.picks, key])] : state.picks.filter((k) => k !== key);
      // Keep the current item on screen while the list of picks changes under it.
      const picks = ITEMS.filter((i) => state.picks.includes(i.key)).map((i) => i.key);
      const at = picks.indexOf(showing);
      if (state.cycle && at >= 0 && was.indexOf(showing) !== at) {
        const into = (Date.now() - state.epoch) % (state.every * 1000);
        state.epoch = Date.now() - at * state.every * 1000 - into;
      }
      changed();
    },
    next() {
      const picks = ITEMS.filter((i) => (state.cycle && state.picks.length ? state.picks.includes(i.key) : true)).map((i) => i.key);
      const at = picks.indexOf(showing);
      pick(picks[(at + 1) % picks.length]);
    },
  });

  // ── other tabs ──

  window.addEventListener("storage", (e) => {
    if (e.key === STATE_KEY && e.newValue) {
      try {
        Object.assign(state, { hold: undefined }, JSON.parse(e.newValue));
      } catch {
        return;
      }
      show(due(state), false);
      plan();
      list.refresh();
    } else if (e.key === tweaksKey(showing)) {
      // Tweaked in another tab: back to defaults, then the panel applies what was saved.
      const item = byKey.get(showing)!;
      if (item.kind === "animal") {
        const d = ANIMALS[item.key as AnimalKey].defaults as Tuning;
        for (const k of Object.keys(d)) engine.set(k, d[k]);
      } else for (const k of Object.keys(SCENE_DEFAULTS) as (keyof SceneTuning)[]) player.set(k, SCENE_DEFAULTS[k]);
      mountTweaks(item);
    }
  });
  // Back to a tab that slept through a change or two: catch up at once.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    show(due(state), false);
    plan();
  });

  show(due(state), false);
  plan();
  if (first.kind === "scene") engine.setPaused(true);
  return { engine, player };
}

// ── the list panel ─────────────────────────────────────────────────

function mountList(api: {
  state: State;
  pick(key: string): void;
  setCycle(on: boolean): void;
  setEvery(s: number): void;
  toggle(key: string, on: boolean): void;
  next(): void;
}) {
  const { state } = api;
  const panel = el("aside", "tweaks gallery glass");
  panel.setAttribute("aria-label", "Animals and scenes");
  const header = el("header", "tweaks-head");
  const title = el("h2", "", "Animals & Scenes");
  const next = el("button", "tweaks-action", "Next");
  next.title = "Show the next one";
  const close = el("button", "tweaks-close");
  close.setAttribute("aria-label", "Close list");
  close.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
  header.append(title, next, close);
  const body = el("div", "tweaks-body");
  panel.append(header, body);

  const opener = el("button", "gallery-open glass");
  const openerDot = el("span", "dot");
  const openerLabel = el("span");
  opener.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>`;
  opener.append(openerDot, openerLabel);
  opener.setAttribute("aria-label", "Animals and scenes");

  // Cycle settings
  const cycle = el("section", "tweaks-group");
  cycle.append(el("h3", "", "Cycle"));
  const cycleRow = el("label", "tweaks-row toggle");
  const cycleBox = el("input");
  cycleBox.type = "checkbox";
  cycleRow.append(el("span", "tweaks-label", "Cycle through the ticked ones"), cycleBox);
  cycleBox.addEventListener("change", () => api.setCycle(cycleBox.checked));
  const everyRow = el("div", "tweaks-row choice");
  everyRow.append(el("span", "tweaks-label", "Change every"));
  const everyButtons = el("div", "tweaks-choices");
  everyButtons.setAttribute("role", "radiogroup");
  everyButtons.setAttribute("aria-label", "Change every");
  const every = EVERY.map((e) => {
    const b = el("button", "tweaks-choice", e.label);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.addEventListener("click", () => api.setEvery(e.s));
    everyButtons.append(b);
    return [b, e.s] as const;
  });
  everyRow.append(everyButtons);
  const count = el("p", "gallery-note");
  cycle.append(cycleRow, everyRow, count);
  body.append(cycle);

  // The items, in two groups
  const rows = new Map<string, { row: HTMLElement; tick: HTMLInputElement }>();
  for (const [name, kind] of [["Scenes", "scene"], ["Animals", "animal"]] as const) {
    const group = el("section", "tweaks-group");
    group.append(el("h3", "", name));
    const ul = el("ul", "gallery-list");
    ul.setAttribute("role", "listbox");
    ul.setAttribute("aria-label", name);
    for (const item of ITEMS.filter((i) => i.kind === kind)) {
      const li = el("li", "gallery-item");
      li.setAttribute("role", "option");
      li.tabIndex = -1;
      li.dataset.key = item.key;
      const dot = el("span", "dot");
      dot.style.setProperty("--swatch", rgb(item.swatch));
      const label = el("span", "gallery-label", item.label);
      const tick = el("input");
      tick.type = "checkbox";
      tick.className = "gallery-tick";
      tick.title = "Include in the cycle";
      tick.setAttribute("aria-label", `Include ${item.label} in the cycle`);
      tick.addEventListener("click", (e) => e.stopPropagation());
      tick.addEventListener("change", () => api.toggle(item.key, tick.checked));
      li.append(dot, label, tick);
      li.addEventListener("click", () => api.pick(item.key));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") (e.preventDefault(), api.pick(item.key));
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const all = [...rows.values()].map((r) => r.row);
          const at = all.indexOf(li);
          all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus();
        }
      });
      ul.append(li);
      rows.set(item.key, { row: li, tick });
    }
    group.append(ul);
    body.append(group);
  }

  next.addEventListener("click", () => api.next());

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    opener.hidden = open;
    try {
      localStorage.setItem(OPEN_KEY, open ? "1" : "0");
    } catch {
      // Not remembered, that's all.
    }
  };
  close.addEventListener("click", () => setOpen(false));
  opener.addEventListener("click", () => {
    setOpen(true);
    // Bring what's showing into view in a long list.
    rows.get(current)?.row.scrollIntoView({ block: "nearest" });
  });
  // Esc closes it, when focus is inside.
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") (setOpen(false), opener.focus());
  });
  document.body.append(panel, opener);
  let open = false;
  try {
    open = localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    // Closed.
  }
  setOpen(open);

  let current = "";
  const refresh = () => {
    cycleBox.checked = state.cycle;
    panel.classList.toggle("cycling", state.cycle);
    for (const [b, s] of every) b.setAttribute("aria-checked", String(state.every === s));
    everyRow.classList.toggle("off", !state.cycle);
    for (const [key, r] of rows) r.tick.checked = state.picks.includes(key);
    const n = state.picks.length;
    count.textContent = state.cycle
      ? n === 0 ? "Tick some below to cycle through them." : `${n} ticked: each shows for ${EVERY.find((e) => e.s === state.every)?.label ?? `${state.every}s`}, in list order. Every open tab follows along.`
      : "Turn on to change scene on a timer. Tick which ones below.";
  };
  return {
    refresh,
    mark(key: string) {
      current = key;
      for (const [k, r] of rows) {
        r.row.setAttribute("aria-selected", String(k === current));
        r.row.tabIndex = k === current ? 0 : -1;
      }
      const item = byKey.get(key)!;
      openerDot.style.setProperty("--swatch", rgb(item.swatch));
      openerLabel.textContent = item.label;
      refresh();
    },
  };
}
