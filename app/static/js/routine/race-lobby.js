// La salida de la carrera (carrera-salida.html, 01/12): a race a parent launched waits for its
// runners. On the tablet, «¡Super carrera!» over any screen with the faces of its mission's
// children: each one taps theirs to join (again: out); who cannot run today, greyed out. Once
// everyone has joined, the server starts it by itself (then race.js: "3, 2, 1, ¡YA!");
// before, «¡A correr!» with whoever joined. ✕ calls it off, with the parents' code.
// In the parents' zone (or on the parents' phone): a bar on top instead, as remote.js, with
// who joined, «¡Empezar ya!» and «Cancelar»; silent.
import { api } from "../api.js";
import { avatar, loadAvatars } from "../components/avatar.js";
import { sounds } from "../components/sound.js";
import { say } from "../components/speech.js";
import { h } from "../dom.js";
import { icon } from "../icons.js";
import { rememberedCode } from "../remembered-device.js";
import { t } from "../texts.js";
import { askParentCode } from "./code-dialog.js";
import { inParents } from "./view.js";
import { list } from "./words.js";

// `check`: ask the server again now (a tap may have started it).
export function raceLobby(check) {
  let shown = null; // { data, layer, bar, panel, holder, heard }

  const controlsHere = () => Boolean(rememberedCode()) || inParents();
  const url = (end = "") => `api/routines/${shown.data.id}/lobby${end}`;

  async function show(data) {
    if (shown && (shown.data.id !== data.id || shown.data.day !== data.day)) hide();
    if (!shown) {
      await loadAvatars();
      shown = build(data);
      document.body.append(shown.layer, shown.bar);
      openPanel(true); // a parent just launched it: who joins, at a glance
      addEventListener("hashchange", place);
    }
    const before = shown.drawn;
    shown.data = data;
    shown.drawn = JSON.stringify(data.lobby.kids);
    if (shown.drawn !== before) draw(); // asked every second: drawn again only when it changed (a tap is not lost)
  }

  function hide() {
    if (!shown) return;
    shown.layer.remove();
    shown.bar.remove();
    document.body.classList.remove("has-remote-bar");
    removeEventListener("hashchange", place);
    shown = null;
  }

  function build(data) {
    const holder = h("div", { class: "race-lobby__code" }); // the parents' code, to call it off
    const kids = h("div", { class: "race__line race-lobby__kids" });
    const go = h("button", { type: "button", class: "btn btn--primary btn--big race-lobby__go", onclick: start }, t.lobby.go);
    const layer = h("section", { class: "race-lobby", "aria-label": t.lobby.title, hidden: true },
      h("button", { type: "button", class: "icon-button race-lobby__close", "aria-label": t.lobby.cancel, onclick: askCancel },
        icon("close")),
      h("h2", { class: "race-lobby__title" }, t.lobby.title),
      h("p", { class: "race-lobby__name" }, data.name),
      h("p", { class: "race-lobby__who" }, t.lobby.who, h("small", {}, t.lobby.hint)),
      kids, go, holder);
    const label = h("span", { class: "remote-bar__label" });
    const panel = h("div", { class: "remote-panel", hidden: true });
    const toggle = h("button", { type: "button", class: "remote-bar__toggle", onclick: () => openPanel(panel.hidden) },
      label, h("span", { class: "remote-bar__arrow", "aria-hidden": "true" }, "▾"));
    const bar = h("section", { class: "remote-bar", "aria-label": t.lobby.title, hidden: true }, toggle, panel);
    return { data, layer, kids, go, holder, bar, label, panel, heard: false, drawn: null };
  }

  // Who can run, who joined: on the tablet their faces; on a parent's device, the bar.
  function draw() {
    const { data } = shown;
    const all = data.lobby.kids;
    const joined = all.filter((kid) => kid.chosen);
    shown.kids.replaceChildren(...all.map((kid) => h("button", {
      type: "button", class: `race__racer race-lobby__kid${kid.chosen ? " race-lobby__kid--in" : ""}`,
      style: `--child-color: ${kid.colors.color}`, disabled: kid.done, "aria-pressed": String(kid.chosen),
      onclick: () => join(kid),
    }, avatar(kid, { size: "lg" }), h("b", {}, kid.name), kid.done ? h("small", {}, t.routine.alreadyDone) : "")));
    shown.go.hidden = joined.length === 0;
    shown.label.textContent = `🚀 ${data.name} · ${t.lobby.choosing}`;
    shown.panel.replaceChildren(
      h("p", {}, t.lobby.joined, " ", h("b", {}, joined.length ? list(joined.map((kid) => kid.name)) : t.lobby.nobody)),
      h("div", { class: "remote-panel__actions" },
        h("button", { type: "button", class: "btn btn--primary", disabled: joined.length === 0, onclick: start }, t.lobby.goNow),
        h("button", { type: "button", class: "btn", onclick: cancel }, t.lobby.cancel)));
    place();
  }

  function place() {
    if (!shown) return;
    const here = controlsHere();
    shown.layer.hidden = here;
    shown.bar.hidden = !here;
    document.body.classList.toggle("has-remote-bar", here);
    if (!here && !shown.heard) { // the tablet: said once
      shown.heard = true;
      sounds.ding();
      say(t.lobby.said(shown.data.name));
    }
  }

  async function join(kid) {
    const ids = shown.data.lobby.kids.filter((k) => (k.id === kid.id ? !k.chosen : k.chosen)).map((k) => k.id);
    kid.chosen = !kid.chosen; // at once here; the server says the same next
    say(kid.chosen ? t.lobby.ready(kid.name) : t.lobby.out(kid.name));
    draw();
    await api("PUT", url("/kids"), { json: { kids: ids } }).catch(() => {});
    check();
  }

  async function start() {
    await api("POST", url("/go")).catch(() => {});
    check();
  }

  async function cancel() {
    await api("DELETE", url()).catch(() => {});
    hide();
    check();
  }

  function askCancel() {
    askParentCode(null, {
      title: t.lobby.cancel, hint: t.lobby.cancelHint, submit: t.lobby.cancel, holder: shown.holder,
      send: async (code) => {
        await api("DELETE", url(), { parentCode: code });
        hide();
        check();
      },
    });
  }

  // «En marcha» in the parents' Hoy: its panel open.
  function openPanel(open = true) {
    if (!shown) return false;
    shown.panel.hidden = !open;
    shown.bar.classList.toggle("remote-bar--open", open);
    return true;
  }

  return { show, hide, openPanel, on: () => Boolean(shown) };
}
