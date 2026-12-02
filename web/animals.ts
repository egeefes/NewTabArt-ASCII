/**
 * The animals and scenes, the list to pick them from and Tweaks, shared by both web pages: the
 * plain one (main.ts) and the one with the search box (search.ts).
 */
import { startGallery } from "../gallery";
import "./hint.css";

export function startAnimals() {
  // Always animate, even when the phone or computer has Reduce Motion turned on.
  const out = startGallery({ ignoreReducedMotion: true });
  showWhereControlsAre();
  return out;
}

/**
 * The list and Tweaks buttons hide until the mouse comes near, so show them for a few seconds when
 * the page opens. On a first visit (with a mouse), also say how to bring them back.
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
  hint.textContent = "Move your mouse to the top left to pick an animal or scene";
  document.body.append(hint);
  requestAnimationFrame(() => requestAnimationFrame(() => hint.classList.add("show")));
  const hide = () => {
    hint.classList.remove("show");
    setTimeout(() => hint.remove(), 500);
  };
  setTimeout(hide, 5500);
  document.querySelector(".gallery-open")?.addEventListener("pointerenter", hide, { once: true });
}
