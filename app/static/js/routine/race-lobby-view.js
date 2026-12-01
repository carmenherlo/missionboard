// «¡Super carrera!» (carrera-salida.html): the screen where the children join a race, tapping
// their faces (who cannot run, greyed out). The race's (race-lobby.js) and the animations lab's.
import { avatar } from "../components/avatar.js";
import { h } from "../dom.js";
import { icon } from "../icons.js";
import { t } from "../texts.js";

// onJoin(kid): a face tapped; onGo: «¡A correr!»; onClose: ✕ (closeLabel says what it does).
export function lobbyScreen(name, { onJoin, onGo, onClose, closeLabel }) {
  const holder = h("div", { class: "race-lobby__code" }); // the parents' code, to call it off
  const kids = h("div", { class: "race__line race-lobby__kids" });
  const go = h("button", { type: "button", class: "btn btn--primary btn--big race-lobby__go", onclick: onGo }, t.lobby.go);
  const layer = h("section", { class: "race-lobby", "aria-label": t.lobby.title },
    h("button", { type: "button", class: "icon-button race-lobby__close", "aria-label": closeLabel, onclick: onClose },
      icon("close")),
    h("h2", { class: "race-lobby__title" }, t.lobby.title),
    h("p", { class: "race-lobby__name" }, name),
    h("p", { class: "race-lobby__who" }, t.lobby.who, h("small", {}, t.lobby.hint)),
    kids, go, holder);

  // all: [{ id, name, preset, colors, chosen, done }]
  function draw(all) {
    kids.replaceChildren(...all.map((kid) => h("button", {
      type: "button", class: `race__racer race-lobby__kid${kid.chosen ? " race-lobby__kid--in" : ""}`,
      style: `--child-color: ${kid.colors.color}`, disabled: kid.done, "aria-pressed": String(kid.chosen),
      onclick: () => onJoin(kid),
    }, avatar(kid, { size: "lg" }), h("b", {}, kid.name), kid.done ? h("small", {}, t.routine.alreadyDone) : "")));
    go.hidden = !all.some((kid) => kid.chosen);
  }

  return { layer, holder, draw };
}
