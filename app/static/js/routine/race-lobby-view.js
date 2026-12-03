// «¡Super carrera!» (carrera-salida.html): the screen where the children join a race, tapping
// their faces (who cannot run, greyed out). The race's (race-lobby.js) and the animations lab's.
// Like a game's "choose your player" (carrera-videojuego.html, 03/12): its own music while
// open; each tap heard («¡pling!» higher with each one in, a "bloop" out) and said; the one who
// joins jumps with their rocket; everyone in, a chord; and the alien peeks in to taunt them.
import { avatar } from "../components/avatar.js";
import { say, speaking } from "../components/speech.js";
import { h } from "../dom.js";
import { icon } from "../icons.js";
import { t } from "../texts.js";
import { alienToday } from "./race-alien.js";
import { raceMusic } from "./race-music.js";
import { raceSounds } from "./race-sounds.js";

const FLUENT = "static/libraries/fluent";
const MUSIC_TICK_MS = 250; // the music's notes, booked a little ahead
const PEEK_MS = 5000; // after «¡Super carrera! … ¿Quién corre?», the alien peeks in
const QUIET_CHECK_MS = 200;
const QUIET_WAIT_MS = 5000; // it waits for the voice to end, but not longer
let taunt = Math.floor(Math.random() * t.lobby.taunts.length); // by turns

// onJoin(kid): a face tapped; onGo: «¡A correr!»; onClose: ✕ (closeLabel says what it does).
export function lobbyScreen(name, { onJoin, onGo, onClose, closeLabel }) {
  const holder = h("div", { class: "race-lobby__code" }); // the parents' code, to call it off
  const kids = h("div", { class: "race__line race-lobby__kids" });
  const go = h("button", { type: "button", class: "btn btn--primary btn--big race-lobby__go", onclick: onGo }, t.lobby.go);
  const says = h("span", { class: "race-lobby__says" });
  const alien = h("div", { class: "race-lobby__alien", "aria-hidden": "true" },
    h("img", { src: `${FLUENT}/alien-monster.svg`, alt: "" }), says);
  const layer = h("section", { class: "race-lobby", "aria-label": t.lobby.title },
    h("button", { type: "button", class: "icon-button race-lobby__close", "aria-label": closeLabel, onclick: onClose },
      icon("close")),
    h("h2", { class: "race-lobby__title" }, t.lobby.title),
    h("p", { class: "race-lobby__name" }, name),
    h("p", { class: "race-lobby__who" }, t.lobby.who, h("small", {}, t.lobby.hint)),
    kids, go, alien, holder);
  let all = [];
  let newcomer = null; // who just joined: they jump

  // all: [{ id, name, preset, colors, chosen, done }]
  function draw(list) {
    all = list;
    kids.replaceChildren(...all.map((kid) => h("button", {
      type: "button",
      class: `race__racer race-lobby__kid${kid.chosen ? " race-lobby__kid--in" : ""}${kid.id === newcomer ? " race-lobby__kid--new" : ""}`,
      style: `--child-color: ${kid.colors.color}`, disabled: kid.done, "aria-pressed": String(kid.chosen),
      onclick: () => tapped(kid),
    }, avatar(kid, { size: "lg" }), h("b", {}, kid.name),
    kid.chosen ? h("img", { class: "race-lobby__rocket", src: `${FLUENT}/rocket.svg`, alt: "" }) : "",
    kid.done ? h("small", {}, t.routine.alreadyDone) : "")));
    go.hidden = !all.some((kid) => kid.chosen);
    newcomer = null; // their jump, once
  }

  // Heard and said here, the same in the race and the lab; then the caller's.
  function tapped(kid) {
    const joining = !kid.chosen;
    const count = all.filter((k) => (k.id === kid.id ? joining : k.chosen)).length;
    const everyone = joining && count === all.filter((k) => !k.done).length;
    if (joining) raceSounds.join(count);
    else raceSounds.leave();
    if (everyone) raceSounds.allReady();
    say([joining ? t.lobby.ready(kid.name) : t.lobby.out(kid.name), everyone ? t.lobby.allReady : ""]);
    newcomer = joining ? kid.id : null;
    onJoin(kid);
  }

  // While it is on the tablet's screen: its music, and the alien peeks in once.
  let music = null;
  let timers = [];
  let peeked = false;
  function open() {
    if (music) return;
    music = raceMusic();
    music.update("lobby");
    timers.push(setInterval(() => music.update("lobby"), MUSIC_TICK_MS));
    if (!peeked) timers.push(setTimeout(peek, PEEK_MS));
  }

  function close() {
    timers.forEach(clearTimeout);
    timers.forEach(clearInterval);
    timers = [];
    music?.stop();
    music = null;
  }

  function peek() {
    peeked = true;
    const line = t.lobby.taunts[taunt++ % t.lobby.taunts.length];
    says.textContent = line;
    layer.dataset.alien = "peek";
    raceSounds.alien(true);
    alienToday().then(({ voice }) => {
      const since = Date.now();
      const waiting = setInterval(() => {
        if (speaking() && Date.now() - since < QUIET_WAIT_MS) return;
        clearInterval(waiting);
        if (layer.isConnected && !layer.hidden) say(line, voice);
      }, QUIET_CHECK_MS);
      timers.push(waiting);
    });
  }

  return { layer, holder, draw, open, close };
}
