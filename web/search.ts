/**
 * The web page with the search box: the animals, a greeting, and a Google search box with Google's
 * suggestions as you type. One HTML file you can host anywhere.
 * Build with `npm run build:web` → dist-web/search.html.
 */
import "./fonts.css";
import "../page.css";
import "./mobile.css";
import { looksLikeUrl, mountSuggestions, search, toUrl } from "../suggest";
import { mountComposer, mountGreeting } from "../ui";
import { startAnimals } from "./animals";

startAnimals();
// No name until a visitor sets one (double-click the greeting).
mountGreeting("");
mountComposer();
mountSuggestions();
document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();

// Pin the box's top edge where it first lands, so suggestions grow it downward instead of
// re-centering it.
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

// Enter opens an address if you typed one, otherwise searches Google.
document.querySelector(".composer")!.addEventListener("chat:submit", (e) => {
  const text = (e as CustomEvent<{ text: string }>).detail.text;
  if (looksLikeUrl(text)) location.href = toUrl(text);
  else search(text);
});
