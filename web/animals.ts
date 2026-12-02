/**
 * The animals, the animal picker and Tweaks, shared by both web pages: the plain one (main.ts) and
 * the one with the search box (search.ts).
 */
import { mountTweakPanel, type Control, type ControlKit } from "../panel";
import { ANIMAL_KEYS, ANIMALS, AnimalEngine, SHARED_CONTROLS, type AnimalKey, type KnobSpec, type Tuning } from "../src";
import { mountChoices } from "../ui";
import "./hint.css";

export function startAnimals() {
  const STORE = "ascii-animals:";
  const params = new URLSearchParams(location.search);

  // ?animal=koi picks the animal (otherwise the last one picked); ?count=60 pins how many.
  const count = Number(params.get("count")) || undefined;
  const isAnimal = (key: string | null): key is AnimalKey => key !== null && key in ANIMALS;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORE + "animal");
  } catch {
    // Storage unavailable: start with butterflies.
  }
  let animal: AnimalKey = isAnimal(params.get("animal")) ? (params.get("animal") as AnimalKey) : isAnimal(saved) ? saved : "butterflies";

  // Always animate, even when the phone or computer has Reduce Motion turned on, and use the sturdier
  // loop that keeps going on iPhone Safari.
  const engine = new AnimalEngine(document.querySelector("canvas")!, { animal, count, theme: "dark", ignoreReducedMotion: true, sturdy: true });

  const storageKey = (key: AnimalKey) => `${STORE}tweaks:${key}`;

  function controlsFor(key: AnimalKey) {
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

  let tweaks = mountTweakPanel(engine, ANIMALS[animal].defaults, controlsFor(animal), { storageKey: storageKey(animal) });

  window.addEventListener("storage", (e) => {
    if (e.key === storageKey(animal)) location.reload();
  });

  mountChoices(
    document.querySelector<HTMLElement>(".choices")!,
    ANIMAL_KEYS.map((key) => ({ value: key, label: ANIMALS[key].label, swatch: `rgb(${ANIMALS[key].swatch.join(",")})` })),
    animal,
    (value) => {
      animal = value as AnimalKey;
      engine.setAnimal(animal);
      tweaks.destroy();
      tweaks = mountTweakPanel(engine, ANIMALS[animal].defaults, controlsFor(animal), { storageKey: storageKey(animal) });
      try {
        localStorage.setItem(STORE + "animal", animal);
      } catch {
        // Not remembered across visits, that's all.
      }
    },
  );
  showWhereControlsAre();
  return engine;
}

/**
 * The animal picker and Tweaks button hide until the mouse comes near, so show them for a few
 * seconds when the page opens. On a first visit (with a mouse), also say how to bring them back.
 */
function showWhereControlsAre() {
  const root = document.documentElement;
  root.classList.add("peek");
  setTimeout(() => root.classList.remove("peek"), 4000);

  const HINTED = "ascii-animals:hinted";
  let hinted = true;
  try {
    hinted = localStorage.getItem(HINTED) === "1";
    localStorage.setItem(HINTED, "1");
  } catch {
    // Storage unavailable: skip the hint rather than show it every time.
  }
  if (hinted || !matchMedia("(hover: hover)").matches) return;
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.textContent = "Move your mouse to the top to change the animal";
  document.body.append(hint);
  requestAnimationFrame(() => requestAnimationFrame(() => hint.classList.add("show")));
  const hide = () => {
    hint.classList.remove("show");
    setTimeout(() => hint.remove(), 500);
  };
  setTimeout(hide, 5500);
  document.querySelector(".top-bar")?.addEventListener("pointerenter", hide, { once: true });
}
