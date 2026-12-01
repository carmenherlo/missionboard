// From the parents' Hoy: start a routine with the clock by hand (rutinas-2), choosing who has
// come home (a race does not ask: race-lobby.js). A panel over the screen, like a mission's.
import { api, errorMessage } from "../api.js";
import { avatar, loadAvatars } from "../components/avatar.js";
import { h } from "../dom.js";
import { icon } from "../icons.js";
import { t } from "../texts.js";
import { refreshRoutines } from "./routine.js";

// The routines that can be started by hand today ([] when none), with who did it already (done).
// `timed`: also the ones that ring at a time, once over, for who is left (parents, Rutinas de hoy).
export function routinesByHand(timed = false) {
  return api("GET", `api/routines/by-hand?timed=${timed}`).catch(() => []);
}

// From the parents' Hoy (padres-barra.html): the routine's own children chosen at first, and onStarted after.
// again: a race already run today, started again by a parent.
export async function openChooser(routines, { allChosen = false, onStarted = () => {}, again = false } = {}) {
  await loadAvatars();
  const close = () => layer.remove();
  const layer = h("div", { class: "mission-layer chooser", onclick: (e) => { if (e.target === e.currentTarget) close(); } },
    h("section", { class: "mission-sheet", role: "dialog", "aria-modal": "true", "aria-label": t.routine.startByHand },
      h("header", { class: "mission-sheet__bar" },
        h("h2", { class: "mission-sheet__title" }, t.routine.startByHand),
        h("span", { class: "child-bar__spacer" }),
        h("button", { type: "button", class: "icon-button mission-sheet__close", "aria-label": t.child.close, onclick: close },
          icon("close"))),
      h("div", { class: "chooser__routines" }, routines.map((routine) => choice(routine, close, { allChosen, onStarted, again })))));
  document.body.append(layer);
}

function choice(routine, close, { allChosen, onStarted, again }) {
  // rutina-en-mision.html: of its mission's children, its own come chosen; on the tablet, nobody.
  const chosen = new Set(allChosen ? routine.kids.filter((kid) => kid.chosen).map((kid) => kid.id) : []);
  const error = h("p", { class: "form-error", role: "alert" });
  const start = h("button", {
    type: "button", class: "btn btn--primary spin-button", disabled: chosen.size === 0,
    onclick: async () => {
      start.disabled = true;
      try {
        await api("POST", `api/routines/${routine.id}/${again ? "start-again" : "start"}`, { json: { kids: [...chosen] } });
        close();
        refreshRoutines();
        onStarted();
      } catch (err) {
        error.textContent = errorMessage(err);
        start.disabled = false;
      }
    },
  }, t.routine.start);
  const kids = routine.kids.map((kid) => {
    const { color, soft, strong, on } = kid.colors;
    const button = h("button", {
      type: "button", class: `routine-kid${chosen.has(kid.id) ? " routine-kid--done" : ""}`,
      "aria-pressed": String(chosen.has(kid.id)), disabled: kid.done, // did it already (rutinas-flexibles.html)
      style: `--child-color: ${color}; --child-soft: ${soft}; --child-strong: ${strong}; --on-child: ${on}`,
      onclick: () => {
        if (chosen.has(kid.id)) chosen.delete(kid.id);
        else chosen.add(kid.id);
        button.classList.toggle("routine-kid--done", chosen.has(kid.id));
        button.setAttribute("aria-pressed", String(chosen.has(kid.id)));
        start.disabled = chosen.size === 0;
      },
    }, avatar(kid, { size: "md" }), h("span", { class: "routine-kid__name" }, kid.name),
    kid.done && h("span", { class: "routine-kid__progress" }, t.routine.alreadyDone));
    return h("li", {}, button);
  });
  return h("section", { class: "chooser__routine" },
    h("h3", { class: "chooser__name" }, routine.name, h("small", {}, ` · ${t.routine.minutes(routine.minutes)}`)),
    h("p", { class: "hint" }, t.routine.chooseKids),
    h("ul", { class: "chooser__kids" }, kids),
    error,
    start);
}
