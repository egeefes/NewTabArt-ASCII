// Fonts bundled locally instead of Google Fonts, so the new tab doesn't wait on the network.
import "@fontsource/geist-sans/latin-400.css";
import "@fontsource/geist-sans/latin-500.css";
import "@fontsource/geist-mono/latin-600.css";
import { startGallery } from "./gallery";
import { mountComposer, mountGreeting } from "./ui";
import { looksLikeUrl, mountSuggestions, search, toUrl } from "./suggest";

// The animals and scenes, the list to pick them from (top left) and Tweaks (top right).
startGallery();

mountComposer();
mountGreeting("Ege");

mountSuggestions();

// Put the cursor in the search box so you can type straight away (Chrome/Dia may keep it in the
// address bar; Firefox/Zen hand it to the page after focus.js reloads it once).
document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();

// Pin the box's top edge where it first lands, so suggestions grow it downward instead of
// re-centering it (which made it jump up and down).
{
  const stage = document.querySelector<HTMLElement>(".stage")!;
  const pin = () => {
    stage.style.top = "";
    stage.style.translate = "";
    const r = stage.getBoundingClientRect();
    stage.style.top = `${r.top}px`;
    stage.style.translate = "-50% 0";
  };
  document.fonts.ready.then(pin);
  addEventListener("resize", pin);
}

// New-tab extension: Enter opens an address if you typed one, otherwise searches with the default engine.
document.querySelector(".composer")!.addEventListener("chat:submit", (e) => {
  const text = (e as CustomEvent<{ text: string }>).detail.text;
  if (looksLikeUrl(text)) location.href = toUrl(text);
  else search(text);
});
