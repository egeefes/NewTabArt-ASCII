// Dev preview: ?scene=<key>&look=0|1&t=<seconds> shows one scene; window.__stats reports frame cost.
import "@fontsource/geist-mono/latin-600.css";
import { SCENES } from "../src/scenes";
import { ScenePlayer } from "../src/scenes/player";
const q = new URLSearchParams(location.search);
const scene = SCENES.find((s) => s.key === q.get("scene")) ?? SCENES[0];
const p = new ScenePlayer(document.querySelector("canvas")!, { ignoreReducedMotion: true });
p.show(scene, { look: Number(q.get("look") ?? 0) });
p.setActive(true);
(window as any).__player = p;
// ?raw=1: the scene's colours, one pixel per cell, scaled up (to check composition apart from the glyphs).
if (q.get("raw")) {
  p.setActive(false);
  const c = document.querySelector("canvas")!;
  const W = Math.round(innerWidth / 7), H = Math.round(innerHeight / 7);
  const paint = scene.size ? scene.build(0, 0) : scene.build(W, H);
  const [w, h] = scene.size ?? [W, H];
  const rgb = new Float32Array(w * h * 3);
  paint(Number(q.get("t") ?? 4), rgb);
  c.width = w; c.height = h; c.style.imageRendering = "pixelated";
  const ctx = c.getContext("2d")!; const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) for (let j = 0; j < 3; j++) img.data[i * 4 + j] = Math.min(255, rgb[i * 3 + j] * 255);
  for (let i = 0; i < w * h; i++) img.data[i * 4 + 3] = 255;
  ctx.putImageData(img, 0, 0);
}
