// The race's start (carrera-salida.html): who runs against the alien, and "3, 2, 1, ¡YA!" with
// the rockets lit and off at «¡YA!» (race-effects.css). The race's (race-view.js) and the lab's.
import { avatar } from "../components/avatar.js";
import { h } from "../dom.js";
import { t } from "../texts.js";
import { RIVAL } from "./race-road.js";

const FLUENT = "static/libraries/fluent";

// data: { name, people: [{ child, colors }] }; record: how the alien trained ("" if not).
export function startScreen(data, record = "") {
  return h("div", { class: "race__start", hidden: true },
    h("h2", { class: "race__start-title" }, t.race.title(data.name)),
    h("div", { class: "race__line" },
      data.people.map((p) => h("div", { class: "race__racer", style: `--child-color: ${p.colors.color}` },
        avatar(p.child, { size: "lg" }), h("b", {}, p.child.name))),
      h("span", { class: "race__versus" }, t.race.versus),
      h("div", { class: "race__racer race__racer--ghost" },
        h("img", { src: `${FLUENT}/${RIVAL}.svg`, alt: "" }), h("b", {}, t.race.ghost))),
    record ? h("p", { class: "race__trained" }, t.race.trained(record)) : "",
    h("div", { class: "race__count" }));
}

// seconds: to «¡YA!» (above 3, no number yet); go: «¡YA!» on screen.
export function showCount(start, seconds, go) {
  start.classList.toggle("race__start--counting", !go); // the rockets lit
  start.classList.toggle("race__start--go", go); // and off they go
  const count = start.lastChild;
  const shown = go ? t.race.go : seconds <= 3 ? String(seconds) : "";
  if (count.textContent === shown) return;
  count.textContent = shown;
  count.dataset.beat = String(seconds % 2); // a new number: its jump again
  count.classList.toggle("race__count--go", go);
}
