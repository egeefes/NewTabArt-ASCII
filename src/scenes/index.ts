import { auroraCabin } from "./aurora-cabin";
import { balloonValley } from "./balloon-valley";
import { desertCamp } from "./desert-camp";
import { fujiDawn } from "./fuji-dawn";
import { graniteFalls } from "./granite-falls";
import type { Scene } from "./kit";
import { lagoonHuts } from "./lagoon-huts";
import { oceanSunset } from "./ocean-sunset";
import { redwoodForest } from "./redwood-forest";
import { saltFlat } from "./salt-flat";
import { tulipWindmill } from "./tulip-windmill";
import { viaductTrain } from "./viaduct-train";

export type { Scene } from "./kit";
export { ScenePlayer, SCENE_DEFAULTS, type SceneTuning } from "./player";
export { LOOKS } from "./kit";

/** Every scene, in the order the list shows them. */
export const SCENES: Scene[] = [
  auroraCabin,
  viaductTrain,
  desertCamp,
  fujiDawn,
  tulipWindmill,
  oceanSunset,
  graniteFalls,
  balloonValley,
  saltFlat,
  redwoodForest,
  lagoonHuts,
];
