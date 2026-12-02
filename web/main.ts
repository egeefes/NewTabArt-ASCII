/**
 * The standalone web page: just the animals, the animal picker and Tweaks, in one HTML file you can
 * host anywhere. No logo, greeting or search box (see search.ts for the page with those).
 * Build with `npm run build:web` → dist-web/index.html.
 */
import "./fonts.css";
import "../page.css";
import "./mobile.css";
import { startAnimals } from "./animals";

startAnimals();
